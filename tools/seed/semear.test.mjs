import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REF_LAWFY_TEST } from './guarda.mjs';
import { montarDados } from './dados.mjs';
import { EMAIL, garantirUsuaria, inserir, lerAmbiente, limpar, NOME, semear } from './semear.mjs';

// Offline: um cliente falso grava cada operação, e o fetch deste processo
// falha o teste se alguém o chamar.

const UID = '6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b';
const OUTRA = '11111111-2222-4333-8444-555555555555';
const SENHA = 'senha-de-teste-123';
// Fixa, e não lida do semear.mjs, para o teste não comparar a lista com ela mesma.
const LIMPEZA_ESPERADA = ['compromisso', 'parcelas', 'financeiro', 'oab_monitorada', 'processos', 'devedores', 'clientes'];
const TABELAS_COM_USER_ID = new Set(LIMPEZA_ESPERADA);

function clienteFalso({ paginas = [[]] } = {}) {
  const ops = [];
  let proximo = 1;
  const from = (tabela) => ({
    delete: () => {
      const op = { op: 'delete', tabela, filtros: [] };
      ops.push(op);
      const comFiltro = {
        eq: (coluna, valor) => { op.filtros.push(['eq', coluna, valor]); return comFiltro; },
        then: (ok, falha) => Promise.resolve({ error: null }).then(ok, falha),
      };
      return comFiltro;
    },
    insert: (linhas) => {
      const op = { op: 'insert', tabela, linhas: [].concat(linhas), ids: [] };
      ops.push(op);
      return {
        select: () => ({
          single: async () => {
            const id = `${tabela}-${proximo++}`;
            op.ids.push(id);
            return { data: { id }, error: null };
          },
        }),
        then: (ok, falha) => Promise.resolve({ error: null }).then(ok, falha),
      };
    },
  });
  const auth = {
    admin: {
      listUsers: vi.fn(async ({ page }) => ({ data: { users: paginas[page - 1] ?? [] }, error: null })),
      createUser: vi.fn(async () => ({ data: { user: { id: UID } }, error: null })),
      updateUserById: vi.fn(async () => ({ data: {}, error: null })),
    },
  };
  return { from, auth, ops };
}

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(() => { throw new Error('TESTE: rede cortada'); }));
});
afterEach(() => vi.unstubAllGlobals());

describe('limpar: só os dados da usuária de visualização', () => {
  it('apaga, nesta ordem, só as tabelas com user_id que o seed grava, cada uma por um único filtro, o user_id dela', async () => {
    const admin = clienteFalso();
    await limpar(admin, UID);
    // Lista fixa: tirar, acrescentar ou trocar a ordem de uma tabela falha aqui.
    // O que aponta para processo e cliente sai antes deles.
    expect(admin.ops.map((o) => o.tabela)).toEqual(LIMPEZA_ESPERADA);
    for (const op of admin.ops) {
      expect(op.op).toBe('delete');
      expect(op.filtros).toEqual([['eq', 'user_id', UID]]);
    }
  });

  it('recusa user_id vazio, ausente ou que não seja um uuid, antes de apagar qualquer coisa', async () => {
    for (const id of [undefined, null, '', '*', 'null', `${UID} `, `${UID},${OUTRA}`]) {
      const admin = clienteFalso();
      await expect(limpar(admin, id)).rejects.toThrow('limpeza recusada');
      expect(admin.ops).toEqual([]);
    }
  });
});

describe('inserir: tudo sob a usuária de visualização', () => {
  it('toda linha com user_id leva o dela; intimação, prazo e vínculos só apontam para o que o seed acabou de gravar', async () => {
    const admin = clienteFalso();
    await inserir(admin, UID, montarDados('2026-12-24'));

    const gravados = (tabela) => admin.ops.filter((o) => o.tabela === tabela);
    const idsDe = (tabela) => new Set(gravados(tabela).flatMap((o) => o.ids));
    const linhasDe = (tabela) => gravados(tabela).flatMap((o) => o.linhas);

    for (const op of admin.ops) {
      expect(op.op).toBe('insert');
      for (const linha of op.linhas) {
        if (TABELAS_COM_USER_ID.has(op.tabela)) expect(linha.user_id).toBe(UID);
        else expect(linha).not.toHaveProperty('user_id');
      }
    }

    const oab = idsDe('oab_monitorada');
    expect(oab.size).toBe(1);
    expect(linhasDe('oab_monitorada')[0].ativo).toBe(false);
    for (const l of linhasDe('intimacao')) {
      expect(oab.has(l.oab_id)).toBe(true);
      if (l.processo_id !== null) expect(idsDe('processos').has(l.processo_id)).toBe(true);
    }
    for (const l of linhasDe('prazo')) expect(idsDe('intimacao').has(l.intimacao_id)).toBe(true);
    for (const l of linhasDe('processos')) expect(idsDe('clientes').has(l.cliente_id)).toBe(true);
    for (const l of linhasDe('processo_devedores')) {
      expect(idsDe('processos').has(l.processo_id)).toBe(true);
      expect(idsDe('devedores').has(l.devedor_id)).toBe(true);
    }
    for (const l of linhasDe('compromisso')) {
      if (l.processo_id !== null) expect(idsDe('processos').has(l.processo_id)).toBe(true);
      if (l.cliente_id !== null) expect(idsDe('clientes').has(l.cliente_id)).toBe(true);
      expect(l.processo_id === null || l.cliente_id === null).toBe(true);
    }
    for (const l of linhasDe('financeiro')) expect(idsDe('processos').has(l.processo_id)).toBe(true);
    for (const l of linhasDe('parcelas')) expect(idsDe('financeiro').has(l.financeiro_id)).toBe(true);
    expect(linhasDe('prazo')).toHaveLength(25);
    expect(linhasDe('compromisso')).toHaveLength(30);
    expect(linhasDe('financeiro')).toHaveLength(4);
    expect(linhasDe('parcelas')).toHaveLength(17);
  });

  it('referência a uma chave que o seed não gravou falha, em vez de gravar um vínculo nulo', async () => {
    const dados = montarDados('2026-12-24');
    dados.processos[0].cliente = 'c99';
    await expect(inserir(clienteFalso(), UID, dados)).rejects.toThrow('referência sem id: c99');

    // Nos vínculos opcionais também: só a falta de chave vira nulo.
    const comVinculo = montarDados('2026-12-24');
    comVinculo.compromissos.find((c) => c.processo).processo = 'p99';
    await expect(inserir(clienteFalso(), UID, comVinculo)).rejects.toThrow('referência sem id: p99');
  });
});

describe('garantirUsuaria', () => {
  it('a usuária de visualização não é nenhuma das usuárias dos testes de integração', () => {
    expect(EMAIL).toBe('visualizacao@lawfy.test');
    expect(['teste-a@lawfy.test', 'teste-b@lawfy.test']).not.toContain(EMAIL);
  });

  it('o nome de demonstração não tem título: a saudação do dashboard usa só a primeira palavra', () => {
    expect(NOME).toBe('Helena Prado');
    expect(NOME.split(' ')[0]).toBe('Helena');
  });

  it('acha a existente pelo email exato, mesmo em outra página, e realinha o nome e a senha', async () => {
    const pagina1 = Array.from({ length: 1000 }, (_, i) => ({ id: OUTRA, email: `outra${i}@lawfy.test` }));
    const admin = clienteFalso({ paginas: [pagina1, [{ id: OUTRA, email: `x${EMAIL}` }, { id: UID, email: EMAIL.toUpperCase() }]] });
    expect(await garantirUsuaria(admin, SENHA)).toBe(UID);
    expect(admin.auth.admin.updateUserById).toHaveBeenCalledWith(UID, {
      password: SENHA, email_confirm: true, user_metadata: { full_name: NOME },
    });
    expect(admin.auth.admin.createUser).not.toHaveBeenCalled();
  });

  it('existente e sem senha: realinha só o nome, e a senha dela fica como está', async () => {
    const admin = clienteFalso({ paginas: [[{ id: UID, email: EMAIL }]] });
    expect(await garantirUsuaria(admin, null)).toBe(UID);
    expect(admin.auth.admin.updateUserById).toHaveBeenCalledWith(UID, { email_confirm: true, user_metadata: { full_name: NOME } });
  });

  it('sem a usuária, cria já confirmada com a senha do ambiente e o nome', async () => {
    const admin = clienteFalso({ paginas: [[{ id: OUTRA, email: 'teste-a@lawfy.test' }]] });
    expect(await garantirUsuaria(admin, SENHA)).toBe(UID);
    expect(admin.auth.admin.createUser).toHaveBeenCalledWith({
      email: EMAIL, password: SENHA, email_confirm: true, user_metadata: { full_name: NOME },
    });
    expect(admin.auth.admin.updateUserById).not.toHaveBeenCalled();
  });

  it('sem a usuária e sem senha: recusa, sem criar', async () => {
    const admin = clienteFalso({ paginas: [[]] });
    await expect(garantirUsuaria(admin, null)).rejects.toThrow('defina LAWFY_TEST_SEED_SENHA');
    expect(admin.auth.admin.createUser).not.toHaveBeenCalled();
  });
});

describe('lerAmbiente: a senha', () => {
  const base = { LAWFY_TEST_SUPABASE_URL: `https://${REF_LAWFY_TEST}.supabase.co`, LAWFY_TEST_SUPABASE_KEY: 'k' };

  it('é opcional: ausente ou vazia vira null', () => {
    expect(lerAmbiente(base).senha).toBeNull();
    expect(lerAmbiente({ ...base, LAWFY_TEST_SEED_SENHA: '' }).senha).toBeNull();
  });

  it('definida, precisa de 8 caracteres ou mais', () => {
    expect(() => lerAmbiente({ ...base, LAWFY_TEST_SEED_SENHA: '1234567' })).toThrow('menos de 8 caracteres');
    expect(lerAmbiente({ ...base, LAWFY_TEST_SEED_SENHA: SENHA }).senha).toBe(SENHA);
  });
});

describe('semear: o fluxo inteiro', () => {
  const env = {
    LAWFY_TEST_SUPABASE_URL: `https://${REF_LAWFY_TEST}.supabase.co`,
    LAWFY_TEST_SUPABASE_KEY: 'chave-que-nao-pode-vazar',
    LAWFY_TEST_SEED_SENHA: SENHA,
  };

  it('garante a usuária, apaga tudo dela antes de gravar, grava, e imprime email e senha', async () => {
    const admin = clienteFalso({ paginas: [[{ id: UID, email: EMAIL }]] });
    const log = vi.fn();
    await semear({ env, criarCliente: () => admin, agora: new Date('2026-12-25T02:00:00Z'), log });

    const tipos = admin.ops.map((o) => o.op);
    const ultimoDelete = tipos.lastIndexOf('delete');
    expect(tipos.slice(0, ultimoDelete + 1).every((t) => t === 'delete')).toBe(true);
    expect(tipos.slice(ultimoDelete + 1).every((t) => t === 'insert')).toBe(true);
    expect(ultimoDelete).toBe(LIMPEZA_ESPERADA.length - 1);

    const saida = log.mock.calls.map((c) => c[0]).join('\n');
    expect(saida).toContain('hoje = 2026-12-24');
    expect(saida).toContain(`Email: ${EMAIL}`);
    expect(saida).toContain(`Senha: ${SENHA}`);
    expect(saida).toContain(`Nome: ${NOME}`);
    expect(saida).not.toContain('chave-que-nao-pode-vazar');
  });

  it('sem a senha no ambiente: não troca a senha da existente, e a saída diz isso', async () => {
    const admin = clienteFalso({ paginas: [[{ id: UID, email: EMAIL }]] });
    const log = vi.fn();
    const { LAWFY_TEST_SEED_SENHA: _semSenha, ...semSenha } = env;
    await semear({ env: semSenha, criarCliente: () => admin, log });
    expect(admin.auth.admin.updateUserById.mock.calls[0][1]).not.toHaveProperty('password');
    expect(log.mock.calls.map((c) => c[0]).join('\n')).toContain('Senha: a de antes, sem mudança');
  });

  // A ausência de acúmulo no banco (cascatas, órfãos) só a execução real no
  // lawfy-test prova; aqui, só a sequência de operações.
  it('rodar duas vezes repete a mesma sequência de operações: a limpeza inteira, depois a gravação', async () => {
    const admin = clienteFalso({ paginas: [[{ id: UID, email: EMAIL }]] });
    await semear({ env, criarCliente: () => admin, log: () => {} });
    const primeira = admin.ops.length;
    await semear({ env, criarCliente: () => admin, log: () => {} });
    expect(admin.ops.slice(primeira).map((o) => [o.op, o.tabela]))
      .toEqual(admin.ops.slice(0, primeira).map((o) => [o.op, o.tabela]));
  });
});

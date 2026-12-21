import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ratearEmCentavos, somarMeses } from '../../src/utils/financeiro';
import { adminParaConferencia, adminParaLimpeza, clienteComo, cpfAleatorio, type Sessao } from './helpers';
import { MARCADOR, USUARIA_A, USUARIA_B, senhaDeTeste } from './usuarias';

// Matriz de isolamento POR DONO na cadeia cliente → processo → financeiro → parcelas.
// A usuária A semeia a cadeia; a usuária B tenta ler, editar, apagar e se pendurar
// nela. Toda tentativa é feita pelo cliente da B (RLS dela). O admin só relê o
// estado real e limpa no fim.

type Tabela = 'clientes' | 'processos' | 'financeiro' | 'parcelas';

describe('isolamento por dono na cadeia cliente → processo → financeiro → parcelas', () => {
  let a: Sessao;
  let b: Sessao;
  const ids = { cliente: 0, processo: 0, financeiro: 0, parcelas: [] as number[] };

  beforeAll(async () => {
    // Login UMA vez; todos os testes reusam as duas sessões.
    const senha = senhaDeTeste();
    a = await clienteComo(USUARIA_A, senha);
    b = await clienteComo(USUARIA_B, senha);

    // Cadeia da A, do jeito que os controllers criam, com o cliente dela.
    const { data: cliente, error: eCliente } = await a.db
      .from('clientes')
      .insert([{ nome: `${MARCADOR} cliente da A`, cpf_cnpj: cpfAleatorio(), user_id: a.userId }])
      .select()
      .single();
    if (eCliente) throw new Error(`semear cliente: ${eCliente.message}`);
    ids.cliente = cliente.id;

    // processoController.cadastrar usa esta RPC (migration 004).
    const { data: processo, error: eProcesso } = await a.db.rpc('criar_processo_com_devedores', {
      p_cliente_id: ids.cliente,
      p_nome_partes: `${MARCADOR} partes do processo da A`,
      p_tipo: 'judicial',
      p_status: 'ativo',
    });
    if (eProcesso) throw new Error(`semear processo: ${eProcesso.message}`);
    ids.processo = processo.id;

    // financeiroController.gerarContrato: financeiro e depois as parcelas.
    const totalCentavos = 100000;
    const { data: financeiro, error: eFin } = await a.db
      .from('financeiro')
      .insert([{
        processo_id: ids.processo,
        tipo: 'receita',
        valor_total: totalCentavos / 100,
        descricao: `${MARCADOR} honorários da A`,
        status: 'pendente',
        user_id: a.userId,
      }])
      .select()
      .single();
    if (eFin) throw new Error(`semear financeiro: ${eFin.message}`);
    ids.financeiro = financeiro.id;

    const { data: parcelas, error: eParc } = await a.db
      .from('parcelas')
      .insert(
        ratearEmCentavos(totalCentavos, 3).map((centavos, i) => ({
          financeiro_id: ids.financeiro,
          valor_parcela: centavos / 100,
          data_vencimento: somarMeses('2030-01-15', i + 1),
          pago: false,
          user_id: a.userId,
        })),
      )
      .select('id');
    if (eParc) throw new Error(`semear parcelas: ${eParc.message}`);
    ids.parcelas = parcelas.map((p) => p.id);

    // Pré-condição: a própria A enxerga a cadeia inteira, senão os testes da B
    // passariam à toa.
    const vistos = async (tabela: Tabela, alvo: number[]) =>
      ((await a.db.from(tabela).select('id').in('id', alvo)).data ?? []).map((r) => r.id).sort();
    expect(await vistos('clientes', [ids.cliente])).toEqual([ids.cliente]);
    expect(await vistos('processos', [ids.processo])).toEqual([ids.processo]);
    expect(await vistos('financeiro', [ids.financeiro])).toEqual([ids.financeiro]);
    expect(ids.parcelas).toHaveLength(3);
    expect(await vistos('parcelas', ids.parcelas)).toEqual([...ids.parcelas].sort());
  });

  afterAll(async () => {
    // Da folha para a raiz, só o que está marcado com [int].
    if (ids.processo) {
      const { data: fins } = await adminParaLimpeza
        .from('financeiro').select('id').eq('processo_id', ids.processo).like('descricao', `${MARCADOR}%`);
      const finIds = (fins ?? []).map((f) => f.id);
      if (finIds.length) {
        await adminParaLimpeza.from('parcelas').delete().in('financeiro_id', finIds);
        await adminParaLimpeza.from('financeiro').delete().in('id', finIds);
      }
    }
    if (ids.cliente) {
      await adminParaLimpeza.from('processos').delete()
        .eq('cliente_id', ids.cliente).like('nome_partes', `${MARCADOR}%`);
      await adminParaLimpeza.from('clientes').delete()
        .eq('id', ids.cliente).like('nome', `${MARCADOR}%`);
    }
  });

  // ── Leitura ────────────────────────────────────────────────────────────────

  it.each<{ tabela: Tabela; alvo: () => number[] }>([
    { tabela: 'clientes', alvo: () => [ids.cliente] },
    { tabela: 'processos', alvo: () => [ids.processo] },
    { tabela: 'financeiro', alvo: () => [ids.financeiro] },
    { tabela: 'parcelas', alvo: () => ids.parcelas },
  ])('B não enxerga $tabela da A no select', async ({ tabela, alvo }) => {
    // Arrange
    const idsDaA = alvo();

    // Act: lista tudo o que a B vê nessa tabela
    const { data, error } = await b.db.from(tabela).select('id');

    // Assert
    expect(error).toBeNull();
    const vistosPelaB = (data ?? []).map((r) => r.id);
    for (const id of idsDaA) expect(vistosPelaB).not.toContain(id);
  });

  // ── Edição ─────────────────────────────────────────────────────────────────

  // Textos novos mantêm o [int] para a limpeza achar a linha mesmo se vazar.
  // Parcelas não têm texto: muda pago, campo seguro.
  it.each<{ tabela: Tabela; campo: string; valor: string | boolean; alvo: () => number }>([
    { tabela: 'clientes', campo: 'nome', valor: `${MARCADOR} alterado pela B`, alvo: () => ids.cliente },
    { tabela: 'processos', campo: 'nome_partes', valor: `${MARCADOR} alterado pela B`, alvo: () => ids.processo },
    { tabela: 'financeiro', campo: 'descricao', valor: `${MARCADOR} alterado pela B`, alvo: () => ids.financeiro },
    { tabela: 'parcelas', campo: 'pago', valor: true, alvo: () => ids.parcelas[0] },
  ])('B tenta editar $tabela da A por id e a linha não muda', async ({ tabela, campo, valor, alvo }) => {
    // Arrange: estado real antes, lido pelo admin
    const id = alvo();
    const { data: antes } = await adminParaConferencia.from(tabela).select('*').eq('id', id).single();
    expect(antes).not.toBeNull();

    // Act
    const { data: alteradasPelaB } = await b.db
      .from(tabela)
      .update({ [campo]: valor })
      .eq('id', id)
      .select('id');

    // Assert
    expect(alteradasPelaB ?? []).toEqual([]);
    const { data: depois } = await adminParaConferencia.from(tabela).select('*').eq('id', id).single();
    expect(depois).toEqual(antes);
  });

  // ── Exclusão ───────────────────────────────────────────────────────────────
  // Da folha para a raiz: se algum vazar, a cascata não esconde os seguintes.

  it.each<{ tabela: Tabela; alvo: () => number }>([
    { tabela: 'parcelas', alvo: () => ids.parcelas[0] },
    { tabela: 'financeiro', alvo: () => ids.financeiro },
    { tabela: 'processos', alvo: () => ids.processo },
    { tabela: 'clientes', alvo: () => ids.cliente },
  ])('B tenta apagar $tabela da A por id e a linha continua existindo', async ({ tabela, alvo }) => {
    // Arrange
    const id = alvo();

    // Act
    const { data: apagadasPelaB } = await b.db.from(tabela).delete().eq('id', id).select('id');

    // Assert
    expect(apagadasPelaB ?? []).toEqual([]);
    const { data: aindaLa } = await adminParaConferencia.from(tabela).select('id').eq('id', id);
    expect(aindaLa).toEqual([{ id }]);
  });

  // ── Inserção pendurada na cadeia da A ──────────────────────────────────────

  // filhosDoPai: ids reais (admin) dos filhos do registro da A, antes e depois.
  const filhos = (tabela: Tabela, coluna: string, idPai: () => number) => async () =>
    ((await adminParaConferencia.from(tabela).select('id').eq(coluna, idPai()).order('id')).data ?? [])
      .map((r) => r.id);

  it.each<{
    filho: string;
    pai: string;
    via: string;
    filhosDoPai: () => Promise<number[]>;
    esperados: () => number[];
    inserir: () => PromiseLike<{ error: { code?: string } | null }>;
  }>([
    {
      filho: 'processo',
      pai: 'cliente',
      via: 'RPC criar_processo_com_devedores, como o app',
      filhosDoPai: filhos('processos', 'cliente_id', () => ids.cliente),
      esperados: () => [ids.processo],
      inserir: () =>
        b.db.rpc('criar_processo_com_devedores', {
          p_cliente_id: ids.cliente,
          p_nome_partes: `${MARCADOR} processo da B no cliente da A (rpc)`,
        }),
    },
    {
      filho: 'processo',
      pai: 'cliente',
      via: 'insert direto',
      filhosDoPai: filhos('processos', 'cliente_id', () => ids.cliente),
      esperados: () => [ids.processo],
      inserir: () =>
        b.db.from('processos').insert([{
          cliente_id: ids.cliente,
          nome_partes: `${MARCADOR} processo da B no cliente da A (insert)`,
          tipo: 'judicial',
          status: 'ativo',
          user_id: b.userId,
        }]),
    },
    {
      filho: 'financeiro',
      pai: 'processo',
      via: 'insert direto, como o app',
      filhosDoPai: filhos('financeiro', 'processo_id', () => ids.processo),
      esperados: () => [ids.financeiro],
      inserir: () =>
        b.db.from('financeiro').insert([{
          processo_id: ids.processo,
          tipo: 'receita',
          valor_total: 1,
          descricao: `${MARCADOR} financeiro da B no processo da A`,
          status: 'pendente',
          user_id: b.userId,
        }]),
    },
    {
      filho: 'parcela',
      pai: 'financeiro',
      via: 'insert direto, como o app',
      filhosDoPai: filhos('parcelas', 'financeiro_id', () => ids.financeiro),
      esperados: () => [...ids.parcelas].sort((x, y) => x - y),
      inserir: () =>
        b.db.from('parcelas').insert([{
          financeiro_id: ids.financeiro,
          valor_parcela: 0.01,
          data_vencimento: '2030-12-15',
          pago: false,
          user_id: b.userId,
        }]),
    },
  ])('B não consegue criar $filho pendurado no $pai da A ($via)', async ({ filhosDoPai, esperados, inserir }) => {
    // Arrange: o registro da A tem só os filhos semeados
    expect(await filhosDoPai()).toEqual(esperados());

    // Act
    const { error } = await inserir();

    // Assert: recusado pelo RLS (42501) e nada novo sob o registro da A
    expect(error?.code).toBe('42501');
    expect(await filhosDoPai()).toEqual(esperados());
  });
});

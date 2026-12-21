import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  adminParaConferencia,
  adminParaLimpeza,
  clienteComo,
  compartilharPeloAdmin,
  cpfAleatorio,
  descompartilharPeloAdmin,
  type Sessao,
} from './helpers';
import { MARCADOR, USUARIA_A, USUARIA_B, senhaDeTeste } from './usuarias';

// Isolamento da parte contrária (tabela devedores) e dos vínculos com processos
// (processo_devedores).
//
// A semeia cliente CA → processo PA → parte contrária D vinculada a PA.
// B semeia cliente CB → processo PB e uma parte contrária própria DB.
// Toda tentativa é feita pelo cliente da B. O admin só compartilha (caminho
// legítimo do backend), relê o estado real e limpa.
//
// FOLLOW-UP (decisão da fase multi-firma, sem teste por enquanto):
//   - Persistência: se B vincula D a um processo próprio enquanto CA está
//     compartilhado, B continua enxergando D depois do descompartilhamento,
//     porque D segue vinculada a um processo que B vê.
//   - Espalhamento: se B depois compartilha CB com uma terceira usuária, essa
//     usuária também passa a enxergar D, sem nunca ter tido acesso a CA.
//   Nos dois casos só a LEITURA de D se espalha; editar e apagar seguem só da A.

describe('isolamento da parte contrária (devedores e processo_devedores)', () => {
  let a: Sessao;
  let b: Sessao;
  const ids = { ca: 0, pa: 0, d: 0, cb: 0, pb: 0, db: 0 };

  // ── Utilitários ─────────────────────────────────────────────────────────────

  const vinculosReais = async (processoId: number) =>
    ((await adminParaConferencia.from('processo_devedores').select('devedor_id').eq('processo_id', processoId)
      .order('devedor_id')).data ?? []).map((v) => v.devedor_id);

  const devedorReal = async (id: number) =>
    (await adminParaConferencia.from('devedores').select('*').eq('id', id)).data ?? [];

  const bEnxergaDevedor = async (id: number) => {
    const { data, error } = await b.db.from('devedores').select('id').eq('id', id);
    if (error) throw new Error(`select da B em devedores: ${error.message}`);
    return (data ?? []).length === 1;
  };

  // ── Semeadura e limpeza ─────────────────────────────────────────────────────

  beforeAll(async () => {
    const senha = senhaDeTeste();
    a = await clienteComo(USUARIA_A, senha);
    b = await clienteComo(USUARIA_B, senha);

    const semearCliente = async (s: Sessao, rotulo: string) => {
      const { data, error } = await s.db
        .from('clientes')
        .insert([{ nome: `${MARCADOR} ${rotulo}`, cpf_cnpj: cpfAleatorio(), user_id: s.userId }])
        .select().single();
      if (error) throw new Error(`semear ${rotulo}: ${error.message}`);
      return data.id as number;
    };

    // devedorController.cadastrar: insert com o user_id da usuária.
    const semearDevedor = async (s: Sessao, rotulo: string) => {
      const { data, error } = await s.db
        .from('devedores')
        .insert([{ nome: `${MARCADOR} ${rotulo}`, cpf_cnpj: cpfAleatorio(), user_id: s.userId }])
        .select().single();
      if (error) throw new Error(`semear ${rotulo}: ${error.message}`);
      return data.id as number;
    };

    // processoController.cadastrar: RPC da migration 004.
    const semearProcesso = async (s: Sessao, clienteId: number, rotulo: string, devedorIds: number[]) => {
      const { data, error } = await s.db.rpc('criar_processo_com_devedores', {
        p_cliente_id: clienteId,
        p_nome_partes: `${MARCADOR} ${rotulo}`,
        p_devedor_ids: devedorIds,
      });
      if (error) throw new Error(`semear ${rotulo}: ${error.message}`);
      return data.id as number;
    };

    ids.ca = await semearCliente(a, 'cliente CA da A');
    ids.d = await semearDevedor(a, 'parte contrária D da A');
    ids.pa = await semearProcesso(a, ids.ca, 'processo PA da A', [ids.d]);

    ids.cb = await semearCliente(b, 'cliente CB da B');
    ids.db = await semearDevedor(b, 'parte contrária DB da B');
    ids.pb = await semearProcesso(b, ids.cb, 'processo PB da B', []);

    // Pré-condição: a A enxerga D e o vínculo PA–D.
    expect((await a.db.from('devedores').select('id').eq('id', ids.d)).data).toEqual([{ id: ids.d }]);
    expect((await a.db.from('processo_devedores').select('devedor_id').eq('processo_id', ids.pa)).data)
      .toEqual([{ devedor_id: ids.d }]);
  });

  // Estado-base de todo teste: CA sem compartilhamento, PB sem vínculos, PA só com D.
  // Zerar os vínculos de PB evita que um vínculo PB–D (legítimo no bloco com
  // compartilhamento) deixe D visível para a B nos testes seguintes.
  beforeEach(async () => {
    await descompartilharPeloAdmin(ids.ca);
    await adminParaConferencia.from('processo_devedores').delete().eq('processo_id', ids.pb);
    expect(await vinculosReais(ids.pa)).toEqual([ids.d]);
    expect(await bEnxergaDevedor(ids.d)).toBe(false);
  });

  afterAll(async () => {
    const clientes = [ids.ca, ids.cb].filter(Boolean);
    const processos = [ids.pa, ids.pb].filter(Boolean);
    if (clientes.length) await adminParaLimpeza.from('cliente_permissoes').delete().in('cliente_id', clientes);
    if (processos.length) await adminParaLimpeza.from('processo_devedores').delete().in('processo_id', processos);
    // Todos os devedores [int] das duas usuárias, inclusive um forjado pela B em nome da A.
    await adminParaLimpeza.from('devedores').delete()
      .in('user_id', [a.userId, b.userId]).like('nome', `${MARCADOR}%`);
    if (clientes.length) {
      await adminParaLimpeza.from('processos').delete().in('cliente_id', clientes).like('nome_partes', `${MARCADOR}%`);
      await adminParaLimpeza.from('clientes').delete().in('id', clientes).like('nome', `${MARCADOR}%`);
    }
  });

  // ── Sem compartilhamento: garantias duras ───────────────────────────────────

  describe('sem compartilhamento', () => {
    it('B não enxerga D no select de devedores', async () => {
      // Act: lista tudo o que a B vê, como o GET /devedores
      const { data, error } = await b.db.from('devedores').select('id');

      // Assert
      expect(error).toBeNull();
      const vistos = (data ?? []).map((d) => d.id);
      expect(vistos).toContain(ids.db); // controle: a própria ela vê
      expect(vistos).not.toContain(ids.d);
    });

    it('B tenta editar D: 0 linhas e D não muda', async () => {
      // Arrange
      const antes = await devedorReal(ids.d);

      // Act
      const { data } = await b.db.from('devedores')
        .update({ nome: `${MARCADOR} alterado pela B` }).eq('id', ids.d).select('id');

      // Assert
      expect(data ?? []).toEqual([]);
      expect(await devedorReal(ids.d)).toEqual(antes);
    });

    it('B tenta apagar D: 0 linhas e D continua existindo', async () => {
      // Act
      const { data } = await b.db.from('devedores').delete().eq('id', ids.d).select('id');

      // Assert
      expect(data ?? []).toEqual([]);
      expect(await devedorReal(ids.d)).toHaveLength(1);
    });

    it('B tenta inserir um devedor com o user_id da A: recusado', async () => {
      // Arrange
      const nome = `${MARCADOR} devedor forjado pela B em nome da A ${cpfAleatorio()}`;

      // Act
      const { error } = await b.db.from('devedores')
        .insert([{ nome, cpf_cnpj: cpfAleatorio(), user_id: a.userId }]);

      // Assert
      expect(error?.code).toBe('42501');
      expect((await adminParaConferencia.from('devedores').select('id').eq('nome', nome)).data).toEqual([]);
    });

    it.each<{ via: string; tentar: () => PromiseLike<{ error: unknown }> }>([
      {
        via: 'insert direto',
        tentar: () => b.db.from('processo_devedores').insert([{ processo_id: ids.pa, devedor_id: ids.db }]),
      },
      {
        via: 'RPC definir_devedores_do_processo, como o app',
        tentar: () => b.db.rpc('definir_devedores_do_processo', { p_processo_id: ids.pa, p_devedor_ids: [ids.db] }),
      },
    ])('B tenta pendurar um vínculo no processo PA da A: recusado ($via)', async ({ tentar }) => {
      // Act
      const { error } = await tentar();

      // Assert: PA continua só com D (a RPC, se vazasse, também apagaria o PA–D)
      expect(error).not.toBeNull();
      expect(await vinculosReais(ids.pa)).toEqual([ids.d]);
    });

    it.each<{ via: string; tentar: () => PromiseLike<{ error: unknown }> }>([
      {
        via: 'insert direto',
        tentar: () => b.db.from('processo_devedores').insert([{ processo_id: ids.pb, devedor_id: ids.d }]),
      },
      {
        via: 'RPC definir_devedores_do_processo, como o app',
        tentar: () => b.db.rpc('definir_devedores_do_processo', { p_processo_id: ids.pb, p_devedor_ids: [ids.d] }),
      },
    ])('B tenta vincular D, que não vê, ao próprio processo PB: recusado ($via)', async ({ tentar }) => {
      // Act
      const { error } = await tentar();

      // Assert
      expect(error).not.toBeNull();
      expect(await vinculosReais(ids.pb)).toEqual([]);
      expect(await bEnxergaDevedor(ids.d)).toBe(false);
    });
  });

  // ── Com compartilhamento: reaproveitamento sem poder de dona ────────────────

  describe('com CA compartilhado com a B', () => {
    beforeEach(async () => {
      await compartilharPeloAdmin(ids.ca, [b.userId]);
    });

    it('B passa a enxergar D, via o processo PA que agora vê', async () => {
      // Act
      const enxerga = await bEnxergaDevedor(ids.d);

      // Assert
      expect(enxerga).toBe(true);
    });

    it('B consegue vincular D ao próprio processo PB (reaproveitamento)', async () => {
      // Act: mesmo caminho do PUT /processos/:id com devedor_ids
      const { error } = await b.db.rpc('definir_devedores_do_processo', {
        p_processo_id: ids.pb,
        p_devedor_ids: [ids.d],
      });

      // Assert
      expect(error).toBeNull();
      expect(await vinculosReais(ids.pb)).toEqual([ids.d]);
      expect(await vinculosReais(ids.pa)).toEqual([ids.d]); // o vínculo da A segue intacto
    });

    it('B continua sem editar D: 0 linhas e D não muda', async () => {
      // Arrange
      expect(await bEnxergaDevedor(ids.d)).toBe(true);
      const antes = await devedorReal(ids.d);

      // Act
      const { data } = await b.db.from('devedores')
        .update({ nome: `${MARCADOR} alterado pela B` }).eq('id', ids.d).select('id');

      // Assert
      expect(data ?? []).toEqual([]);
      expect(await devedorReal(ids.d)).toEqual(antes);
    });

    it('B continua sem apagar D: 0 linhas e D continua existindo', async () => {
      // Arrange
      expect(await bEnxergaDevedor(ids.d)).toBe(true);

      // Act
      const { data } = await b.db.from('devedores').delete().eq('id', ids.d).select('id');

      // Assert
      expect(data ?? []).toEqual([]);
      expect(await devedorReal(ids.d)).toHaveLength(1);
    });
  });
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sincronizarIntimacoes, type ResumoSincronizacao } from '../../src/jobs/sincronizarIntimacoes';
import { respostaDjenOab483MG, respostaJson } from '../fixtures/djen';
import {
  adminParaConferencia,
  adminParaLimpeza,
  clienteComo,
  compartilharPeloAdmin,
  cpfAleatorio,
  type Sessao,
} from './helpers';
import { MARCADOR, USUARIA_A, USUARIA_B, senhaDeTeste } from './usuarias';

// Job de sincronização de intimações contra o banco real do lawfy-test, com o
// DJEN trocado por um fetch falso que devolve a resposta real gravada da OAB
// 483/MG, com nomes fictícios (6 comunicações, de 2026-12-01 a 2026-12-11).
//
// O job roda com o cliente admin, como em produção. A semeadura é feita pelas
// próprias usuárias. O admin só compartilha (caminho legítimo do backend),
// confere o estado real do banco e limpa. O que cada usuária vê é afirmado
// pelo cliente com o JWT dela.
//
// A semeia a OAB do teste, o cliente CA e o processo PA com o número da
// comunicação 1 em máscara. B semeia o cliente CB e o processo PB com o número
// da comunicação 3 só em dígitos, sem compartilhar com A.

const HOJE = '2026-12-15';
const fixture = respostaDjenOab483MG();
const hashDe = (indice: number) => fixture.items[indice].hash as string;

// Comunicação 0: processo PA, da A. Comunicação 2: processo PB, da B.
// Comunicações 4 e 5: mesmo processo, que ninguém cadastrou.
const NUMERO_PA = '0708976-16.2018.8.13.0024';
const NUMERO_PB = '18236482520158130024';

// O job percorre todas as OABs ativas do banco, inclusive as que não são do
// teste (como uma 483/MG real cadastrada para smoke). Por isso a OAB do teste
// tem um número só dela, e só ela recebe a fixture; qualquer outra recebe uma
// resposta vazia, e o teste não grava nada fora do que semeou.
const OAB_DO_TESTE = { numero_oab: '999483', uf_oab: 'MG' };
const fetchFalso = (async (entrada: string | URL | Request) => {
  const url = new URL(entrada instanceof Request ? entrada.url : String(entrada));
  const ehDoTeste = url.searchParams.get('numeroOab') === OAB_DO_TESTE.numero_oab
    && url.searchParams.get('ufOab') === OAB_DO_TESTE.uf_oab;
  return respostaJson(ehDoTeste ? respostaDjenOab483MG() : { status: 'success', message: 'Sucesso', count: 0, items: [] });
}) as typeof fetch;

describe('sincronização de intimações (job com o DJEN falso)', () => {
  let a: Sessao;
  let b: Sessao;
  const ids = { oab: '', ca: 0, pa: 0, cb: 0, pb: 0 };

  const rodarJob = () => sincronizarIntimacoes(adminParaConferencia, { hoje: HOJE, fetchFn: fetchFalso });
  const resultadoDaOab = (resumo: ResumoSincronizacao) => resumo.oabs.find((r) => r.oabId === ids.oab);

  // Estado real no banco, ignorando o RLS: só para conferência.
  const intimacoesReais = async () => {
    const { data, error } = await adminParaConferencia.from('intimacao')
      .select('hash, numero_processo, processo_id').eq('oab_id', ids.oab);
    if (error) throw new Error(`conferir intimações: ${error.message}`);
    return data;
  };
  const processoDe = async (indice: number) =>
    (await intimacoesReais()).find((i) => i.hash === hashDe(indice))?.processo_id;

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

    // processoController.cadastrar: RPC da migration 004.
    const semearProcesso = async (s: Sessao, clienteId: number, numero: string, rotulo: string) => {
      const { data, error } = await s.db.rpc('criar_processo_com_devedores', {
        p_cliente_id: clienteId,
        p_numero_processo: numero,
        p_nome_partes: `${MARCADOR} ${rotulo}`,
        p_tipo: 'judicial',
        p_devedor_ids: [],
      });
      if (error) throw new Error(`semear ${rotulo}: ${error.message}`);
      return (data as { id: number }).id;
    };

    // A cadastra a própria OAB, pela política insert_proprio.
    const { data: oab, error: eOab } = await a.db.from('oab_monitorada')
      .insert([{ nome: `${MARCADOR} OAB da A`, ...OAB_DO_TESTE }])
      .select().single();
    if (eOab) throw new Error(`semear OAB da A: ${eOab.message}`);
    ids.oab = oab.id;

    ids.ca = await semearCliente(a, 'cliente CA');
    ids.pa = await semearProcesso(a, ids.ca, NUMERO_PA, 'processo PA');
    ids.cb = await semearCliente(b, 'cliente CB');
    ids.pb = await semearProcesso(b, ids.cb, NUMERO_PB, 'processo PB');
  });

  afterAll(async () => {
    // A OAB leva as intimações em cascata; os clientes levam os processos.
    if (ids.oab) await adminParaLimpeza.from('oab_monitorada').delete().eq('id', ids.oab);
    const clientes = [ids.ca, ids.cb].filter(Boolean);
    if (clientes.length) await adminParaLimpeza.from('clientes').delete().in('id', clientes);
  });

  // ── Primeira execução ───────────────────────────────────────────────────────

  describe('primeira execução', () => {
    let resumo: ResumoSincronizacao;

    beforeAll(async () => {
      resumo = await rodarJob();
    });

    it('consulta a janela dos últimos 15 dias', () => {
      expect({ inicio: resumo.inicio, fim: resumo.fim }).toEqual({ inicio: '2026-12-01', fim: HOJE });
    });

    it('grava as 6 intimações da OAB, com número em dígitos e o item cru', async () => {
      // Arrange: execução no beforeAll

      // Act
      const { data, error } = await adminParaConferencia.from('intimacao')
        .select('hash, numero_processo, numero_processo_mascara, data_disponibilizacao, sigla_tribunal, raw')
        .eq('oab_id', ids.oab).eq('hash', hashDe(0)).single();

      // Assert
      expect(resultadoDaOab(resumo)).toMatchObject({ novas: 6 });
      expect(resultadoDaOab(resumo)?.erro).toBeUndefined();
      expect((await intimacoesReais()).map((i) => i.hash).sort())
        .toEqual(fixture.items.map((i) => i.hash as string).sort());
      if (error) throw new Error(error.message);
      expect(data).toMatchObject({
        numero_processo: '07089761620188130024',
        numero_processo_mascara: NUMERO_PA,
        data_disponibilizacao: '2026-12-11',
        sigla_tribunal: 'TJMG',
      });
      expect(data.raw).toEqual(fixture.items[0]);
    });

    it('casa com o processo da dona de número equivalente', async () => {
      // Arrange: PA cadastrado com máscara, o DJEN manda só dígitos

      // Act
      const processoId = await processoDe(0);

      // Assert
      expect(processoId).toBe(ids.pa);
      expect(resultadoDaOab(resumo)).toMatchObject({ casadas: 1 });
    });

    it('não casa quando não há processo com aquele número', async () => {
      // Arrange: ninguém cadastrou o processo das comunicações 4 e 5

      // Act
      const processos = [await processoDe(1), await processoDe(3), await processoDe(4), await processoDe(5)];

      // Assert
      expect(processos).toEqual([null, null, null, null]);
    });

    it('não casa com processo de outra usuária que a dona não vê', async () => {
      // Arrange: PB é da B, tem o número da comunicação 2 e não está compartilhado com A

      // Act
      const processoId = await processoDe(2);

      // Assert
      expect(processoId).toBeNull();
    });

    it('só a dona da OAB vê as intimações e a OAB', async () => {
      // Arrange: leitura pelo cliente com o JWT de cada usuária

      // Act
      const daA = await a.db.from('intimacao').select('id').eq('oab_id', ids.oab);
      const daB = await b.db.from('intimacao').select('id').eq('oab_id', ids.oab);
      const oabPelaB = await b.db.from('oab_monitorada').select('id').eq('id', ids.oab);

      // Assert
      expect(daA.error).toBeNull();
      expect(daA.data).toHaveLength(6);
      expect(daB.error).toBeNull();
      expect(daB.data).toEqual([]);
      expect(oabPelaB.error).toBeNull();
      expect(oabPelaB.data).toEqual([]);
    });
  });

  // ── Segunda execução ────────────────────────────────────────────────────────

  describe('segunda execução, depois de B compartilhar CB com A', () => {
    let resumo: ResumoSincronizacao;

    beforeAll(async () => {
      await compartilharPeloAdmin(ids.cb, [a.userId]);
      resumo = await rodarJob();
    });

    it('rodar de novo não duplica', async () => {
      // Arrange: execução no beforeAll

      // Act
      const intimacoes = await intimacoesReais();

      // Assert
      expect(resultadoDaOab(resumo)).toMatchObject({ novas: 0 });
      expect(intimacoes).toHaveLength(6);
    });

    it('casa com o processo que passou a ser compartilhado com a dona', async () => {
      // Arrange: CB agora compartilhado com A; PB cadastrado só com dígitos

      // Act
      const processoId = await processoDe(2);

      // Assert
      expect(processoId).toBe(ids.pb);
      expect(resultadoDaOab(resumo)).toMatchObject({ casadas: 1 });
    });

    it('mantém o vínculo já feito e continua sem casar o que não tem processo', async () => {
      // Arrange: execução no beforeAll

      // Act
      const processos = [await processoDe(0), await processoDe(4), await processoDe(5)];

      // Assert
      expect(processos).toEqual([ids.pa, null, null]);
    });
  });
});

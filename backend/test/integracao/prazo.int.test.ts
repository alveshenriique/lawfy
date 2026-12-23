import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sincronizarIntimacoes } from '../../src/jobs/sincronizarIntimacoes';
import { somarDias } from '../../src/utils/financeiro';
import { calcularPrazo, feriadosNacionais, montarNaoUteis } from '../../src/utils/prazo';
import { respostaDjenOab483MG, respostaJson } from '../fixtures/djen';
import { adminParaConferencia, adminParaConstraint, adminParaLimpeza, clienteComo, type Sessao } from './helpers';
import { DESCRICAO_FERIADO_DE_TESTE, MARCADOR, USUARIA_A, USUARIA_B, senhaDeTeste } from './usuarias';

// Migration 007 no banco real do lawfy-test: feriado (dado de referência) e
// prazo (da dona da OAB da intimação).
//
// Cada usuária cadastra a própria OAB pelo JWT. As intimações chegam pelo
// caminho normal: o job de sincronização, com o DJEN trocado por um fetch
// falso. Toda leitura e tentativa de escrita das usuárias passa pelo cliente
// com o JWT delas; o admin só relê o estado real e limpa.

// Números de OAB só do teste. O job percorre todas as OABs ativas do banco;
// qualquer outra recebe uma resposta vazia.
const OAB_A = '999007';
const OAB_B = '999008';
const fixture = respostaDjenOab483MG();

// 42501 é insufficient_privilege: sai tanto do RLS quanto de falta de GRANT.
// A mensagem separa os dois.
const recusaDoRls = (tabela: string) => ({
  code: '42501',
  message: `new row violates row-level security policy for table "${tabela}"`,
});

const fetchFalso = (async (entrada: string | URL | Request) => {
  const url = new URL(entrada instanceof Request ? entrada.url : String(entrada));
  const numero = url.searchParams.get('ufOab') === 'MG' ? url.searchParams.get('numeroOab') : null;
  const items = numero === OAB_A ? [fixture.items[0]] : numero === OAB_B ? [fixture.items[1]] : [];
  return respostaJson({ status: 'success', message: 'Sucesso', count: items.length, items });
}) as typeof fetch;

describe('feriados e prazos (migration 007)', () => {
  let a: Sessao;
  let b: Sessao;
  const ids = { oabA: '', oabB: '', intimacaoA: '', intimacaoB: '', prazo: '' };

  const prazoReal = async () => {
    const { data, error } = await adminParaConferencia.from('prazo').select('*').eq('id', ids.prazo);
    if (error) throw new Error(`conferir prazo: ${error.message}`);
    return data;
  };

  beforeAll(async () => {
    const senha = senhaDeTeste();
    a = await clienteComo(USUARIA_A, senha);
    b = await clienteComo(USUARIA_B, senha);

    // Cada uma cadastra a própria OAB, pela política insert_proprio.
    const cadastrarOab = async (s: Sessao, numero: string) => {
      const { data, error } = await s.db.from('oab_monitorada')
        .insert([{ nome: `${MARCADOR} OAB para prazo`, numero_oab: numero, uf_oab: 'MG' }])
        .select().single();
      if (error) throw new Error(`semear OAB ${numero}: ${error.message}`);
      return data.id as string;
    };
    ids.oabA = await cadastrarOab(a, OAB_A);
    ids.oabB = await cadastrarOab(b, OAB_B);

    // As intimações chegam pelo job, como em produção.
    const resumo = await sincronizarIntimacoes(adminParaConferencia, { hoje: '2026-12-15', fetchFn: fetchFalso });
    const falhas = resumo.oabs.filter((r) => [ids.oabA, ids.oabB].includes(r.oabId) && r.erro);
    if (falhas.length) throw new Error(`job de sincronização: ${JSON.stringify(falhas)}`);

    // Cada dona lê a própria intimação pelo JWT.
    const lerIntimacao = async (s: Sessao, oabId: string) => {
      const { data, error } = await s.db.from('intimacao').select('id').eq('oab_id', oabId).single();
      if (error) throw new Error(`ler intimação da OAB ${oabId}: ${error.message}`);
      return data.id as string;
    };
    ids.intimacaoA = await lerIntimacao(a, ids.oabA);
    ids.intimacaoB = await lerIntimacao(b, ids.oabB);
  });

  afterAll(async () => {
    // A OAB leva a intimação e o prazo em cascata.
    const oabs = [ids.oabA, ids.oabB].filter(Boolean);
    if (oabs.length) await adminParaLimpeza.from('oab_monitorada').delete().in('id', oabs);
    await adminParaLimpeza.from('feriado').delete().eq('descricao', DESCRICAO_FERIADO_DE_TESTE);
  });

  // ── Feriado ─────────────────────────────────────────────────────────────────

  it('o calendário lido pela usuária é exatamente o dos feriados nacionais por lei', async () => {
    // Arrange: os nacionais por lei federal, os únicos confirmados
    const nacionais = [2026, 2027, 2028].flatMap((ano) => feriadosNacionais(ano)).map((f) => f.data).sort();

    // Act
    const { data, error } = await a.db.from('feriado').select('data, abrangencia, uf, confirmado')
      .gte('data', '2026-01-01').lte('data', '2028-12-31');
    const naoUteis = montarNaoUteis(data ?? [], 'MG');

    // Assert
    expect(error).toBeNull();
    expect([...naoUteis].sort()).toEqual(nacionais);
  });

  it('nenhum feriado não nacional está confirmado', async () => {
    // Arrange: forense e estadual só contam depois de a advogada confirmar

    // Act
    const { data, error } = await a.db.from('feriado').select('data, abrangencia, uf')
      .neq('abrangencia', 'nacional').eq('confirmado', true);

    // Assert
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it('a usuária não grava, não altera e não apaga feriado', async () => {
    // Arrange: data fora da semente, para a recusa só poder vir do RLS
    const natal = '2026-12-25';

    // Act
    const insercao = await a.db.from('feriado')
      .insert([{ data: '2030-07-15', abrangencia: 'forense', uf: 'MG', descricao: DESCRICAO_FERIADO_DE_TESTE }]);
    const alteracao = await a.db.from('feriado').update({ confirmado: true }).eq('data', '2026-12-08').select();
    const exclusao = await a.db.from('feriado').delete().eq('data', natal).eq('abrangencia', 'nacional').select();

    // Assert: sem política de escrita, update e delete não alcançam nenhuma linha,
    // qualquer que seja o estado anterior. O admin relê que o Natal continua lá.
    expect(insercao.error).toMatchObject(recusaDoRls('feriado'));
    expect(alteracao).toMatchObject({ error: null, data: [] });
    expect(exclusao).toMatchObject({ error: null, data: [] });
    const { data: natalReal } = await adminParaConferencia.from('feriado').select('id')
      .eq('data', natal).eq('abrangencia', 'nacional');
    expect(natalReal).toHaveLength(1);
  });

  it('o banco recusa uf fora do formato de duas letras maiúsculas', async () => {
    // Arrange: constraint, não RLS; por isso pelo admin, que é quem grava feriado

    // Act
    const { error } = await adminParaConstraint.from('feriado')
      .insert([{ data: '2030-07-16', abrangencia: 'forense', uf: 'mg', descricao: DESCRICAO_FERIADO_DE_TESTE }]);

    // Assert: 23514 é violação de CHECK
    expect(error?.code).toBe('23514');
  });

  // ── Prazo ───────────────────────────────────────────────────────────────────

  it('a dona da OAB cria o prazo da intimação com as datas do motor', async () => {
    // Arrange: o calendário vem do banco, lido pela dona, como o app vai fazer.
    // Filtrado pelo intervalo do prazo: sem filtro, o PostgREST corta em 1000
    // linhas sem erro. Um ano a partir da disponibilização cobre com folga 15
    // dias úteis, mesmo atravessando a suspensão do art. 220.
    const disponibilizacao = '2026-12-11';
    const { data: feriados, error: eFeriados } = await a.db.from('feriado').select('data, abrangencia, uf, confirmado')
      .gte('data', disponibilizacao).lte('data', somarDias(disponibilizacao, 365));
    expect(eFeriados).toBeNull();
    const { dataInicio, dataVencimento } = calcularPrazo(disponibilizacao, 15, 'uteis', montarNaoUteis(feriados ?? [], 'MG'));

    // Act
    const { data, error } = await a.db.from('prazo')
      .insert([{ intimacao_id: ids.intimacaoA, descricao: `${MARCADOR} manifestação`, data_inicio: dataInicio, dias: 15, data_fim: dataVencimento }])
      .select().single();

    // Assert
    expect(error).toBeNull();
    ids.prazo = data.id;
    expect(data).toMatchObject({
      data_inicio: '2026-12-15',
      data_fim: '2027-02-04',
      tipo_contagem: 'uteis',
      status: 'aberto',
    });
  });

  it('a outra usuária não vê, não altera e não apaga o prazo da dona', async () => {
    // Arrange: prazo criado pela A no teste anterior

    // Act
    const leitura = await b.db.from('prazo').select('id').eq('id', ids.prazo);
    await b.db.from('prazo').update({ status: 'perdido' }).eq('id', ids.prazo);
    await b.db.from('prazo').delete().eq('id', ids.prazo);

    // Assert
    expect(leitura.error).toBeNull();
    expect(leitura.data).toEqual([]);
    expect(await prazoReal()).toEqual([expect.objectContaining({ status: 'aberto' })]);
  });

  it('a outra usuária não cria prazo numa intimação da dona', async () => {
    // Arrange: intimação da OAB da A

    // Act
    const { error } = await b.db.from('prazo')
      .insert([{ intimacao_id: ids.intimacaoA, data_inicio: '2026-12-15', dias: 5, data_fim: '2026-12-21' }]);

    // Assert
    expect(error).toMatchObject(recusaDoRls('prazo'));
    const { data } = await adminParaConferencia.from('prazo').select('id').eq('intimacao_id', ids.intimacaoA);
    expect(data).toHaveLength(1);
  });

  it('a dona marca o prazo como cumprido', async () => {
    // Arrange: prazo aberto da A

    // Act
    const { data, error } = await a.db.from('prazo').update({ status: 'cumprido' }).eq('id', ids.prazo).select('status');

    // Assert
    expect(error).toBeNull();
    expect(data).toEqual([{ status: 'cumprido' }]);
    expect(await prazoReal()).toEqual([expect.objectContaining({ status: 'cumprido', intimacao_id: ids.intimacaoA })]);
  });

  it('a dona não move o prazo para a intimação de outra usuária', async () => {
    // Arrange: intimação da B, que a A não vê

    // Act
    const { error } = await a.db.from('prazo').update({ intimacao_id: ids.intimacaoB }).eq('id', ids.prazo);

    // Assert: o WITH CHECK barra a linha nova; o prazo continua na intimação da A
    expect(error).toMatchObject(recusaDoRls('prazo'));
    expect(await prazoReal()).toEqual([expect.objectContaining({ intimacao_id: ids.intimacaoA })]);
  });

  it('o banco recusa valores fora das regras da tabela', async () => {
    // Arrange
    const base = { intimacao_id: ids.intimacaoA, data_inicio: '2026-12-15', dias: 5, data_fim: '2026-12-21' };

    // Act
    const resultados = await Promise.all([
      a.db.from('prazo').insert([{ ...base, status: 'suspenso' }]),
      a.db.from('prazo').insert([{ ...base, tipo_contagem: 'semanas' }]),
      a.db.from('prazo').insert([{ ...base, dias: 0 }]),
      a.db.from('prazo').insert([{ ...base, data_fim: '2026-12-14' }]),
      a.db.from('prazo').insert([{ intimacao_id: ids.intimacaoA, data_inicio: '2026-12-15', dias: 5 }]),
      a.db.from('prazo').insert([{ intimacao_id: ids.intimacaoA, dias: 5, data_fim: '2026-12-21' }]),
      a.db.from('prazo').insert([{ intimacao_id: ids.intimacaoA, data_inicio: '2026-12-15', data_fim: '2026-12-21' }]),
    ]);

    // Assert: 23514 é violação de CHECK; 23502, de NOT NULL (data_fim, data_inicio, dias)
    expect(resultados.map((r) => r.error?.code))
      .toEqual(['23514', '23514', '23514', '23514', '23502', '23502', '23502']);
  });

  it('excluir a intimação exclui os prazos dela', async () => {
    // Arrange: intimação da A com o prazo criado acima

    // Act
    await adminParaLimpeza.from('intimacao').delete().eq('id', ids.intimacaoA);

    // Assert
    expect(await prazoReal()).toEqual([]);
  });
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sincronizarIntimacoes } from '../../src/jobs/sincronizarIntimacoes';
import { somarDias } from '../../src/utils/financeiro';
import { calcularPrazo, feriadosNacionais, montarNaoUteis } from '../../src/utils/prazo';
import { respostaDjenOab483MG, respostaJson } from '../fixtures/djen';
import { adminParaConferencia, adminParaConstraint, adminParaLimpeza, clienteComo, type Sessao } from './helpers';
import { DESCRICAO_FERIADO_DE_TESTE, MARCADOR, USUARIA_A, USUARIA_B, senhaDeTeste } from './usuarias';

// Migrations 007 e 008 no banco real do lawfy-test: feriado e
// calendario_cobertura (dado de referência) e prazo (da dona da OAB da
// intimação).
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

describe('feriados e prazos (migrations 007 e 008)', () => {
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
    await adminParaLimpeza.from('calendario_cobertura').delete().eq('fonte', DESCRICAO_FERIADO_DE_TESTE);
  });

  // ── Feriado ─────────────────────────────────────────────────────────────────

  it('o calendário lido pela usuária: os nacionais por lei e o forense oficial de 2026 do TJMG e do TRF6', async () => {
    // Arrange: os nacionais por lei federal
    const nacionais = [2026, 2027, 2028].flatMap((ano) => feriadosNacionais(ano)).map((f) => f.data).sort();

    // Act
    const { data, error } = await a.db.from('feriado').select('data, abrangencia, tribunal, confirmado')
      .gte('data', '2026-01-01').lte('data', '2028-12-31');
    const linhas = data ?? [];
    const forenseDe = (tribunal: string) => linhas.filter((f) => f.abrangencia === 'forense' && f.tribunal === tribunal);

    // Assert: fora do calendário, só o nacional; o forense é de 2026 e confirmado
    expect(error).toBeNull();
    expect([...montarNaoUteis(linhas, null)].sort()).toEqual(nacionais);
    expect(forenseDe('TJMG')).toHaveLength(22);
    expect(forenseDe('TRF6')).toHaveLength(26);
    expect(linhas.filter((f) => f.abrangencia === 'forense').every((f) => f.confirmado && f.data.startsWith('2026-'))).toBe(true);
    // Corpus Christi fecha o TRF6 e não o TJMG; Cinzas fecha os dois
    expect(montarNaoUteis(linhas, 'TRF6').has('2026-06-04')).toBe(true);
    expect(montarNaoUteis(linhas, 'TJMG').has('2026-06-04')).toBe(false);
    expect(montarNaoUteis(linhas, 'TJMG').has('2026-02-18') && montarNaoUteis(linhas, 'TRF6').has('2026-02-18')).toBe(true);
  });

  it('não sobra forense a confirmar sem tribunal, o palpite por UF da 007', async () => {
    // Act
    const { data, error } = await a.db.from('feriado').select('data, tribunal, confirmado')
      .eq('abrangencia', 'forense').or('tribunal.is.null,confirmado.eq.false');

    // Assert
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it('a cobertura do calendário tem 2026 do TJMG e do TRF6, e a usuária não a altera', async () => {
    // Act
    const leitura = await a.db.from('calendario_cobertura').select('tribunal, ano').order('tribunal');
    const insercao = await a.db.from('calendario_cobertura').insert([{ tribunal: 'TRT3', ano: 2026, fonte: DESCRICAO_FERIADO_DE_TESTE }]);
    const alteracao = await a.db.from('calendario_cobertura').update({ ano: 2027 }).eq('tribunal', 'TJMG').select();
    const exclusao = await a.db.from('calendario_cobertura').delete().eq('tribunal', 'TRF6').select();

    // Assert: sem política de escrita; o admin relê que nada mudou
    expect(leitura.error).toBeNull();
    expect(leitura.data).toEqual([{ tribunal: 'TJMG', ano: 2026 }, { tribunal: 'TRF6', ano: 2026 }]);
    expect(insercao.error).toMatchObject(recusaDoRls('calendario_cobertura'));
    expect(alteracao).toMatchObject({ error: null, data: [] });
    expect(exclusao).toMatchObject({ error: null, data: [] });
    const { data: real } = await adminParaConferencia.from('calendario_cobertura').select('tribunal, ano').order('tribunal');
    expect(real).toEqual([{ tribunal: 'TJMG', ano: 2026 }, { tribunal: 'TRF6', ano: 2026 }]);
  });

  it('a usuária não grava, não altera e não apaga feriado', async () => {
    // Arrange: data fora da semente, para a recusa só poder vir do RLS
    const natal = '2026-12-25';

    // Act
    const insercao = await a.db.from('feriado')
      .insert([{ data: '2030-07-15', abrangencia: 'forense', uf: 'MG', tribunal: 'TJMG', descricao: DESCRICAO_FERIADO_DE_TESTE }]);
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
      .insert([{ data: '2030-07-16', abrangencia: 'forense', uf: 'mg', tribunal: 'TJMG', descricao: DESCRICAO_FERIADO_DE_TESTE }]);

    // Assert: 23514 é violação de CHECK
    expect(error?.code).toBe('23514');
  });

  it('o banco recusa forense sem tribunal e nacional com tribunal', async () => {
    // Arrange: constraint, não RLS; pelo admin, que é quem grava feriado

    // Act
    const resultados = await Promise.all([
      adminParaConstraint.from('feriado')
        .insert([{ data: '2030-07-17', abrangencia: 'forense', uf: 'MG', descricao: DESCRICAO_FERIADO_DE_TESTE, confirmado: true }]),
      adminParaConstraint.from('feriado')
        .insert([{ data: '2030-07-17', abrangencia: 'nacional', tribunal: 'TJMG', descricao: DESCRICAO_FERIADO_DE_TESTE, confirmado: true }]),
    ]);

    // Assert: 23514 é violação de CHECK; nada gravado
    expect(resultados.map((r) => r.error?.code)).toEqual(['23514', '23514']);
    const { data } = await adminParaConferencia.from('feriado').select('id').eq('data', '2030-07-17');
    expect(data).toEqual([]);
  });

  it('o mesmo dia fecha o TJMG e o TRF6 em linhas separadas, sem duplicar o mesmo tribunal', async () => {
    // Act
    const { data: cinzas } = await adminParaConferencia.from('feriado').select('tribunal')
      .eq('data', '2026-02-18').eq('abrangencia', 'forense').order('tribunal');
    const { error } = await adminParaConstraint.from('feriado').insert([{
      data: '2026-02-18', abrangencia: 'forense', uf: 'MG', tribunal: 'TJMG', descricao: DESCRICAO_FERIADO_DE_TESTE, confirmado: true,
    }]);

    // Assert: 23505 é violação de unicidade
    expect(cinzas).toEqual([{ tribunal: 'TJMG' }, { tribunal: 'TRF6' }]);
    expect(error?.code).toBe('23505');
  });

  // ── Prazo ───────────────────────────────────────────────────────────────────

  it('a dona da OAB cria o prazo da intimação com as datas do motor', async () => {
    // Arrange: o calendário vem do banco, lido pela dona, como o app vai fazer.
    // Filtrado pelo intervalo do prazo: sem filtro, o PostgREST corta em 1000
    // linhas sem erro. Um ano a partir da disponibilização cobre com folga 15
    // dias úteis, mesmo atravessando a suspensão do art. 220.
    const disponibilizacao = '2026-12-11';
    const { data: feriados, error: eFeriados } = await a.db.from('feriado').select('data, abrangencia, tribunal, confirmado')
      .gte('data', disponibilizacao).lte('data', somarDias(disponibilizacao, 365));
    expect(eFeriados).toBeNull();
    const { dataInicio, dataVencimento } = calcularPrazo(disponibilizacao, 15, 'uteis', montarNaoUteis(feriados ?? [], 'TJMG'));

    // Act
    const { data, error } = await a.db.from('prazo')
      .insert([{ intimacao_id: ids.intimacaoA, descricao: `${MARCADOR} manifestação`, data_inicio: dataInicio, dias: 15, data_fim: dataVencimento }])
      .select().single();

    // Assert: sem tribunal e calendario_confirmado no insert, os padrões da 008
    expect(error).toBeNull();
    ids.prazo = data.id;
    expect(data).toMatchObject({
      data_inicio: '2026-12-15',
      data_fim: '2027-02-04',
      tipo_contagem: 'uteis',
      status: 'aberto',
      tribunal: null,
      calendario_confirmado: false,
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

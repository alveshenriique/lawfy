import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError } from '../errors/appError';
import {
  anosSemCoberturaForense, anosSemFeriadoNacional, calcularPrazo, janelaDoCalendario, montarNaoUteis, normalizarTribunal,
  type TipoContagem,
} from '../utils/prazo';

// Cálculo do prazo de uma intimação, comum a abrir (POST /intimacoes/:id/prazo)
// e a editar dias ou contagem (PATCH /prazos/:id). Lê o calendário pelo
// cliente com o JWT da usuária, chama o domínio puro e aplica os guards; não
// grava nada.

export type IntimacaoDoCalculo = {
  id: string;
  data_disponibilizacao: string | null;
  sigla_tribunal: string | null;
};

/** As colunas de prazo que o cálculo define. */
export type PrazoCalculado = {
  data_inicio: string;
  data_fim: string;
  tribunal: string | null;
  calendario_confirmado: boolean;
};

export async function calcularPrazoDaIntimacao(
  supabase: SupabaseClient,
  intimacao: IntimacaoDoCalculo,
  dias: number,
  tipoContagem: TipoContagem,
): Promise<PrazoCalculado> {
  if (!intimacao.data_disponibilizacao) {
    throw new AppError('A intimação não tem data de disponibilização; o prazo não pode ser calculado', 400);
  }
  const disponibilizacao = intimacao.data_disponibilizacao;

  // O calendário forense é o do tribunal da intimação: 'TJMG', 'TRF6' ou
  // null, que conta só com o nacional e deixa o prazo preliminar.
  const tribunal = normalizarTribunal(intimacao.sigla_tribunal);
  if (!tribunal) {
    // A sigla crua, para saber o que o DJEN manda de fato.
    console.warn(
      `[prazos] siglaTribunal sem calendário forense: ${JSON.stringify(intimacao.sigla_tribunal)}; `
      + `prazo preliminar, só com o nacional (intimação ${intimacao.id})`,
    );
  }

  // Feriados confirmados na janela que o cálculo pode consultar, só os
  // nacionais e os do tribunal: os outros não entram e não fazem a leitura
  // crescer rumo ao corte de linhas. tribunal vem da lista fechada de
  // normalizarTribunal. O filtro só limita o número de linhas lidas;
  // montarNaoUteis descarta os outros tribunais de novo.
  const janela = janelaDoCalendario(disponibilizacao, dias);
  const leitura = supabase
    .from('feriado')
    .select('data, abrangencia, tribunal, confirmado', { count: 'exact' })
    .eq('confirmado', true)
    .gte('data', janela.inicio)
    .lte('data', janela.fim);
  const { data: feriados, error: erroFeriados, count } = tribunal
    ? await leitura.or(`abrangencia.eq.nacional,tribunal.eq.${tribunal}`)
    : await leitura.eq('abrangencia', 'nacional');

  if (erroFeriados) throw new AppError(erroFeriados.message, 500);
  // Calendário cortado pelo limite de linhas daria um prazo errado sem aviso.
  if (count !== feriados.length) {
    throw new AppError('O calendário de feriados veio incompleto; o prazo não foi calculado', 500);
  }
  // O cálculo, no domínio puro. Só é exato com o vencimento dentro da janela lida.
  const calculado = calcularPrazo(disponibilizacao, dias, tipoContagem, montarNaoUteis(feriados, tribunal));
  if (calculado.dataVencimento > janela.fim) {
    throw new AppError('O vencimento passou da janela do calendário; o prazo não foi calculado', 500);
  }
  // Ano sem nenhum nacional confirmado é ano não cadastrado, não ano sem
  // feriado. Confere da disponibilização ao vencimento calculado, que é
  // exato. A semente vai até 2031; cada ano seguinte precisa estar
  // cadastrado antes de o primeiro prazo alcançá-lo (ver anosSemFeriadoNacional).
  const intervalo = { inicio: disponibilizacao, fim: calculado.dataVencimento };
  const anosFaltando = anosSemFeriadoNacional(intervalo, feriados);
  if (anosFaltando.length) {
    throw new AppError(`Calendário de ${anosFaltando[0]} não cadastrado; o prazo não foi calculado`, 503);
  }

  // Confirmado só com o calendário oficial do tribunal em cada ano da
  // disponibilização ao vencimento. Forense descoberto não recusa: o prazo
  // já foi calculado com o nacional, que no máximo adianta o vencimento, e
  // fica preliminar.
  let calendarioConfirmado = false;
  if (tribunal) {
    const { data: cobertura, error: erroCobertura } = await supabase
      .from('calendario_cobertura')
      .select('tribunal, ano')
      .eq('tribunal', tribunal)
      .gte('ano', Number(intervalo.inicio.slice(0, 4)))
      .lte('ano', Number(intervalo.fim.slice(0, 4)));
    if (erroCobertura) throw new AppError(erroCobertura.message, 500);
    calendarioConfirmado = anosSemCoberturaForense(intervalo, tribunal, cobertura).length === 0;
  }

  return {
    data_inicio: calculado.dataInicio,
    data_fim: calculado.dataVencimento,
    tribunal,
    calendario_confirmado: calendarioConfirmado,
  };
}

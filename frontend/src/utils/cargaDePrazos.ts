import type { PrazoDaAgenda } from '../types/intimacao';
import { diasNoMes, doisDigitos, fronteiraDaPagina, partesDaData, somarDias } from './agenda';
import { diaDaSemana, mesDe, nomeDoMes, prazosCompletosAte } from './calendario';
import { feriadosDoDia, type Feriado } from './feriados';

// Carga de prazos do dashboard: os prazos abertos por semana de vencimento,
// semana de segunda a domingo, a partir da semana de hoje (São Paulo). Datas
// são texto 'YYYY-MM-DD', com aritmética própria, sem Date.

export const SEMANAS_DA_CARGA = 6;

export interface SemanaDeCarga {
  // Segunda-feira.
  inicio: string;
  // Domingo.
  fim: string;
  // Prazos abertos com data_fim de inicio a fim, as duas pontas incluídas.
  prazos: number;
  // Falso quando a lista veio cortada e pode haver prazo desta semana além do
  // corte: a contagem é o mínimo, "N+".
  completa: boolean;
  // A semana de hoje.
  atual: boolean;
  // Feriados nacionais (não os pontos facultativos) da semana, em ordem de data.
  feriados: Feriado[];
}

export interface CargaDePrazos {
  semanas: SemanaDeCarga[];
  // A de maior contagem entre as carregadas; no empate, a primeira. Nula quando
  // todas têm zero.
  pico: SemanaDeCarga | null;
  // O pico é mesmo a semana de maior carga: nenhuma semana depois dele está
  // incompleta. Com uma incompleta depois, uma semana maior pode estar além do
  // corte, e o pico é só o maior até onde a agenda mostra. As semanas antes do
  // pico não contam: a incompletude só começa na fronteira e segue até o fim.
  picoCerto: boolean;
  // Todas as semanas completas.
  completa: boolean;
}

// O dia anterior, virando mês e ano no texto.
function diaAnterior(data: string): string {
  const { ano, mes, dia } = partesDaData(data);
  if (dia > 1) return `${ano}-${doisDigitos(mes)}-${doisDigitos(dia - 1)}`;
  if (mes > 1) return `${ano}-${doisDigitos(mes - 1)}-${doisDigitos(diasNoMes(ano, mes - 1))}`;
  return `${ano - 1}-12-31`;
}

// A segunda-feira da semana de uma data; a própria data, se for segunda.
export function segundaDaSemana(data: string): string {
  // diaDaSemana: 0 é domingo. Domingo volta 6 dias; segunda, 0.
  let segunda = data;
  for (let n = (diaDaSemana(data) + 6) % 7; n > 0; n--) segunda = diaAnterior(segunda);
  return segunda;
}

// Lista truncada (temMais do usePrazos): como no agruparPorUrgencia, só se
// conhece o que vence antes da fronteira, o maior vencimento entregue pela API.
// A semana que contém a fronteira e as seguintes ficam incompletas.
// fronteiraDaApi é a do usePrazos; sem ela, vale a da lista.
export function cargaDePrazos(
  prazos: PrazoDaAgenda[], hoje: string, truncada = false, fronteiraDaApi?: string | null,
): CargaDePrazos {
  const abertos = prazos.filter(p => p.status === 'aberto');
  const fronteira = fronteiraDaApi !== undefined ? fronteiraDaApi : fronteiraDaPagina(prazos);
  const semanas: SemanaDeCarga[] = [];
  let inicio = segundaDaSemana(hoje);
  for (let i = 0; i < SEMANAS_DA_CARGA; i++) {
    const fim = somarDias(inicio, 6);
    const dias = Array.from({ length: 7 }, (_, n) => somarDias(inicio, n));
    semanas.push({
      inicio,
      fim,
      prazos: abertos.filter(p => p.data_fim >= inicio && p.data_fim <= fim).length,
      completa: prazosCompletosAte(fim, truncada, fronteira),
      atual: i === 0,
      feriados: dias.flatMap(feriadosDoDia).filter(f => f.tipo === 'feriado'),
    });
    inicio = somarDias(inicio, 7);
  }
  const pico = semanas.reduce<SemanaDeCarga | null>((maior, s) => (s.prazos > (maior?.prazos ?? 0) ? s : maior), null);
  const picoCerto = pico !== null && semanas.slice(semanas.indexOf(pico) + 1).every(s => s.completa);
  return { semanas, pico, picoCerto, completa: semanas.every(s => s.completa) };
}

// Contagem da semana: exata, ou "N+" quando pode haver mais.
export const contagemDaSemana = (semana: SemanaDeCarga): string => (semana.completa ? String(semana.prazos) : `${semana.prazos}+`);

// '15/03', no eixo.
export function rotuloCurtoDaSemana(semana: SemanaDeCarga): string {
  const { mes, dia } = partesDaData(semana.inicio);
  return `${doisDigitos(dia)}/${doisDigitos(mes)}`;
}

// '5 de abril'.
function diaPorExtenso(data: string): string {
  return `${partesDaData(data).dia} de ${nomeDoMes(mesDe(data))}`;
}

// Título do painel: a semana de pico, ou o que se sabe quando não há prazo.
// Pico incerto (semana incompleta depois dele) não vira afirmação: o número é o
// daquela semana, exato quando ela está completa, e a incerteza fica só sobre
// as semanas seguintes, no superlativo com ressalva.
export function tituloDaCarga(carga: CargaDePrazos): string {
  const { pico } = carga;
  if (pico) {
    // "1+" já é plural: pode ser mais de um.
    const prazos = `${contagemDaSemana(pico)} ${pico.prazos === 1 && pico.completa ? 'prazo' : 'prazos'}`;
    const semana = diaPorExtenso(pico.inicio);
    return carga.picoCerto
      ? `Semana de ${semana} concentra ${prazos}`
      : `${prazos} na semana de ${semana}, a maior até onde a agenda mostra`;
  }
  return carga.completa
    ? `Nenhum prazo aberto nas próximas ${SEMANAS_DA_CARGA} semanas`
    : 'Pode haver prazos nas próximas semanas além dos que a agenda mostra';
}

// Nome curto do feriado, para caber sob a barra. O nome inteiro vai para o
// leitor de tela.
const NOME_CURTO: Record<string, string> = {
  'Confraternização Universal': 'Ano Novo',
  'Sexta-feira Santa': 'Semana Santa',
  'Dia do Trabalho': '1º de Maio',
  'Independência do Brasil': 'Independência',
  'Nossa Senhora Aparecida': 'Aparecida',
  'Proclamação da República': 'República',
  'Dia Nacional de Zumbi e da Consciência Negra': 'Consciência Negra',
};

export const nomeCurtoDoFeriado = (feriado: Feriado): string => NOME_CURTO[feriado.nome] ?? feriado.nome;

// Frase da semana para o leitor de tela: 'Semana de 15 de março, esta semana,
// 4 prazos' ou '…, 4 prazos, pode haver mais, com Sexta-feira Santa'.
export function descricaoDaSemana(semana: SemanaDeCarga): string {
  const partes = [
    `Semana de ${diaPorExtenso(semana.inicio)}`,
    semana.atual ? 'esta semana' : null,
    `${semana.prazos} ${semana.prazos === 1 ? 'prazo' : 'prazos'}${semana.completa ? '' : ', pode haver mais'}`,
    semana.feriados.length ? `com ${semana.feriados.map(f => f.nome).join(' e ')}` : null,
  ];
  return partes.filter(Boolean).join(', ');
}

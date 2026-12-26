import type { Compromisso } from '../types/compromisso';
import type { PrazoDaAgenda } from '../types/intimacao';
import {
  agruparPorUrgencia, contagemDoGrupo, diasNoMes, doisDigitos, partesDaData, somarDias, urgenciaDoPrazo, type Urgencia,
} from './agenda';
import { numeroDoProcesso } from './intimacao';
import { dataNaFaixa } from '../lib/validations/data';

// Página da Agenda: prazos e compromissos juntos, por dia. Datas são texto
// 'YYYY-MM-DD' e meses 'YYYY-MM', com aritmética própria, sem Date; o hoje vem
// de hojeEmSaoPaulo.

// Um item da agenda, de qualquer origem. destino é a rota que abre a origem;
// nulo quando ainda não há para onde ir (o compromisso, até a edição chegar).
export type ItemDaAgenda =
  | {
    tipo: 'prazo';
    chave: string;
    data: string;
    // O prazo vence no fim do dia, sem hora.
    hora: null;
    titulo: string;
    urgencia: Urgencia;
    destino: string;
    prazo: PrazoDaAgenda;
  }
  | {
    tipo: 'compromisso';
    chave: string;
    data: string;
    hora: string | null;
    titulo: string;
    urgencia: null;
    destino: null;
    compromisso: Compromisso;
  };

// A lista cobre hoje e os próximos 30 dias, dentro do limite de 92 dias do
// GET /compromissos.
export const DIAS_DA_LISTA = 30;

const MES_ISO = /^(\d{4})-(\d{2})$/;

function partesDoMes(mes: string): { ano: number; mes: number } {
  const partes = MES_ISO.exec(mes);
  const numero = partes ? Number(partes[2]) : 0;
  if (!partes || numero < 1 || numero > 12) throw new Error(`Mês inválido: ${mes}`);
  return { ano: Number(partes[1]), mes: numero };
}

// O mês 'YYYY-MM' de uma data.
export function mesDe(data: string): string {
  const { ano, mes } = partesDaData(data);
  return `${ano}-${doisDigitos(mes)}`;
}

// O dia de um parâmetro de busca ('?dia=2026-12-30'), ou null se faltar ou não
// for uma data válida. Ano abaixo de 1000 também não: o mês dele ('999-12')
// não seria um mês válido para a grade.
export function diaDaBusca(valor: string | null): string | null {
  if (valor === null) return null;
  try {
    return partesDaData(valor).ano >= 1000 ? valor : null;
  } catch {
    return null;
  }
}

// Soma meses, para frente ou para trás, virando o ano.
export function somarMeses(mes: string, n: number): string {
  if (!Number.isInteger(n)) throw new Error(`Meses inválidos: ${n}`);
  const partes = partesDoMes(mes);
  const total = partes.ano * 12 + (partes.mes - 1) + n;
  const ano = Math.floor(total / 12);
  return `${ano}-${doisDigitos(total - ano * 12 + 1)}`;
}

// Primeiro e último dia do mês, para o GET /compromissos.
export function periodoDoMes(mes: string): { inicio: string; fim: string } {
  const { ano, mes: numero } = partesDoMes(mes);
  return { inicio: `${mes}-01`, fim: `${mes}-${doisDigitos(diasNoMes(ano, numero))}` };
}

// Hoje e os próximos DIAS_DA_LISTA dias.
export function periodoDaLista(hoje: string): { inicio: string; fim: string } {
  return { inicio: hoje, fim: somarDias(hoje, DIAS_DA_LISTA) };
}

// Dia da semana de 0 (domingo) a 6 (sábado), pelo método de Sakamoto.
export function diaDaSemana(data: string): number {
  const partes = partesDaData(data);
  const { mes, dia } = partes;
  const ano = partes.ano - (mes < 3 ? 1 : 0);
  const desvio = [0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4][mes - 1];
  return (ano + Math.floor(ano / 4) - Math.floor(ano / 100) + Math.floor(ano / 400) + desvio + dia) % 7;
}

// A grade do mês em semanas de domingo a sábado. As casas fora do mês são null.
export function semanasDoMes(mes: string): (string | null)[][] {
  const { inicio, fim } = periodoDoMes(mes);
  const casas: (string | null)[] = Array.from({ length: diaDaSemana(inicio) }, () => null);
  for (let dia = inicio; dia <= fim; dia = somarDias(dia, 1)) casas.push(dia);
  while (casas.length % 7 !== 0) casas.push(null);
  return Array.from({ length: casas.length / 7 }, (_, i) => casas.slice(i * 7, i * 7 + 7));
}

export const DIAS_DA_SEMANA_CURTOS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const DIAS_DA_SEMANA_LONGOS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

// 'dezembro'.
export function nomeDoMes(mes: string): string {
  return MESES[partesDoMes(mes).mes - 1];
}

// 'dezembro de 2026'.
export function rotuloDoMes(mes: string): string {
  const { ano, mes: numero } = partesDoMes(mes);
  return `${MESES[numero - 1]} de ${ano}`;
}

// 'quinta-feira, 24 de dezembro'.
export function rotuloDoDia(data: string): string {
  const { mes, dia } = partesDaData(data);
  return `${DIAS_DA_SEMANA_LONGOS[diaDaSemana(data)]}, ${dia} de ${MESES[mes - 1]}`;
}

// Sem descrição, o prazo leva o número do processo da intimação, quando visível.
function tituloDoPrazo(prazo: PrazoDaAgenda): string {
  const descricao = prazo.descricao?.trim();
  if (descricao) return descricao;
  const numero = prazo.intimacao ? numeroDoProcesso(prazo.intimacao) : null;
  return numero ? `Prazo do processo ${numero}` : 'Prazo';
}

function doPrazo(prazo: PrazoDaAgenda, hoje: string): ItemDaAgenda {
  return {
    tipo: 'prazo',
    chave: `prazo:${prazo.id}`,
    data: prazo.data_fim,
    hora: null,
    titulo: tituloDoPrazo(prazo),
    urgencia: urgenciaDoPrazo(prazo.data_fim, hoje),
    // Como no card do dashboard: a intimação mostra o prazo; sem ela visível, a agenda de prazos.
    destino: prazo.intimacao ? `/intimacoes?intimacao=${encodeURIComponent(prazo.intimacao_id)}` : '/prazos',
    prazo,
  };
}

function doCompromisso(compromisso: Compromisso): ItemDaAgenda {
  return {
    tipo: 'compromisso',
    chave: `compromisso:${compromisso.id}`,
    data: compromisso.data,
    hora: compromisso.horaInicio,
    titulo: compromisso.titulo,
    urgencia: null,
    destino: null,
    compromisso,
  };
}

// Posição do item no dia: os sem hora primeiro, como o "dia inteiro" das
// agendas, com o prazo, que vence no fim do dia, antes do compromisso sem
// hora; depois os com hora, pela hora. A hora do compromisso é a de início:
// o que só tem hora final ("Até 18:00") cai na faixa dos sem hora.
function faixaNoDia(item: ItemDaAgenda): number {
  if (item.hora !== null) return 2;
  return item.tipo === 'prazo' ? 0 : 1;
}

// Ordem da agenda: data; no dia, a faixa e a hora; empate pelo título e pela
// chave, para a ordem não depender da ordem das fontes.
export function ordemDosItens(a: ItemDaAgenda, b: ItemDaAgenda): number {
  return a.data.localeCompare(b.data)
    || faixaNoDia(a) - faixaNoDia(b)
    || (a.hora ?? '').localeCompare(b.hora ?? '')
    || a.titulo.localeCompare(b.titulo, 'pt-BR')
    || a.chave.localeCompare(b.chave);
}

// Junta prazos e compromissos num conjunto só, em ordem. hoje é o de São
// Paulo, para a urgência do prazo.
// Dado velho, gravado antes da validação de data (ano de 5 dígitos, antes de
// Cristo, infinity), não tem dia na agenda: fica de fora, em vez de derrubar a
// tela no rótulo do dia.
export function itensDaAgenda(prazos: PrazoDaAgenda[], compromissos: Compromisso[], hoje: string): ItemDaAgenda[] {
  return [
    ...prazos.filter(p => dataNaFaixa(p.data_fim)).map(p => doPrazo(p, hoje)),
    ...compromissos.filter(c => dataNaFaixa(c.data)).map(doCompromisso),
  ].sort(ordemDosItens);
}

// Ressalva do bloco de vencidos quando a lista de prazos veio cortada antes de hoje.
export const VENCIDOS_ALEM_DO_CORTE = 'Pode haver mais prazos vencidos em aberto além dos que a agenda mostra.';

export interface VencidosEmAberto {
  // Na ordem da agenda.
  itens: ItemDaAgenda[];
  // Falso quando a lista de prazos veio cortada e pode haver vencido além do corte.
  completo: boolean;
  // A contagem da página Prazos: exata, ou "N+" quando incompleta.
  contagem: { visivel: string; leitor: string };
}

// Bloco "Vencidos em aberto" da lista: os prazos com vencimento antes de hoje.
// A Agenda só recebe abertos (usePrazos('aberto') pede GET /prazos?status=aberto,
// que filtra no banco, e a Agenda não marca prazo), então aqui o filtro é só de
// data, como no calendário e nos dias da lista. A completude e a contagem são as
// do grupo "Vencidos" da página Prazos, com o mesmo corte (truncada e fronteira
// do usePrazos).
export function vencidosEmAberto(
  prazos: PrazoDaAgenda[], hoje: string, truncada = false, fronteira?: string | null,
): VencidosEmAberto {
  // Com a data inválida de fora, como em itensDaAgenda: a contagem bate com os itens.
  const vencidos = prazos.filter(p => dataNaFaixa(p.data_fim) && urgenciaDoPrazo(p.data_fim, hoje) === 'vencidos');
  const grupo = agruparPorUrgencia(prazos, hoje, truncada, fronteira).find(g => g.urgencia === 'vencidos')!;
  return {
    itens: itensDaAgenda(vencidos, [], hoje),
    completo: grupo.completo,
    contagem: contagemDoGrupo({ ...grupo, prazos: vencidos }),
  };
}

// Os itens de inicio a fim, inclusive.
export function itensNoPeriodo(itens: ItemDaAgenda[], periodo: { inicio: string; fim: string }): ItemDaAgenda[] {
  return itens.filter(i => i.data >= periodo.inicio && i.data <= periodo.fim);
}

// Os itens por dia, na ordem recebida: com itensDaAgenda, os dias saem em ordem
// cronológica e cada dia na ordem da agenda. Dia sem item não tem entrada.
export function itensPorDia(itens: ItemDaAgenda[]): Map<string, ItemDaAgenda[]> {
  const porDia = new Map<string, ItemDaAgenda[]>();
  for (const item of itens) {
    const doDia = porDia.get(item.data);
    if (doDia) doDia.push(item);
    else porDia.set(item.data, [item]);
  }
  return porDia;
}

// Com a lista de prazos cortada (temMais do usePrazos), só se conhece o que
// vence antes da fronteira, o maior vencimento entregue: na própria fronteira e
// depois pode haver prazo além do corte. Um período até fim tem os prazos
// completos só se termina antes dela.
export function prazosCompletosAte(fim: string, truncada: boolean, fronteira: string | null): boolean {
  return !truncada || (fronteira !== null && fim < fronteira);
}

// Ressalva de um vazio que a agenda não sabe afirmar, além do corte dos prazos.
export const PODE_HAVER_PRAZOS = 'pode haver prazos além dos que a agenda mostra';

// Resumo do dia para o leitor de tela, na casa do calendário: '1 prazo e 2
// compromissos'. Com os prazos do dia incompletos (prazosCompletosAte), não
// diz "sem itens": diz o que tem e que pode haver prazo.
export function resumoDoDia(itens: ItemDaAgenda[], prazosCompletos = true): string {
  const prazos = itens.filter(i => i.tipo === 'prazo').length;
  const compromissos = itens.length - prazos;
  const partes = [
    prazos ? `${prazos} ${prazos === 1 ? 'prazo' : 'prazos'}` : '',
    compromissos ? `${compromissos} ${compromissos === 1 ? 'compromisso' : 'compromissos'}` : '',
  ].filter(Boolean);
  if (prazosCompletos) return partes.length ? partes.join(' e ') : 'sem itens';
  return `${partes.length ? partes.join(' e ') : 'nenhum compromisso'}, e ${PODE_HAVER_PRAZOS}`;
}

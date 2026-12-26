import type { PrazoDaAgenda } from '../types/intimacao';
import { formatarDataIso } from './formatters';
import type { RespostaDeErro } from './prazo';

// Agenda de prazos: agrupa os abertos por urgência a partir do hoje de São
// Paulo. Datas são texto 'YYYY-MM-DD', com aritmética própria, sem Date.

export type Urgencia = 'vencidos' | 'hoje' | 'semana' | 'depois';

// "Esta semana" são os próximos 7 dias depois de hoje.
export const DIAS_DA_SEMANA = 7;

const DATA_ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

function bissexto(ano: number): boolean {
  return (ano % 4 === 0 && ano % 100 !== 0) || ano % 400 === 0;
}

export function diasNoMes(ano: number, mes: number): number {
  return [31, bissexto(ano) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mes - 1];
}

export const doisDigitos = (n: number) => String(n).padStart(2, '0');

// Ano, mês e dia de uma data 'YYYY-MM-DD' que existe no calendário; fora do
// formato ou dia que não existe é erro.
export function partesDaData(data: string): { ano: number; mes: number; dia: number } {
  const partes = DATA_ISO.exec(data);
  const [ano, mes, dia] = partes ? [Number(partes[1]), Number(partes[2]), Number(partes[3])] : [0, 0, 0];
  if (!partes || mes < 1 || mes > 12 || dia < 1 || dia > diasNoMes(ano, mes)) {
    throw new Error(`Data inválida: ${data}`);
  }
  return { ano, mes, dia };
}

// Soma dias corridos a uma data 'YYYY-MM-DD', virando mês e ano no texto.
export function somarDias(data: string, dias: number): string {
  if (!Number.isInteger(dias) || dias < 0) {
    throw new Error(`Dias inválidos: ${data} + ${dias}`);
  }
  let { ano, mes, dia } = partesDaData(data);
  let restante = dias;
  while (restante > 0) {
    const ateOFimDoMes = diasNoMes(ano, mes) - dia;
    if (restante <= ateOFimDoMes) {
      dia += restante;
      restante = 0;
    } else {
      restante -= ateOFimDoMes + 1;
      dia = 1;
      mes += 1;
      if (mes > 12) {
        mes = 1;
        ano += 1;
      }
    }
  }
  return `${ano}-${doisDigitos(mes)}-${doisDigitos(dia)}`;
}

// O prazo vence no fim do dia da data_fim: no próprio dia ainda é "Hoje".
export function urgenciaDoPrazo(dataFim: string, hoje: string): Urgencia {
  if (dataFim < hoje) return 'vencidos';
  if (dataFim === hoje) return 'hoje';
  if (dataFim <= somarDias(hoje, DIAS_DA_SEMANA)) return 'semana';
  return 'depois';
}

export const URGENCIAS: { urgencia: Urgencia; titulo: string; vazio: string }[] = [
  { urgencia: 'vencidos', titulo: 'Vencidos', vazio: 'Nenhum prazo vencido.' },
  { urgencia: 'hoje', titulo: 'Hoje', vazio: 'Nenhum prazo vence hoje.' },
  { urgencia: 'semana', titulo: 'Esta semana', vazio: 'Nenhum prazo nos próximos 7 dias.' },
  { urgencia: 'depois', titulo: 'Depois', vazio: 'Nenhum prazo depois desta semana.' },
];

// Grupo vazio além do que a agenda carregou: nada se sabe da faixa, então o
// texto não diz que há nem que não há prazo.
export const VAZIO_INCOMPLETO = 'Pode haver prazos nesta faixa além dos que a agenda mostra.';

export interface GrupoDeUrgencia {
  urgencia: Urgencia;
  titulo: string;
  // "Nenhum…" só quando o grupo está completo; senão, VAZIO_INCOMPLETO.
  vazio: string;
  // Falso quando a lista veio truncada e pode haver prazo deste grupo além do corte.
  completo: boolean;
  prazos: PrazoDaAgenda[];
}

// Os quatro grupos, sempre na mesma ordem e mesmo vazios, só com os prazos
// ainda abertos: o marcado na tela sai do grupo na hora. Dentro de cada um, a
// ordem da API (data_fim crescente) se mantém.
//
// Lista truncada (a API disse temMais): só se conhece a faixa até a data do
// último prazo carregado, a fronteira. Os grupos inteiros antes dela estão
// completos. O que contém a fronteira e os seguintes podem ter prazo além do
// corte, inclusive na própria data da fronteira, então ficam incompletos.
//
// fronteiraDaApi é a do que a API entregou (fronteiraDaPagina). Sem ela, vale a
// da lista: marcar um prazo na tela não muda a data dele, mas editar e excluir
// mudam, e a fronteira não pode andar para além do corte real.
export function agruparPorUrgencia(
  prazos: PrazoDaAgenda[], hoje: string, truncada = false, fronteiraDaApi?: string | null,
): GrupoDeUrgencia[] {
  const abertos = prazos.filter(p => p.status === 'aberto');
  const fronteira = fronteiraDaApi !== undefined ? fronteiraDaApi : fronteiraDaPagina(prazos);
  const ordem = (u: Urgencia) => URGENCIAS.findIndex(g => g.urgencia === u);
  const ordemDaFronteira = fronteira === null ? 0 : ordem(urgenciaDoPrazo(fronteira, hoje));
  return URGENCIAS.map(({ urgencia, titulo, vazio }) => {
    const completo = !truncada || ordem(urgencia) < ordemDaFronteira;
    return {
      urgencia,
      titulo,
      vazio: completo ? vazio : VAZIO_INCOMPLETO,
      completo,
      prazos: abertos.filter(p => urgenciaDoPrazo(p.data_fim, hoje) === urgencia),
    };
  });
}

// Maior vencimento de uma lista, ou null se vazia.
export function fronteiraDaPagina(prazos: { data_fim: string }[], atual: string | null = null): string | null {
  return prazos.reduce<string | null>((maior, p) => (maior === null || p.data_fim > maior ? p.data_fim : maior), atual);
}

// Ordem da API: data_fim crescente, depois id.
export function ordemDaAgenda(a: { data_fim: string; id: string }, b: { data_fim: string; id: string }): number {
  return a.data_fim.localeCompare(b.data_fim) || a.id.localeCompare(b.id);
}

// Contagem do grupo: exata quando completo; com "+" quando pode haver mais.
export function contagemDoGrupo(grupo: GrupoDeUrgencia): { visivel: string; leitor: string } {
  const n = grupo.prazos.length;
  const prazos = `${n} ${n === 1 ? 'prazo' : 'prazos'}`;
  if (grupo.completo) return { visivel: String(n), leitor: prazos };
  return { visivel: `${n}+`, leitor: `${prazos} na agenda, pode haver mais` };
}

// Acrescenta a página à lista atual sem repetir prazo.
export function juntarPagina(atuais: PrazoDaAgenda[], pagina: PrazoDaAgenda[]): PrazoDaAgenda[] {
  const vistos = new Set(atuais.map(p => p.id));
  return [...atuais, ...pagina.filter(p => !vistos.has(p.id))];
}

// Card de prazos do dashboard: os vencidos e os que vencem até o fim de "esta
// semana" da agenda (hoje e os 7 dias seguintes), pela mesma urgenciaDoPrazo e
// com o hoje de São Paulo, nunca pelo relógio do navegador.
export const ITENS_DO_PAINEL = 5;

export interface PrazosEmBreve {
  vencidos: number;
  // Hoje e os próximos 7 dias.
  ateSeteDias: number;
  // Só os de hoje, já contados em ateSeteDias.
  vencemHoje: number;
  // Falso quando a agenda veio cortada antes do fim da semana: as contagens são
  // o mínimo, como o "N+" da agenda.
  completo: boolean;
  // Vencidos, hoje e semana, nessa ordem e na da API; só os primeiros.
  itens: PrazoDaAgenda[];
  total: number;
}

export function prazosEmBreve(
  prazos: PrazoDaAgenda[], hoje: string, truncada = false, fronteiraDaApi?: string | null,
): PrazosEmBreve {
  const grupos = agruparPorUrgencia(prazos, hoje, truncada, fronteiraDaApi);
  const grupo = (u: Urgencia) => grupos.find(g => g.urgencia === u)!;
  const lista = [...grupo('vencidos').prazos, ...grupo('hoje').prazos, ...grupo('semana').prazos];
  return {
    vencidos: grupo('vencidos').prazos.length,
    ateSeteDias: grupo('hoje').prazos.length + grupo('semana').prazos.length,
    vencemHoje: grupo('hoje').prazos.length,
    // A semana completa implica os grupos antes dela completos.
    completo: grupo('semana').completo,
    itens: lista.slice(0, ITENS_DO_PAINEL),
    total: lista.length,
  };
}

// Etiqueta do vencimento no card, com as classes das parcelas do dashboard.
// Intensidade pela urgência: vencido em vermelho cheio, hoje em vermelho suave,
// a semana em âmbar e depois em neutro.
export function tagDoVencimento(dataFim: string, hoje: string): { rotulo: string; classe: string } {
  const urgencia = urgenciaDoPrazo(dataFim, hoje);
  if (urgencia === 'vencidos') return { rotulo: 'Vencido', classe: 'tag-vencimento-vencido' };
  if (urgencia === 'hoje') return { rotulo: 'Vence hoje', classe: 'tag-vencimento-urgente' };
  if (urgencia === 'semana') {
    // Contagem no texto, de 1 a 7: a semana garante que acha.
    for (let n = 1; n <= DIAS_DA_SEMANA; n++) {
      if (somarDias(hoje, n) === dataFim) {
        return { rotulo: n === 1 ? 'Vence amanhã' : `Vence em ${n}d`, classe: 'tag-vencimento-alerta' };
      }
    }
  }
  return { rotulo: `Vence em ${formatarDataIso(dataFim)}`, classe: 'tag-vencimento-ok' };
}

// Erro de PATCH /prazos/:id em mensagem legível, nunca o corpo cru. Marcar é
// idempotente: repetir com o mesmo status não cria nada, então tentar de novo
// é seguro mesmo quando a resposta se perdeu.
export function erroAoMarcarPrazo(resposta: RespostaDeErro): string {
  if (!resposta || resposta.status === 0 || resposta.status >= 500) {
    return 'Não foi possível confirmar a mudança agora. Tente de novo.';
  }
  if (resposta.status === 401) return 'Sua sessão expirou. Entre de novo para atualizar o prazo.';
  if (resposta.status === 404) return 'Este prazo não foi encontrado. Ele pode ter sido removido; recarregue a página.';
  if (resposta.status === 400) return 'O servidor recusou a mudança. Recarregue a página e tente de novo.';
  return 'Não foi possível atualizar o prazo. Tente de novo.';
}

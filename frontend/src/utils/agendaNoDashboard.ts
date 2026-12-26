import {
  itensPorDia, ordemDosItens, prazosCompletosAte, resumoDoDia, rotuloDoDia, semanasDoMes, type ItemDaAgenda,
} from './calendario';
import { feriadosDoDia, ROTULO_DO_TIPO_DE_FERIADO, type Feriado } from './feriados';

// Painel "Agenda" do dashboard: o mês de hoje em miniatura e os itens de hoje.
// Os itens são os da página Agenda (itensDaAgenda, já na ordemDosItens); as
// datas são texto 'YYYY-MM-DD' e o hoje é o de São Paulo.

export interface CasaDoMes {
  dia: string;
  numero: number;
  hoje: boolean;
  prazos: number;
  compromissos: number;
  // Algum prazo do dia vencido ou de hoje: a marca do prazo vai em vermelho.
  prazoUrgente: boolean;
  feriados: Feriado[];
  // Para o leitor de tela: 'quarta-feira, 30 de dezembro, hoje, feriado: Natal, 1 prazo'.
  rotulo: string;
}

// A grade do mês, de domingo a sábado, com o que cada dia tem. As casas fora
// do mês são null. Os itens podem ser de qualquer período: só os do mês marcam.
// Com a lista de prazos cortada, o dia além da fronteira diz que pode haver
// prazos, como a casa da página Agenda.
export function casasDoMes(
  mes: string, itens: ItemDaAgenda[], hoje: string, truncada: boolean, fronteira: string | null,
): (CasaDoMes | null)[][] {
  const porDia = itensPorDia(itens);
  return semanasDoMes(mes).map(semana => semana.map(dia => {
    if (!dia) return null;
    const doDia = porDia.get(dia) ?? [];
    const prazos = doDia.filter(i => i.tipo === 'prazo');
    const feriados = feriadosDoDia(dia);
    const rotulo = [
      rotuloDoDia(dia),
      dia === hoje ? 'hoje' : null,
      ...feriados.map(f => `${ROTULO_DO_TIPO_DE_FERIADO[f.tipo].toLowerCase()}: ${f.nome}`),
      resumoDoDia(doDia, prazosCompletosAte(dia, truncada, fronteira)),
    ].filter(Boolean).join(', ');
    return {
      dia,
      numero: Number(dia.slice(8)),
      hoje: dia === hoje,
      prazos: prazos.length,
      compromissos: doDia.length - prazos.length,
      prazoUrgente: prazos.some(p => p.urgencia === 'vencidos' || p.urgencia === 'hoje'),
      feriados,
      rotulo,
    };
  }));
}

export const ITENS_DE_HOJE = 6;

export interface ItensDeHoje {
  // Na ordem da agenda, até o limite.
  itens: ItemDaAgenda[];
  // Os de hoje que ficaram de fora do limite.
  restantes: number;
}

// Os itens com data de hoje (prazos que vencem hoje e compromissos de hoje),
// na ordem da agenda, até o limite.
export function itensDeHoje(itens: ItemDaAgenda[], hoje: string, limite = ITENS_DE_HOJE): ItensDeHoje {
  const deHoje = itens.filter(i => i.data === hoje).sort(ordemDosItens);
  const visiveis = deHoje.slice(0, limite);
  return { itens: visiveis, restantes: deHoje.length - visiveis.length };
}

// A rota da página Agenda aberta num dia.
export const agendaNoDia = (dia: string) => `/agenda?dia=${dia}`;

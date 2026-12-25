import type { Financeiro } from '../types/financeiro';
import { partesDaData, somarDias } from './agenda';
import { mesDe, rotuloDoDia } from './calendario';
import { hojeEmSaoPaulo, horaEmSaoPaulo } from './formatters';

// Contas do dashboard, sem banco e sem framework. Datas são texto 'YYYY-MM-DD'
// com o hoje de São Paulo; dinheiro em centavos inteiros, convertido na leitura.

// Saudação pela hora de São Paulo: bom dia das 5h às 11h59, boa tarde das 12h às
// 17h59 e boa noite no resto. `agora` é injetável para testes.
export function saudacao(agora: Date = new Date()): string {
  const hora = Number(horaEmSaoPaulo(agora).slice(0, 2));
  if (hora >= 5 && hora < 12) return 'Bom dia';
  if (hora >= 12 && hora < 18) return 'Boa tarde';
  return 'Boa noite';
}

// 'Terça-feira, 16 de março de 2027'.
export function dataPorExtenso(data: string): string {
  const rotulo = rotuloDoDia(data);
  return `${rotulo.charAt(0).toUpperCase()}${rotulo.slice(1)} de ${partesDaData(data).ano}`;
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

// '2 prazos, 1 audiência e 1 parcela hoje'. Só entra o que tem; sem nada, diz isso.
export function resumoDeHoje({ prazos, audiencias, parcelas }: { prazos: number; audiencias: number; parcelas: number }): string {
  const partes = [
    prazos > 0 ? plural(prazos, 'prazo', 'prazos') : null,
    audiencias > 0 ? plural(audiencias, 'audiência', 'audiências') : null,
    parcelas > 0 ? plural(parcelas, 'parcela', 'parcelas') : null,
  ].filter((p): p is string => p !== null);
  if (partes.length === 0) return 'Nenhum prazo, audiência ou parcela hoje';
  const ultima = partes.pop()!;
  return `${partes.length ? `${partes.join(', ')} e ` : ''}${ultima} hoje`;
}

// Reais da API para centavos inteiros, na borda. A coluna numeric pode vir como texto.
export const emCentavos = (reais: number | string): number => Math.round(Number(reais) * 100);

const reais = (centavos: number, casas: number) => new Intl.NumberFormat('pt-BR', {
  style: 'currency', currency: 'BRL', minimumFractionDigits: casas, maximumFractionDigits: casas,
}).format(centavos / 100);

// 'R$ 3.150,00'.
export const formatarCentavos = (centavos: number): string => reais(centavos, 2);

// O número grande do card: sem os centavos quando são zero ('R$ 38.550'), com
// eles quando não ('R$ 38.550,50'). Nunca arredonda.
export const formatarCentavosNoCard = (centavos: number): string => reais(centavos, centavos % 100 === 0 ? 0 : 2);

export const DIAS_DAS_PARCELAS = 30;

// Receitas em aberto, todas em centavos.
export interface ResumoDosRecebiveis {
  // Tudo o que falta receber, em atraso ou não.
  aReceber: number;
  // Vencidas antes de hoje e não pagas.
  emAtraso: number;
  // Quantas vencem de hoje até hoje + 30 dias, as duas pontas incluídas.
  parcelasVencendo: number;
  // Quantas vencem hoje.
  parcelasDeHoje: number;
}

// Só receitas e só parcelas não pagas: despesa não é recebível.
export function resumoDosRecebiveis(financeiros: Financeiro[], hoje: string): ResumoDosRecebiveis {
  const limite = somarDias(hoje, DIAS_DAS_PARCELAS);
  const resumo: ResumoDosRecebiveis = { aReceber: 0, emAtraso: 0, parcelasVencendo: 0, parcelasDeHoje: 0 };
  for (const financeiro of financeiros) {
    if (financeiro.tipo !== 'receita') continue;
    for (const parcela of financeiro.parcelas ?? []) {
      if (parcela.pago) continue;
      const centavos = emCentavos(parcela.valor_parcela);
      resumo.aReceber += centavos;
      if (parcela.data_vencimento < hoje) resumo.emAtraso += centavos;
      else if (parcela.data_vencimento <= limite) {
        resumo.parcelasVencendo += 1;
        if (parcela.data_vencimento === hoje) resumo.parcelasDeHoje += 1;
      }
    }
  }
  return resumo;
}

// Clientes cadastrados no mês de hoje, pelo dia de São Paulo do cadastro.
// Instante inválido não conta.
export function clientesNovosNoMes(clientes: { criado_em: string }[], hoje: string): number {
  const mes = mesDe(hoje);
  return clientes.filter(cliente => {
    const instante = new Date(cliente.criado_em);
    return !Number.isNaN(instante.getTime()) && mesDe(hojeEmSaoPaulo(instante)) === mes;
  }).length;
}

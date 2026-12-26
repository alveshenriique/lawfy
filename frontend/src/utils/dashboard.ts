import type { Financeiro, Parcela } from '../types/financeiro';
import { DIAS_DA_SEMANA, partesDaData, somarDias } from './agenda';
import { mesDe, rotuloDoDia } from './calendario';
import { formatarDataIso, hojeEmSaoPaulo, horaEmSaoPaulo } from './formatters';
import { dataNaFaixa } from '../lib/validations/data';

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

export const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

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

// Uma parcela a receber, com o lançamento dela.
interface ParcelaDoLancamento {
  parcela: Parcela;
  financeiro: Financeiro;
  centavos: number;
}

// O que é recebível, num lugar só, para o card e o painel contarem o mesmo:
// só receitas e só parcelas não pagas. Despesa não é recebível.
function parcelasAReceber(financeiros: Financeiro[]): ParcelaDoLancamento[] {
  return financeiros
    .filter(financeiro => financeiro.tipo === 'receita')
    .flatMap(financeiro => (financeiro.parcelas ?? [])
      .filter(parcela => !parcela.pago)
      .map(parcela => ({ parcela, financeiro, centavos: emCentavos(parcela.valor_parcela) })));
}

export function resumoDosRecebiveis(financeiros: Financeiro[], hoje: string): ResumoDosRecebiveis {
  const limite = somarDias(hoje, DIAS_DAS_PARCELAS);
  const resumo: ResumoDosRecebiveis = { aReceber: 0, emAtraso: 0, parcelasVencendo: 0, parcelasDeHoje: 0 };
  for (const { parcela, centavos } of parcelasAReceber(financeiros)) {
    resumo.aReceber += centavos;
    if (parcela.data_vencimento < hoje) resumo.emAtraso += centavos;
    else if (parcela.data_vencimento <= limite) {
      resumo.parcelasVencendo += 1;
      if (parcela.data_vencimento === hoje) resumo.parcelasDeHoje += 1;
    }
  }
  return resumo;
}

// ── Painel de recebíveis ─────────────────────────────────────────────────────

export type FaixaDeVencimento = 'atraso' | 'ate30' | 'ate90' | 'depois';

// As quatro faixas, em ordem. Cobrem toda data, sem sobreposição: a soma delas
// é o total a receber do card.
export const FAIXAS_DE_VENCIMENTO: { faixa: FaixaDeVencimento; rotulo: string }[] = [
  { faixa: 'atraso', rotulo: 'Em atraso' },
  { faixa: 'ate30', rotulo: 'Até 30 dias' },
  { faixa: 'ate90', rotulo: '31 a 90 dias' },
  { faixa: 'depois', rotulo: 'Depois de 90 dias' },
];

// Em atraso: antes de hoje. Até 30 dias: de hoje a hoje + 30. 31 a 90 dias:
// depois de hoje + 30 até hoje + 90. Depois de 90 dias: depois de hoje + 90.
export function faixaDoVencimento(vencimento: string, hoje: string): FaixaDeVencimento {
  if (vencimento < hoje) return 'atraso';
  if (vencimento <= somarDias(hoje, 30)) return 'ate30';
  if (vencimento <= somarDias(hoje, 90)) return 'ate90';
  return 'depois';
}

export interface FaixaDosRecebiveis {
  faixa: FaixaDeVencimento;
  rotulo: string;
  centavos: number;
  parcelas: number;
}

// O total a receber decomposto por vencimento, nas quatro faixas, sempre todas
// e na ordem, mesmo vazias.
export function recebiveisPorFaixa(financeiros: Financeiro[], hoje: string): FaixaDosRecebiveis[] {
  const faixas = FAIXAS_DE_VENCIMENTO.map(({ faixa, rotulo }) => ({ faixa, rotulo, centavos: 0, parcelas: 0 }));
  for (const { parcela, centavos } of parcelasAReceber(financeiros)) {
    const faixa = faixas.find(f => f.faixa === faixaDoVencimento(parcela.data_vencimento, hoje))!;
    faixa.centavos += centavos;
    faixa.parcelas += 1;
  }
  return faixas;
}

// Dias corridos de uma data 'YYYY-MM-DD' contados de um dia fixo, sem Date
// (dias desde a era civil, de Howard Hinnant). Só a diferença importa.
function diaCorrido(data: string): number {
  const { ano, mes, dia } = partesDaData(data);
  const a = mes <= 2 ? ano - 1 : ano;
  const era = Math.floor(a / 400);
  const anoDaEra = a - era * 400;
  const diaDoAno = Math.floor((153 * (mes + (mes > 2 ? -3 : 9)) + 2) / 5) + dia - 1;
  const diaDaEra = anoDaEra * 365 + Math.floor(anoDaEra / 4) - Math.floor(anoDaEra / 100) + diaDoAno;
  return era * 146097 + diaDaEra;
}

// Dias de hoje até a data: 0 hoje, negativo no passado.
export const diasAte = (hoje: string, data: string): number => diaCorrido(data) - diaCorrido(hoje);

// Etiqueta da parcela, na linguagem da agenda: em atraso em vermelho cheio, hoje
// em vermelho suave, a semana em âmbar e depois em neutro.
// Vencimento inválido (dado velho, de antes da validação) não tem conta de dias:
// a parcela segue na lista e no total, com a etiqueta neutra, sem derrubar o painel.
export function tagDaParcela(vencimento: string, hoje: string): { rotulo: string; classe: string } {
  if (!dataNaFaixa(vencimento)) return { rotulo: 'Data inválida', classe: 'tag-vencimento-ok' };
  const dias = diasAte(hoje, vencimento);
  if (dias < 0) return { rotulo: 'Em atraso', classe: 'tag-vencimento-vencido' };
  if (dias === 0) return { rotulo: 'Vence hoje', classe: 'tag-vencimento-urgente' };
  const rotulo = dias === 1 ? 'Vence amanhã' : `Vence em ${dias}d`;
  return { rotulo, classe: dias <= DIAS_DA_SEMANA ? 'tag-vencimento-alerta' : 'tag-vencimento-ok' };
}

export const PARCELAS_DO_PAINEL = 6;

export interface ParcelaAReceber {
  id: number;
  // O lançamento da parcela, para abrir no Financeiro.
  lancamento: number;
  // Cliente do processo; sem ele, o número do processo ou as partes.
  titulo: string;
  centavos: number;
  vencimento: string;
  // 'parcela 3 de 8': a ordem de vencimento do lançamento, com as pagas. Num
  // empate de data fica a ordem da API, como na tela de Financeiro (sort estável).
  posicao: string;
}

function tituloDoLancamento(financeiro: Financeiro): string {
  const processo = financeiro.processos;
  // As partes podem vir em várias linhas: só a primeira, como na tela de Processos.
  return processo?.clientes?.nome?.trim()
    || processo?.numero_processo?.trim()
    || processo?.nome_partes?.split('\n')[0].trim()
    || 'Lançamento sem processo';
}

// Próximas parcelas a receber: todas as não pagas, por vencimento (as em atraso
// vêm primeiro por serem as mais antigas), as primeiras PARCELAS_DO_PAINEL e
// quantas ficaram de fora.
// Datas 'AAAA-MM-DD' ordenam como texto.
const compararTexto = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function proximasParcelas(
  financeiros: Financeiro[], limite = PARCELAS_DO_PAINEL,
): { itens: ParcelaAReceber[]; restantes: number } {
  const porData = (a: Parcela, b: Parcela) => compararTexto(a.data_vencimento, b.data_vencimento);
  const todas = parcelasAReceber(financeiros).sort((a, b) => porData(a.parcela, b.parcela) || a.parcela.id - b.parcela.id);
  // A posição só para as que aparecem: ordenar o lançamento é o caro.
  const itens = todas.slice(0, limite).map(({ parcela, financeiro, centavos }) => {
    const doLancamento = [...(financeiro.parcelas ?? [])].sort(porData);
    return {
      id: parcela.id,
      lancamento: financeiro.id,
      titulo: tituloDoLancamento(financeiro),
      centavos,
      vencimento: parcela.data_vencimento,
      posicao: `parcela ${doLancamento.findIndex(p => p.id === parcela.id) + 1} de ${doLancamento.length}`,
    };
  });
  return { itens, restantes: todas.length - itens.length };
}

// O Financeiro com o lançamento aberto e em foco.
export const financeiroNoLancamento = (id: number) => `/financeiro?lancamento=${id}`;

// ['DD/MM/AAAA', 'R$ 1.500,00', 'parcela 3 de 8'], para a tela juntar com " · ".
export const detalheDaParcela = (p: ParcelaAReceber): string[] =>
  [formatarDataIso(p.vencimento), formatarCentavos(p.centavos), p.posicao];

// Clientes cadastrados no mês de hoje, pelo dia de São Paulo do cadastro.
// Instante inválido não conta.
export function clientesNovosNoMes(clientes: { criado_em: string }[], hoje: string): number {
  const mes = mesDe(hoje);
  return clientes.filter(cliente => {
    const instante = new Date(cliente.criado_em);
    return !Number.isNaN(instante.getTime()) && mesDe(hojeEmSaoPaulo(instante)) === mes;
  }).length;
}

import { ratearEmCentavos, ratearProporcionalEmCentavos, somarMeses } from './financeiro';

// Planejamento das parcelas do financeiro: funções puras que decidem valores e
// vencimentos, para o controller só ler o banco, chamar aqui e gravar.
// Valores sempre em centavos inteiros; datas sempre como texto 'YYYY-MM-DD'.

/**
 * Edição que deixaria o saldo do contrato negativo. O controller transforma
 * este erro em resposta 400; entrada malformada continua sendo RangeError.
 */
export class EdicaoInvalidaError extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = 'EdicaoInvalidaError';
  }
}

export type ParcelaPlanejada = {
  valorCentavos: number;
  vencimento: string;
};

const somar = (valores: number[]) => valores.reduce((acc, v) => acc + v, 0);

/**
 * Parcelas de um contrato novo: valores rateados em partes iguais (resíduo na
 * primeira) e a parcela i, de 1 a n, vencendo i meses depois de hoje.
 */
export function planejarContrato(
  totalCentavos: number,
  numeroParcelas: number,
  hojeISO: string,
): ParcelaPlanejada[] {
  return ratearEmCentavos(totalCentavos, numeroParcelas).map((valorCentavos, i) => ({
    valorCentavos,
    vencimento: somarMeses(hojeISO, i + 1),
  }));
}

/**
 * Recria as parcelas não pagas quando o número de parcelas muda.
 *
 * O saldo (total menos o já pago) é rateado entre as novas. Elas vencem mês a
 * mês a partir do vencimento da última paga; sem nenhuma paga, a partir de hoje,
 * como o sistema já faz.
 *
 * Saldo negativo lança EdicaoInvalidaError. Saldo zero gera parcelas de valor zero.
 */
export function planejarRecriacaoNaoPagas(
  totalCentavos: number,
  pagasCentavos: number[],
  numeroNovasNaoPagas: number,
  ultimaPagaVencimento: string | null,
  hojeISO: string,
): ParcelaPlanejada[] {
  const saldo = totalCentavos - somar(pagasCentavos);
  if (saldo < 0) {
    throw new EdicaoInvalidaError('O novo valor total e menor que o ja pago');
  }

  const base = ultimaPagaVencimento ?? hojeISO;
  return ratearEmCentavos(saldo, numeroNovasNaoPagas).map((valorCentavos, i) => ({
    valorCentavos,
    vencimento: somarMeses(base, i + 1),
  }));
}

/**
 * Quando todas as parcelas estão pagas e o total muda: reescala as pagas na
 * proporção dos valores atuais, somando exatamente o novo total. Mantém a ordem
 * de entrada.
 */
export function planejarReescalaPagas(pagasCentavos: number[], novoTotalCentavos: number): number[] {
  return ratearProporcionalEmCentavos(pagasCentavos, novoTotalCentavos);
}

/**
 * Reequilíbrio ao editar o valor de uma parcela não paga: o que sobra do
 * contrato, depois das pagas e da parcela editada, é rateado entre as outras
 * parcelas em aberto.
 *
 * Saldo negativo lança EdicaoInvalidaError. Sem parcelas para ajustar, devolve [].
 */
export function planejarReequilibrio(
  totalContratoCentavos: number,
  somaPagasSemEditadaCentavos: number,
  valorNovoEditadaCentavos: number,
  numeroParcelasParaAjustar: number,
): number[] {
  const saldo = totalContratoCentavos - somaPagasSemEditadaCentavos - valorNovoEditadaCentavos;
  if (saldo < 0) {
    throw new EdicaoInvalidaError('O novo valor da parcela deixa o contrato negativo');
  }
  if (numeroParcelasParaAjustar === 0) return [];
  return ratearEmCentavos(saldo, numeroParcelasParaAjustar);
}

/**
 * Cascata de vencimentos a partir de uma parcela âncora: a seguinte i, de 1 a n,
 * vence i meses depois da âncora, com o fim de mês ajustado pelo somarMeses.
 */
export function planejarCascataDatas(ancoraISO: string, numeroSeguintes: number): string[] {
  return Array.from({ length: numeroSeguintes }, (_, i) => somarMeses(ancoraISO, i + 1));
}

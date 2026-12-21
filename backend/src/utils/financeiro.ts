// Funções puras do financeiro: sem banco, sem relógio, sem fuso.
// Valores sempre em centavos inteiros; datas sempre como texto 'YYYY-MM-DD'.

/**
 * Divide um total em N parcelas de centavos inteiros.
 *
 * - A soma das parcelas é exatamente igual ao total.
 * - Nenhuma parcela é negativa.
 * - O resíduo da divisão vai inteiro para a PRIMEIRA parcela.
 *
 * Ex.: 10000 em 3 -> [3334, 3333, 3333].
 */
export function ratearEmCentavos(totalCentavos: number, parcelas: number): number[] {
  if (!Number.isSafeInteger(totalCentavos) || totalCentavos < 0) {
    throw new RangeError(`totalCentavos deve ser um inteiro >= 0, recebido: ${totalCentavos}`);
  }
  if (!Number.isSafeInteger(parcelas) || parcelas < 1) {
    throw new RangeError(`parcelas deve ser um inteiro >= 1, recebido: ${parcelas}`);
  }

  const base = Math.floor(totalCentavos / parcelas);
  const residuo = totalCentavos - base * parcelas;

  const resultado = new Array<number>(parcelas).fill(base);
  resultado[0] = base + residuo;
  return resultado;
}

const DATA_ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

function ehBissexto(ano: number): boolean {
  return (ano % 4 === 0 && ano % 100 !== 0) || ano % 400 === 0;
}

function diasNoMes(ano: number, mes: number): number {
  const dias = [31, ehBissexto(ano) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return dias[mes - 1];
}

/**
 * Soma N meses a uma data 'YYYY-MM-DD', só com aritmética de calendário.
 *
 * - Se o dia existe no mês destino, é mantido: 2025-01-15 +1 -> 2025-02-15.
 * - Se não existe, usa o último dia do mês destino: 2025-01-31 +1 -> 2025-02-28.
 */
export function somarMeses(dataISO: string, meses: number): string {
  const partes = DATA_ISO.exec(dataISO);
  if (!partes) {
    throw new RangeError(`data deve estar no formato YYYY-MM-DD, recebido: ${dataISO}`);
  }
  if (!Number.isSafeInteger(meses)) {
    throw new RangeError(`meses deve ser um inteiro, recebido: ${meses}`);
  }

  const ano = Number(partes[1]);
  const mes = Number(partes[2]);
  const dia = Number(partes[3]);
  if (mes < 1 || mes > 12 || dia < 1 || dia > diasNoMes(ano, mes)) {
    throw new RangeError(`data inexistente: ${dataISO}`);
  }

  // Meses contados desde o ano 0, base zero; Math.floor trata meses negativos.
  const indice = ano * 12 + (mes - 1) + meses;
  const novoAno = Math.floor(indice / 12);
  const novoMes = indice - novoAno * 12 + 1;
  const novoDia = Math.min(dia, diasNoMes(novoAno, novoMes));

  return [
    String(novoAno).padStart(4, '0'),
    String(novoMes).padStart(2, '0'),
    String(novoDia).padStart(2, '0'),
  ].join('-');
}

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

/**
 * Soma N dias, positivos ou negativos, a uma data 'YYYY-MM-DD', só com
 * aritmética de calendário: 2025-02-28 +1 -> 2025-03-01, 2025-01-01 -1 -> 2024-12-31.
 */
export function somarDias(dataISO: string, dias: number): string {
  const partes = DATA_ISO.exec(dataISO);
  if (!partes) {
    throw new RangeError(`data deve estar no formato YYYY-MM-DD, recebido: ${dataISO}`);
  }
  if (!Number.isSafeInteger(dias)) {
    throw new RangeError(`dias deve ser um inteiro, recebido: ${dias}`);
  }

  let ano = Number(partes[1]);
  let mes = Number(partes[2]);
  let dia = Number(partes[3]);
  if (mes < 1 || mes > 12 || dia < 1 || dia > diasNoMes(ano, mes)) {
    throw new RangeError(`data inexistente: ${dataISO}`);
  }

  // Anda um mês por vez: consome os dias que restam no mês e vira para o próximo
  // (ou para o anterior, se negativo), até o resto caber no mês corrente.
  let resto = dias;
  while (resto > 0) {
    const restamNoMes = diasNoMes(ano, mes) - dia;
    if (resto <= restamNoMes) {
      dia += resto;
      resto = 0;
    } else {
      resto -= restamNoMes + 1;
      dia = 1;
      mes += 1;
      if (mes > 12) {
        mes = 1;
        ano += 1;
      }
    }
  }
  while (resto < 0) {
    if (dia + resto >= 1) {
      dia += resto;
      resto = 0;
    } else {
      resto += dia;
      mes -= 1;
      if (mes < 1) {
        mes = 12;
        ano -= 1;
      }
      dia = diasNoMes(ano, mes);
    }
  }

  return [
    String(ano).padStart(4, '0'),
    String(mes).padStart(2, '0'),
    String(dia).padStart(2, '0'),
  ].join('-');
}

/**
 * Rateia um novo total entre as parcelas na proporção dos valores atuais delas
 * (os pesos), em centavos inteiros.
 *
 * - Cada parcela recebe floor(peso × total / soma dos pesos).
 * - A soma é exatamente igual a novoTotalCentavos: o resíduo vai inteiro para a
 *   PRIMEIRA parcela, mesma convenção de ratearEmCentavos.
 * - Pesos iguais dão o mesmo resultado que ratearEmCentavos(novoTotal, n).
 *
 * A conta usa BigInt: peso × total pode passar de Number.MAX_SAFE_INTEGER
 * (numeric(10,2) chega a ~1e10 centavos).
 *
 * Ex.: [10000, 5000, 5000] com novo total 30000 -> [15000, 7500, 7500].
 */
export function ratearProporcionalEmCentavos(pesosCentavos: number[], novoTotalCentavos: number): number[] {
  if (!Array.isArray(pesosCentavos) || pesosCentavos.length === 0) {
    throw new RangeError('pesosCentavos não pode ser vazio');
  }
  for (const peso of pesosCentavos) {
    if (!Number.isSafeInteger(peso) || peso < 0) {
      throw new RangeError(`cada peso deve ser um inteiro >= 0, recebido: ${peso}`);
    }
  }
  const somaPesos = pesosCentavos.reduce((acc, p) => acc + p, 0);
  if (somaPesos <= 0) {
    throw new RangeError('a soma dos pesos deve ser maior que zero');
  }
  if (!Number.isSafeInteger(novoTotalCentavos) || novoTotalCentavos <= 0) {
    throw new RangeError(`novoTotalCentavos deve ser um inteiro > 0, recebido: ${novoTotalCentavos}`);
  }

  const total = BigInt(novoTotalCentavos);
  const soma = BigInt(somaPesos);
  const resultado = pesosCentavos.map((peso) => Number((BigInt(peso) * total) / soma));

  const residuo = novoTotalCentavos - resultado.reduce((acc, v) => acc + v, 0);
  resultado[0] += residuo;
  return resultado;
}

const FORMATO_DATA_SAO_PAULO = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * Data de hoje em America/Sao_Paulo, como texto 'YYYY-MM-DD'.
 *
 * Usa formatToParts: as partes vêm por tipo (year, month, day), então a ordem e
 * os separadores do locale não importam. `agora` é injetável para testes.
 */
export function hojeEmSaoPaulo(agora: Date = new Date()): string {
  if (!(agora instanceof Date) || Number.isNaN(agora.getTime())) {
    throw new RangeError(`agora deve ser uma data válida, recebido: ${agora}`);
  }
  const partes = Object.fromEntries(
    FORMATO_DATA_SAO_PAULO.formatToParts(agora).map((p) => [p.type, p.value]),
  );
  return `${partes.year}-${partes.month}-${partes.day}`;
}

/**
 * Reais (número ou texto, como o numeric do banco chega) para centavos inteiros.
 * Math.round absorve o erro de ponto flutuante: 100.07 * 100 = 10007.000000000002.
 */
export function reaisParaCentavos(reais: number | string): number {
  const ehTextoVazio = typeof reais === 'string' && reais.trim() === '';
  const valor = typeof reais === 'number' || typeof reais === 'string' ? Number(reais) : Number.NaN;
  if (ehTextoVazio || !Number.isFinite(valor)) {
    throw new RangeError(`reais deve ser um valor numérico, recebido: ${reais}`);
  }
  // + 0 normaliza -0 para 0.
  return Math.round(valor * 100) + 0;
}

/** Centavos inteiros para reais com 2 casas, no formato que o numeric(10,2) grava. */
export function centavosParaReais(centavos: number): number {
  if (!Number.isSafeInteger(centavos)) {
    throw new RangeError(`centavos deve ser um inteiro, recebido: ${centavos}`);
  }
  return Number((centavos / 100).toFixed(2));
}

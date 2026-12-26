// Datas do seed como texto 'YYYY-MM-DD', com aritmética de calendário própria,
// sem o objeto Date para cálculo. O Date só lê o instante atual, para o "hoje"
// de São Paulo, como no backend.

const DATA_ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

const FORMATO_DATA_SAO_PAULO = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Data de hoje em America/Sao_Paulo, como 'YYYY-MM-DD'. */
export function hojeEmSaoPaulo(agora = new Date()) {
  if (!(agora instanceof Date) || Number.isNaN(agora.getTime())) {
    throw new RangeError(`agora deve ser uma data válida, recebido: ${agora}`);
  }
  const partes = Object.fromEntries(FORMATO_DATA_SAO_PAULO.formatToParts(agora).map((p) => [p.type, p.value]));
  return `${partes.year}-${partes.month}-${partes.day}`;
}

const bissexto = (ano) => (ano % 4 === 0 && ano % 100 !== 0) || ano % 400 === 0;
const diasNoMes = (ano, mes) => [31, bissexto(ano) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mes - 1];

// Dias desde 1970-01-01 e de volta, pelo algoritmo de Howard Hinnant
// (days_from_civil e civil_from_days), só com inteiros.
function paraDias(data) {
  const partes = DATA_ISO.exec(data);
  if (!partes) throw new RangeError(`data deve estar no formato YYYY-MM-DD, recebido: ${data}`);
  let ano = Number(partes[1]);
  const mes = Number(partes[2]);
  const dia = Number(partes[3]);
  if (mes < 1 || mes > 12 || dia < 1 || dia > diasNoMes(ano, mes)) throw new RangeError(`data inexistente: ${data}`);
  if (mes <= 2) ano -= 1;
  const era = Math.floor(ano / 400);
  const anoDaEra = ano - era * 400;
  const diaDoAno = Math.floor((153 * (mes + (mes > 2 ? -3 : 9)) + 2) / 5) + dia - 1;
  const diaDaEra = anoDaEra * 365 + Math.floor(anoDaEra / 4) - Math.floor(anoDaEra / 100) + diaDoAno;
  return era * 146097 + diaDaEra - 719468;
}

function deDias(n) {
  const z = n + 719468;
  const era = Math.floor(z / 146097);
  const diaDaEra = z - era * 146097;
  const anoDaEra = Math.floor((diaDaEra - Math.floor(diaDaEra / 1460) + Math.floor(diaDaEra / 36524)
    - Math.floor(diaDaEra / 146096)) / 365);
  const diaDoAno = diaDaEra - (365 * anoDaEra + Math.floor(anoDaEra / 4) - Math.floor(anoDaEra / 100));
  const mp = Math.floor((5 * diaDoAno + 2) / 153);
  const dia = diaDoAno - Math.floor((153 * mp + 2) / 5) + 1;
  const mes = mp < 10 ? mp + 3 : mp - 9;
  const ano = anoDaEra + era * 400 + (mes <= 2 ? 1 : 0);
  return `${String(ano).padStart(4, '0')}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

/** Soma N dias, positivos ou negativos: 2025-02-28 +1 -> 2025-03-01. */
export function somarDias(data, dias) {
  if (!Number.isSafeInteger(dias)) throw new RangeError(`dias deve ser um inteiro, recebido: ${dias}`);
  return deDias(paraDias(data) + dias);
}

/** Quantos dias de a até b (b - a), negativo se b vem antes. */
export function diasEntre(a, b) {
  return paraDias(b) - paraDias(a);
}

/**
 * O dia N do mês que fica a `meses` do mês de data (0 = o mesmo, -1 = o anterior),
 * ajustado ao último dia do mês: 2026-12-26, -10, 31 -> 2026-02-28.
 */
export function diaDoMes(data, meses, dia) {
  const partes = DATA_ISO.exec(data);
  if (!partes) throw new RangeError(`data deve estar no formato YYYY-MM-DD, recebido: ${data}`);
  if (!Number.isSafeInteger(meses)) throw new RangeError(`meses deve ser um inteiro, recebido: ${meses}`);
  if (!Number.isSafeInteger(dia) || dia < 1 || dia > 31) throw new RangeError(`dia deve ser de 1 a 31, recebido: ${dia}`);
  const total = Number(partes[1]) * 12 + Number(partes[2]) - 1 + meses;
  const ano = Math.floor(total / 12);
  const mes = total - ano * 12 + 1;
  return `${String(ano).padStart(4, '0')}-${String(mes).padStart(2, '0')}-${String(Math.min(dia, diasNoMes(ano, mes))).padStart(2, '0')}`;
}

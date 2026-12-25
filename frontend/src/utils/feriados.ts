import { diasNoMes, doisDigitos, partesDaData } from './agenda';

// Feriados nacionais do Brasil, como atributo do dia na Agenda: não são itens,
// não contam nem entram na ordem. Datas são texto 'YYYY-MM-DD', sem Date.
// Carnaval e Corpus Christi entram como ponto facultativo, que a lei federal
// não faz feriado; os fixos e a Sexta-feira Santa são feriado.

export type TipoDeFeriado = 'feriado' | 'facultativo';

export interface Feriado {
  nome: string;
  tipo: TipoDeFeriado;
}

export const ROTULO_DO_TIPO_DE_FERIADO: Record<TipoDeFeriado, string> = {
  feriado: 'Feriado',
  facultativo: 'Ponto facultativo',
};

const FIXOS: { mes: number; dia: number; nome: string }[] = [
  { mes: 1, dia: 1, nome: 'Confraternização Universal' },
  { mes: 4, dia: 21, nome: 'Tiradentes' },
  { mes: 5, dia: 1, nome: 'Dia do Trabalho' },
  { mes: 9, dia: 7, nome: 'Independência do Brasil' },
  { mes: 10, dia: 12, nome: 'Nossa Senhora Aparecida' },
  { mes: 11, dia: 2, nome: 'Finados' },
  { mes: 11, dia: 15, nome: 'Proclamação da República' },
  { mes: 11, dia: 20, nome: 'Dia Nacional de Zumbi e da Consciência Negra' },
  { mes: 12, dia: 25, nome: 'Natal' },
];

// Os móveis, em dias a partir do domingo de Páscoa.
const MOVEIS: { desdeAPascoa: number; nome: string; tipo: TipoDeFeriado }[] = [
  { desdeAPascoa: -47, nome: 'Carnaval', tipo: 'facultativo' },
  { desdeAPascoa: -2, nome: 'Sexta-feira Santa', tipo: 'feriado' },
  { desdeAPascoa: 60, nome: 'Corpus Christi', tipo: 'facultativo' },
];

// Domingo de Páscoa pelo computus gregoriano (algoritmo de Meeus/Jones/Butcher).
export function pascoa(ano: number): string {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return `${ano}-${doisDigitos(mes)}-${doisDigitos(dia)}`;
}

// Dia do ano, de 1 a 366, e o caminho de volta. Os móveis caem sempre no mesmo
// ano da Páscoa (de fevereiro a junho), então a conta não vira o ano.
function diaDoAno(data: string): number {
  const { ano, mes, dia } = partesDaData(data);
  let n = dia;
  for (let m = 1; m < mes; m++) n += diasNoMes(ano, m);
  return n;
}
function dataDoDiaDoAno(ano: number, n: number): string {
  let mes = 1;
  let resto = n;
  while (resto > diasNoMes(ano, mes)) {
    resto -= diasNoMes(ano, mes);
    mes += 1;
  }
  return `${ano}-${doisDigitos(mes)}-${doisDigitos(resto)}`;
}

// Os feriados nacionais de um ano: data → feriados do dia, os fixos antes. Um
// dia pode ter dois: a Sexta-feira Santa cai às vezes em 21/04, com Tiradentes.
export function feriadosDoAno(ano: number): Map<string, Feriado[]> {
  const feriados = new Map<string, Feriado[]>();
  const juntar = (data: string, feriado: Feriado) => feriados.set(data, [...(feriados.get(data) ?? []), feriado]);
  for (const { mes, dia, nome } of FIXOS) juntar(`${ano}-${doisDigitos(mes)}-${doisDigitos(dia)}`, { nome, tipo: 'feriado' });
  const domingo = diaDoAno(pascoa(ano));
  for (const { desdeAPascoa, nome, tipo } of MOVEIS) juntar(dataDoDiaDoAno(ano, domingo + desdeAPascoa), { nome, tipo });
  return feriados;
}

// Os feriados nacionais do dia; vazio quando não há. Guarda o ano já
// calculado: a grade do mês pergunta dia a dia.
const porAno = new Map<number, Map<string, Feriado[]>>();
export function feriadosDoDia(data: string): Feriado[] {
  const { ano } = partesDaData(data);
  let doAno = porAno.get(ano);
  if (!doAno) {
    doAno = feriadosDoAno(ano);
    porAno.set(ano, doAno);
  }
  return doAno.get(data) ?? [];
}

// "Feriado: Natal", "Ponto facultativo: Carnaval".
export function rotuloDoFeriado(feriado: Feriado): string {
  return `${ROTULO_DO_TIPO_DE_FERIADO[feriado.tipo]}: ${feriado.nome}`;
}

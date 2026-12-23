// Funções puras das intimações: sem banco, sem rede, sem relógio.
// Datas sempre como texto 'YYYY-MM-DD'.

import { somarDias } from './financeiro';

/** Dias corridos consultados no DJEN a cada execução, contando hoje. */
export const DIAS_DA_JANELA = 15;

/** Só os dígitos do texto. Nulo ou vazio vira ''. */
export function somenteDigitos(texto: string | null | undefined): string {
  return (texto ?? '').replace(/\D/g, '');
}

/**
 * Janela de consulta ao DJEN terminando em `hoje`: os últimos N dias corridos,
 * hoje incluído. Com 15 e hoje 2026-12-15, vai de 2026-12-01 a 2026-12-15.
 */
export function janelaDeConsulta(hoje: string, dias: number = DIAS_DA_JANELA): { inicio: string; fim: string } {
  if (!Number.isSafeInteger(dias) || dias < 1) {
    throw new RangeError(`dias deve ser um inteiro >= 1, recebido: ${dias}`);
  }
  return { inicio: somarDias(hoje, -(dias - 1)), fim: somarDias(hoje, 0) };
}

export type ProcessoParaCasar = { id: number; numero_processo: string | null };
export type IntimacaoParaCasar = { id: string; numero_processo: string | null };

/**
 * Índice dígitos do número -> id do processo, para casar com o DJEN, que manda
 * o número só com dígitos. O Lawfy guarda com máscara, mas pode haver outros
 * formatos, por isso os dois lados são reduzidos a dígitos.
 *
 * Se dois processos dão os mesmos dígitos, o número é ambíguo e fica fora do
 * índice: melhor não casar do que casar com o processo errado.
 */
export function indexarProcessosPorDigitos(processos: ProcessoParaCasar[]): Map<string, number> {
  const indice = new Map<string, number>();
  const ambiguos = new Set<string>();
  for (const p of processos) {
    const digitos = somenteDigitos(p.numero_processo);
    if (!digitos) continue;
    if (indice.has(digitos) && indice.get(digitos) !== p.id) ambiguos.add(digitos);
    indice.set(digitos, p.id);
  }
  for (const digitos of ambiguos) indice.delete(digitos);
  return indice;
}

/**
 * Casa intimações com processos pelos dígitos do número. Devolve, para cada
 * processo encontrado, os ids das intimações que casaram com ele. Intimação sem
 * número ou sem processo correspondente fica de fora.
 */
export function casarIntimacoes(
  intimacoes: IntimacaoParaCasar[],
  indice: Map<string, number>,
): Map<number, string[]> {
  const porProcesso = new Map<number, string[]>();
  for (const i of intimacoes) {
    const processoId = indice.get(somenteDigitos(i.numero_processo));
    if (processoId === undefined) continue;
    const ids = porProcesso.get(processoId) ?? [];
    ids.push(i.id);
    porProcesso.set(processoId, ids);
  }
  return porProcesso;
}

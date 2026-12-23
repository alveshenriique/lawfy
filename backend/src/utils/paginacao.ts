// Paginação das listagens pelo .range() do Supabase. Lê uma linha a mais que o
// tamanho da página só para saber se há uma próxima, sem pedir a contagem
// exata: com contagem, o PostgREST recusa com erro a página além do fim.

/**
 * Faixa de linhas a ler para a página, com as duas pontas incluídas, como o
 * .range() espera: a página inteira e mais uma linha. pagina começa em 1; os
 * valores já chegam validados pelo Zod.
 */
export function faixaDaPagina({ pagina, porPagina }: { pagina: number; porPagina: number }): [number, number] {
  const de = (pagina - 1) * porPagina;
  return [de, de + porPagina];
}

/** Separa a linha a mais lida por faixaDaPagina: ela só indica que há próxima página. */
export function fecharPagina<T>(linhas: T[], porPagina: number): { dados: T[]; temMais: boolean } {
  return { dados: linhas.slice(0, porPagina), temMais: linhas.length > porPagina };
}

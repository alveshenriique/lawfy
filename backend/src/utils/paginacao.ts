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

// max rows padrão do PostgREST no Supabase: uma leitura devolve no máximo 1000
// linhas e corta o resto sem avisar. Vale também para o array embutido de cada
// linha (o embed), por linha: um lançamento com mais de 1000 parcelas viria
// com 1000.
export const LINHAS_POR_LEITURA = 1000;

type Resultado<T> = { data: T[] | null; error: { message: string } | null };

/**
 * Lê todas as linhas de uma consulta, uma leitura de LINHAS_POR_LEITURA por vez,
 * até uma vir menor que isso. consulta recebe a faixa do .range(), as duas
 * pontas incluídas, e precisa de um order estável (de preferência por id
 * crescente: uma linha nova entra no fim e não desloca as páginas já lidas).
 */
export async function lerTodas<T>(
  oQue: string,
  consulta: (de: number, ate: number) => PromiseLike<Resultado<T>>,
): Promise<T[]> {
  const linhas: T[] = [];
  for (let de = 0; ; de += LINHAS_POR_LEITURA) {
    const { data, error } = await consulta(de, de + LINHAS_POR_LEITURA - 1);
    if (error) throw new Error(`ler ${oQue}: ${error.message}`);
    linhas.push(...(data ?? []));
    if (!data || data.length < LINHAS_POR_LEITURA) return linhas;
  }
}

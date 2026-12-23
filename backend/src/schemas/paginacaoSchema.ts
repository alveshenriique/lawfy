import { z } from 'zod';

// Paginação das listagens. O PostgREST do Supabase corta em 1000 linhas por
// leitura sem avisar; com página e tamanho limitados, nenhuma leitura chega lá.
export const POR_PAGINA_MAXIMO = 100;

export const paginacaoQuery = z.object({
  pagina: z.coerce.number().int().min(1, 'A página começa em 1').default(1),
  porPagina: z.coerce.number().int().min(1).max(POR_PAGINA_MAXIMO, `No máximo ${POR_PAGINA_MAXIMO} por página`).default(50),
});

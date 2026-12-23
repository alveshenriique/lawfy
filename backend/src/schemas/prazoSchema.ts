import { z } from 'zod';
import { paginacaoQuery } from './paginacaoSchema';

const statusDoPrazo = z.enum(['aberto', 'cumprido', 'perdido']);

export const listarPrazosSchema = z.object({
  query: paginacaoQuery.extend({
    status: statusDoPrazo.optional(),
  }),
});

export const atualizarStatusPrazoSchema = z.object({
  params: z.object({
    id: z.uuid('ID do prazo inválido'),
  }),
  body: z.object({
    status: statusDoPrazo,
  }),
});

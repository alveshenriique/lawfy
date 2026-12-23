import { z } from 'zod';
import { DIAS_MAXIMOS } from '../utils/prazo';
import { paginacaoQuery } from './paginacaoSchema';

export const listarIntimacoesSchema = z.object({
  query: paginacaoQuery,
});

export const criarPrazoSchema = z.object({
  params: z.object({
    id: z.uuid('ID da intimação inválido'),
  }),
  body: z.object({
    dias: z.number().int('O prazo deve ser um número inteiro de dias')
      .min(1, 'O prazo deve ter pelo menos 1 dia')
      .max(DIAS_MAXIMOS, `O prazo deve ter no máximo ${DIAS_MAXIMOS} dias`),
    tipoContagem: z.enum(['uteis', 'corridos']).default('uteis'),
    descricao: z.string().max(500).optional(),
    responsavel: z.string().max(200).optional(),
  }),
});

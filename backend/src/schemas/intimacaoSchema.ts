import { z } from 'zod';
import { DIAS_MAXIMOS } from '../utils/prazo';
import { paginacaoQuery } from './paginacaoSchema';

// Filtros da caixa, todos opcionais: ausente não filtra. inicio e fim são
// 'YYYY-MM-DD' de dia existente, as duas pontas incluídas; prazo 'com' ou 'sem'
// separa as intimações que têm ou não algum prazo, de qualquer situação.
export const TRIBUNAIS_DO_FILTRO = ['TJMG', 'TRF6'] as const;

export const listarIntimacoesSchema = z.object({
  query: paginacaoQuery.extend({
    tribunal: z.enum(TRIBUNAIS_DO_FILTRO).optional(),
    inicio: z.iso.date('Data inicial inválida, use AAAA-MM-DD').optional(),
    fim: z.iso.date('Data final inválida, use AAAA-MM-DD').optional(),
    prazo: z.enum(['com', 'sem']).optional(),
  }).refine((q) => !q.inicio || !q.fim || q.inicio <= q.fim, {
    message: 'A data inicial deve ser igual ou anterior à final',
    path: ['fim'],
  }),
});

// Comuns a abrir e a editar prazo (prazoSchema).
export const diasDoPrazo = z.number().int('O prazo deve ser um número inteiro de dias')
  .min(1, 'O prazo deve ter pelo menos 1 dia')
  .max(DIAS_MAXIMOS, `O prazo deve ter no máximo ${DIAS_MAXIMOS} dias`);
export const tipoDeContagem = z.enum(['uteis', 'corridos']);

export const criarPrazoSchema = z.object({
  params: z.object({
    id: z.uuid('ID da intimação inválido'),
  }),
  body: z.object({
    dias: diasDoPrazo,
    tipoContagem: tipoDeContagem.default('uteis'),
    descricao: z.string().max(500).optional(),
    responsavel: z.string().max(200).optional(),
  }),
});

import { z } from 'zod';
import { diasDoPrazo, tipoDeContagem } from './intimacaoSchema';
import { paginacaoQuery } from './paginacaoSchema';

const statusDoPrazo = z.enum(['aberto', 'cumprido', 'perdido']);

const idDoPrazo = z.object({
  id: z.uuid('ID do prazo inválido'),
});

export const listarPrazosSchema = z.object({
  query: paginacaoQuery.extend({
    status: statusDoPrazo.optional(),
  }),
});

// PATCH /prazos/:id faz uma de duas coisas: marca a situação ({ status }, como
// já era) ou edita o prazo (descricao, responsavel, dias, tipoContagem). As
// duas juntas no mesmo corpo são recusadas. descricao e responsavel aceitam
// null, para apagar o texto.
const CAMPOS_DA_EDICAO = ['descricao', 'responsavel', 'dias', 'tipoContagem'] as const;

export const atualizarPrazoSchema = z.object({
  params: idDoPrazo,
  body: z.object({
    status: statusDoPrazo.optional(),
    descricao: z.string().max(500).nullable().optional(),
    responsavel: z.string().max(200).nullable().optional(),
    dias: diasDoPrazo.optional(),
    tipoContagem: tipoDeContagem.optional(),
  })
    .refine((corpo) => !(corpo.status !== undefined && CAMPOS_DA_EDICAO.some((c) => corpo[c] !== undefined)), {
      message: 'Marque a situação ou edite o prazo, não os dois no mesmo pedido',
    })
    .refine((corpo) => corpo.status !== undefined || CAMPOS_DA_EDICAO.some((c) => corpo[c] !== undefined), {
      message: 'Nada para atualizar no prazo',
    }),
});

export const removerPrazoSchema = z.object({
  params: idDoPrazo,
});

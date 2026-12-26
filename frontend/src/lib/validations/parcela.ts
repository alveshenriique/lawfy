import { z } from 'zod';
import { dataObrigatoria } from './data';

// O form da parcela paga mostra a data de pagamento, obrigatória como na API
// (PATCH /financeiro/parcelas/:id/editar recusa a paga sem ela). Na aberta o
// campo não aparece e sai sempre vazio: '' é "não informado".
export function esquemaDaParcela(paga: boolean) {
  return z.object({
    valor_parcela: z.number({
      message: "Informe o valor da parcela",
    }).positive("O valor deve ser maior que zero"),
    data_vencimento: dataObrigatoria('Informe a data de vencimento'),
    data_pagamento: paga
      ? dataObrigatoria('Informe a data de pagamento')
      : z.literal('').optional(),
    // Checkbox "Recalcular os vencimentos das parcelas seguintes". Padrão false: edição cirúrgica.
    recalcular_seguintes: z.boolean().optional(),
  });
}

export type ParcelaFormData = z.input<ReturnType<typeof esquemaDaParcela>>;

import { z } from 'zod';
import { dataDeEntrada } from './dataSchema';

// Datas de parcela: AAAA-MM-DD estrito, com o ano de 1900 a 2100 (dataSchema).
const dataDaParcela = (campo: string) => dataDeEntrada(`Data ${campo}`);

export const editarParcelaSchema = z.object({
  body: z.object({
    valor_parcela: z.number().positive("O valor deve ser maior que zero"),
    data_vencimento: dataDaParcela('de vencimento'),
    // Só vale para a parcela paga. O formulário manda '' quando a parcela não tem
    // data de pagamento (a aberta): vazio é "não informado", não uma data.
    data_pagamento: z.union([dataDaParcela('de pagamento'), z.literal('')]).optional(),
    // Quando true, as parcelas seguintes (não pagas, com vencimento posterior)
    // têm o vencimento recalculado mês a mês a partir desta parcela.
    recalcular_seguintes: z.boolean().optional(),
  })
});

export const quitarParcelaSchema = z.object({
  body: z.object({
    pago: z.boolean({ message: "Informe o status de pagamento" }),
    // Sem ela, a quitação grava o hoje de São Paulo.
    data_pagamento: dataDaParcela('de pagamento').optional(),
  })
});

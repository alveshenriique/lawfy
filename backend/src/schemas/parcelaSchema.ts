import { z } from 'zod';

// Datas de parcela estritamente 'AAAA-MM-DD', como nos compromissos: ano de 4
// dígitos, mês e dia dentro da faixa (29/02 só em ano bissexto), sem hora. O
// input de data do navegador aceita ano de 5 ou 6 dígitos ('20266-01-10'), e o
// Postgres grava; sem esta validação, a data chegava ao banco e derrubava o
// dashboard.
const dataDaParcela = (campo: string) => z.iso.date(`Data ${campo} inválida, use AAAA-MM-DD`);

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

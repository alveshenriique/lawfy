import { z } from 'zod';

// Datas de parcela estritamente 'AAAA-MM-DD', como nos compromissos: ano de 4
// dígitos, mês e dia dentro da faixa (29/02 só em ano bissexto), sem hora. O
// input de data do navegador aceita ano de 5 ou 6 dígitos ('20266-01-10'), e o
// Postgres grava; sem esta validação, a data chegava ao banco e derrubava o
// dashboard.
//
// O ano fica de 1900 a 2100. Quatro dígitos não bastam: digitar "202" no ano do
// Chrome e sair do campo manda '0202-01-10', que gravaria, e '0000-01-01' passa
// no formato mas o Postgres recusa com o erro cru dele.
const ANO_MINIMO = 1900;
const ANO_MAXIMO = 2100;
const dataIso = z.iso.date();
const dataNaFaixa = (valor: string) => {
  const ano = Number(valor.slice(0, 4));
  return dataIso.safeParse(valor).success && ano >= ANO_MINIMO && ano <= ANO_MAXIMO;
};
// Uma checagem só, com uma mensagem só: encadear o refine no z.iso.date daria
// duas mensagens para um texto como 'hoje'.
// A mesma mensagem também para o que não é texto (null, número, ausente).
const dataDaParcela = (campo: string) => {
  const mensagem = `Data ${campo} inválida, use AAAA-MM-DD, com o ano de ${ANO_MINIMO} a ${ANO_MAXIMO}`;
  return z.string(mensagem).refine(dataNaFaixa, mensagem);
};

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

import { z } from 'zod';

// Data de formulário, a mesma regra do backend (as datas de parcela e de
// compromisso):
// 'AAAA-MM-DD' estrito, com ano de 4 dígitos, mês e dia dentro da faixa (29/02
// só em ano bissexto), e o ano de 1900 a 2100. O input de data do navegador
// manda ano de 5 ou 6 dígitos ('20266-01-10') e, digitando "202" no ano do
// Chrome, '0202-01-10': o formato só não basta.
export const ANO_MINIMO = 1900;
export const ANO_MAXIMO = 2100;

// O navegador mostra a data no formato dele (dd/mm/aaaa): a mensagem fala da
// faixa, não do AAAA-MM-DD que a pessoa não vê.
export const MSG_DATA_INVALIDA = `Informe uma data válida, com o ano de ${ANO_MINIMO} a ${ANO_MAXIMO}`;

const dataIso = z.iso.date();

export function dataNaFaixa(valor: string): boolean {
  const ano = Number(valor.slice(0, 4));
  return dataIso.safeParse(valor).success && ano >= ANO_MINIMO && ano <= ANO_MAXIMO;
}

// Campo de data obrigatório: vazio dá só o "Informe…", sem a mensagem da faixa
// logo atrás. Uma checagem só para o formato e a faixa, com uma mensagem só.
export const dataObrigatoria = (mensagemDoVazio: string) => z.string()
  .trim()
  .min(1, { message: mensagemDoVazio, abort: true })
  .refine(dataNaFaixa, MSG_DATA_INVALIDA);

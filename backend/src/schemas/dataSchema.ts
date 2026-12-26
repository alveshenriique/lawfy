import { z } from 'zod';

// Data de entrada estritamente 'AAAA-MM-DD': ano de 4 dígitos, mês e dia dentro
// da faixa (29/02 só em ano bissexto), sem hora nem espaço. O input de data do
// navegador aceita ano de 5 ou 6 dígitos ('20266-01-10'), e o Postgres grava;
// uma data assim derrubou o dashboard.
//
// O ano fica de 1900 a 2100. Quatro dígitos não bastam: digitar "202" no ano do
// Chrome e sair do campo manda '0202-01-10', que gravaria, e '0000-01-01' passa
// no formato mas o Postgres recusa com o erro cru dele.
export const ANO_MINIMO = 1900;
export const ANO_MAXIMO = 2100;

const dataIso = z.iso.date();
const dataNaFaixa = (valor: string) => {
  const ano = Number(valor.slice(0, 4));
  return dataIso.safeParse(valor).success && ano >= ANO_MINIMO && ano <= ANO_MAXIMO;
};

// rotulo abre a mensagem: 'Data de vencimento' vira 'Data de vencimento
// inválida, use AAAA-MM-DD, com o ano de 1900 a 2100'. Uma checagem só, com
// uma mensagem só: encadear o refine no z.iso.date daria duas mensagens para um
// texto como 'hoje'. A mesma mensagem também para o que não é texto (null,
// número, ausente).
export const dataDeEntrada = (rotulo: string) => {
  const mensagem = `${rotulo} inválida, use AAAA-MM-DD, com o ano de ${ANO_MINIMO} a ${ANO_MAXIMO}`;
  return z.string(mensagem).refine(dataNaFaixa, mensagem);
};

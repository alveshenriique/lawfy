import { describe, expect, it } from 'vitest';
import { ANO_MAXIMO, ANO_MINIMO, dataDeEntrada } from './dataSchema';

const data = dataDeEntrada('Data de teste');
const MENSAGEM = `Data de teste inválida, use AAAA-MM-DD, com o ano de ${ANO_MINIMO} a ${ANO_MAXIMO}`;
const mensagens = (valor: unknown) => {
  const r = data.safeParse(valor);
  return r.success ? [] : r.error.issues.map((i) => i.message);
};

describe('dataDeEntrada', () => {
  it.each(['2026-01-10', '2028-02-29', '2000-02-29', '1900-01-01', '2100-12-31', '1999-12-31'])('aceita %s', (valor) => {
    expect(data.safeParse(valor).success).toBe(true);
  });

  it.each([
    // Ano de 4 dígitos fora da faixa: '0202' é digitar "202" no Chrome; '0000' o Postgres recusa.
    '0202-01-10', '0000-01-01', '0999-12-31', '1899-12-31', '2101-01-01', '9999-12-31',
    // Ano de 5 e 6 dígitos, que o input do navegador deixa.
    '20266-01-10', '202612-01-10', '+2026-01-10', '-2026-01-10',
    // Mês e dia fora da faixa; 29/02 fora de bissexto, inclusive nas pontas.
    '2026-13-01', '2026-00-10', '2026-04-31', '2026-01-32', '2026-01-00', '2027-02-29', '1900-02-29', '2100-02-29',
    // Formato torto.
    '2026-1-05', '26-01-05', '10/01/2026', '2026/01/10', '2026-01-10T00:00:00', '2026-01-10Z', ' 2026-01-10', '2026-01-10 ',
    '2026-01-10\n', 'hoje', '',
  ])('recusa %j com uma mensagem só', (valor) => {
    expect(mensagens(valor)).toEqual([MENSAGEM]);
  });

  it.each([null, undefined, 20260110, true, {}])('recusa %j, que não é texto, com a mesma mensagem', (valor) => {
    expect(mensagens(valor)).toEqual([MENSAGEM]);
  });
});

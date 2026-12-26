import { describe, expect, it } from 'vitest';
import { dataNaFaixa, dataObrigatoria, MSG_DATA_INVALIDA } from './data';

describe('dataNaFaixa', () => {
  it.each(['1900-01-01', '2100-12-31', '2028-02-29', '2026-12-26'])('aceita %s', (data) => {
    expect(dataNaFaixa(data)).toBe(true);
  });

  it.each([
    '1899-12-31', '2101-01-01', '0202-01-10', '0000-01-01', '20266-01-10', '202601-01-10',
    '2027-02-29', '2027-04-31', '2027-13-01', '2027-1-10', '10/01/2027', '2027-01-10T00:00', '', 'hoje',
  ])('recusa %s', (data) => {
    expect(dataNaFaixa(data)).toBe(false);
  });
});

describe('dataObrigatoria', () => {
  const esquema = dataObrigatoria('Informe a data');
  const mensagens = (valor: unknown) => {
    const r = esquema.safeParse(valor);
    return r.success ? [] : r.error.issues.map(i => i.message);
  };

  it('vazio, ou só espaço: só o "Informe…", sem a mensagem da faixa', () => {
    expect(mensagens('')).toEqual(['Informe a data']);
    expect(mensagens('  ')).toEqual(['Informe a data']);
  });

  it.each(['0202-01-10', '20266-01-10', 'hoje'])('%s: uma mensagem só, a da faixa', (valor) => {
    expect(mensagens(valor)).toEqual([MSG_DATA_INVALIDA]);
  });

  it('apara a data válida', () => {
    expect(esquema.parse(' 2027-01-10 ')).toBe('2027-01-10');
  });

  it('a mensagem diz a faixa', () => {
    expect(MSG_DATA_INVALIDA).toBe('Informe uma data válida, com o ano de 1900 a 2100');
  });
});

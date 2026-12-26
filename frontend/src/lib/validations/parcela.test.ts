import { describe, expect, it } from 'vitest';
import { esquemaDaParcela } from './parcela';

const MSG = 'Informe uma data válida, com o ano de 1900 a 2100';
const base = { valor_parcela: 100, data_vencimento: '2027-01-10', data_pagamento: '', recalcular_seguintes: false };

function errosDe(paga: boolean, entrada: Record<string, unknown>) {
  const r = esquemaDaParcela(paga).safeParse({ ...base, ...entrada });
  return r.success ? {} : Object.fromEntries(r.error.issues.map(i => [i.path[0], i.message]));
}

describe('esquemaDaParcela', () => {
  describe('vencimento', () => {
    it.each(['1900-01-01', '2100-12-31', '2028-02-29'])('aceita %s', (data) => {
      expect(errosDe(false, { data_vencimento: data })).toEqual({});
    });

    it.each(['0202-01-10', '1899-12-31', '2101-01-01', '20266-01-10', '2027-02-29'])('recusa %s, dizendo a faixa', (data) => {
      expect(errosDe(false, { data_vencimento: data })).toEqual({ data_vencimento: MSG });
      expect(errosDe(true, { data_vencimento: data, data_pagamento: '2027-01-10' })).toEqual({ data_vencimento: MSG });
    });

    it('vazio pede a data', () => {
      expect(errosDe(false, { data_vencimento: '' })).toEqual({ data_vencimento: 'Informe a data de vencimento' });
    });
  });

  describe('pagamento', () => {
    it('parcela aberta: vazio vale, é "não informado"', () => {
      expect(errosDe(false, { data_pagamento: '' })).toEqual({});
      expect(errosDe(false, { data_pagamento: undefined })).toEqual({});
    });

    it('parcela paga: a data é obrigatória, como na API', () => {
      expect(errosDe(true, { data_pagamento: '' })).toEqual({ data_pagamento: 'Informe a data de pagamento' });
      expect(errosDe(true, { data_pagamento: '2026-12-20' })).toEqual({});
    });

    it.each(['0202-01-10', '2101-01-01', '20266-01-10'])('parcela paga: %s é recusada, dizendo a faixa', (data) => {
      expect(errosDe(true, { data_pagamento: data })).toEqual({ data_pagamento: MSG });
    });
  });
});

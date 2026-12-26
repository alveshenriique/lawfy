import { describe, expect, it } from 'vitest';
import { editarParcelaSchema, quitarParcelaSchema } from './parcelaSchema';

const mensagens = (r: { success: boolean; error?: { issues: { message: string }[] } }) =>
  r.success ? [] : r.error!.issues.map((i) => i.message);
const editar = (body: object) => editarParcelaSchema.safeParse({ body });
const quitar = (body: object) => quitarParcelaSchema.safeParse({ body });
const edicao = { valor_parcela: 150, data_vencimento: '2027-03-16' };

// Datas fora de 'AAAA-MM-DD' estrito: ano de 5 e 6 dígitos (o input do
// navegador deixa), mês e dia fora da faixa, 29/02 fora de bissexto, e formato torto.
const INVALIDAS = [
  '20266-01-10', '202612-01-10', '2026-13-01', '2026-00-10', '2026-04-31', '2026-01-32', '2026-01-00',
  '2027-02-29', '2026-1-05', '26-01-05', '10/01/2026', '2026/01/10', '2026-01-10T00:00:00', '2026-01-10Z',
  ' 2026-01-10', '2026-01-10 ', 'hoje', '',
];
const VALIDAS = ['2026-01-10', '2028-02-29', '2000-02-29', '2026-12-31', '1999-01-01'];

describe('editarParcelaSchema: data_vencimento', () => {
  it.each(VALIDAS)('aceita %s', (data) => {
    expect(editar({ ...edicao, data_vencimento: data }).success).toBe(true);
  });

  it.each(INVALIDAS)('recusa %j', (data) => {
    expect(mensagens(editar({ ...edicao, data_vencimento: data }))).toEqual(['Data de vencimento inválida, use AAAA-MM-DD']);
  });

  it('recusa sem data e com data que não é texto', () => {
    expect(editar({ valor_parcela: 150 }).success).toBe(false);
    expect(editar({ ...edicao, data_vencimento: 20260110 }).success).toBe(false);
    expect(editar({ ...edicao, data_vencimento: null }).success).toBe(false);
  });
});

describe('editarParcelaSchema: data_pagamento', () => {
  it('ausente ou vazia (o formulário da parcela aberta manda "") passa', () => {
    expect(editar(edicao).success).toBe(true);
    expect(editar({ ...edicao, data_pagamento: '' }).success).toBe(true);
  });

  it.each(VALIDAS)('aceita %s', (data) => {
    expect(editar({ ...edicao, data_pagamento: data }).success).toBe(true);
  });

  it.each(INVALIDAS.filter((d) => d !== ''))('recusa %j', (data) => {
    expect(editar({ ...edicao, data_pagamento: data }).success).toBe(false);
  });

  it('recusa null: não é data nem o vazio do formulário', () => {
    expect(editar({ ...edicao, data_pagamento: null }).success).toBe(false);
  });
});

describe('quitarParcelaSchema: data_pagamento', () => {
  it('ausente passa: a quitação grava o hoje', () => {
    expect(quitar({ pago: true }).success).toBe(true);
    expect(quitar({ pago: false }).success).toBe(true);
  });

  it.each(VALIDAS)('aceita %s', (data) => {
    expect(quitar({ pago: true, data_pagamento: data }).success).toBe(true);
  });

  it.each(INVALIDAS)('recusa %j', (data) => {
    expect(mensagens(quitar({ pago: true, data_pagamento: data }))).toEqual(['Data de pagamento inválida, use AAAA-MM-DD']);
  });
});

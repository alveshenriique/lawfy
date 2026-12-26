import { describe, expect, it } from 'vitest';
import { lancamentoDaBusca } from './financeiro';

describe('lancamentoDaBusca', () => {
  it('aceita um inteiro positivo em dígitos', () => {
    expect(lancamentoDaBusca('1')).toBe(1);
    expect(lancamentoDaBusca('4821')).toBe(4821);
    expect(lancamentoDaBusca(String(Number.MAX_SAFE_INTEGER))).toBe(Number.MAX_SAFE_INTEGER);
  });

  it('sem o parâmetro, nenhum pedido', () => {
    expect(lancamentoDaBusca(null)).toBeNull();
  });

  it.each([
    '', '0', '-3', '+3', '3.0', '1e3', ' 3', '3 ', '03', 'abc', '3abc', '0x1f', 'Infinity', 'NaN',
    String(Number.MAX_SAFE_INTEGER + 2),
  ])('ignora %j', valor => {
    expect(lancamentoDaBusca(valor)).toBeNull();
  });
});

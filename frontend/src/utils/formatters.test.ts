import { describe, expect, it } from 'vitest';
import { formatarDataIso, hojeEmSaoPaulo, horaEmSaoPaulo } from './formatters';

describe('formatarDataIso', () => {
  it.each([
    { data: '2026-12-23', esperado: '23/12/2026' },
    { data: '2027-01-01', esperado: '01/01/2027' },
    { data: '2028-02-29', esperado: '29/02/2028' },
  ])('$data vira $esperado', ({ data, esperado }) => {
    expect(formatarDataIso(data)).toBe(esperado);
  });

  it.each([
    { data: '', caso: 'vazio' },
    { data: '2026-1-05', caso: 'mês sem zero' },
    { data: '23/12/2026', caso: 'já formatada' },
    { data: '2026-12-23T00:00:00Z', caso: 'com hora' },
    { data: ' 2026-12-23', caso: 'com espaço' },
    { data: 'abc', caso: 'lixo' },
  ])('fora do formato volta como veio: $caso', ({ data }) => {
    expect(formatarDataIso(data)).toBe(data);
  });
});

describe('hojeEmSaoPaulo', () => {
  it.each([
    { agora: '2026-12-24T02:59:59Z', esperado: '2026-12-23', caso: 'ainda é ontem em São Paulo, UTC-3' },
    { agora: '2026-12-24T03:00:00Z', esperado: '2026-12-24', caso: 'meia-noite em São Paulo' },
    { agora: '2027-01-01T02:59:59Z', esperado: '2026-12-31', caso: 'virada de ano em UTC, não em São Paulo' },
    { agora: '2026-03-01T02:00:00Z', esperado: '2026-02-28', caso: 'virada de mês, ano comum' },
    { agora: '2028-03-01T02:00:00Z', esperado: '2028-02-29', caso: 'virada de mês, ano bissexto' },
  ])('$caso', ({ agora, esperado }) => {
    expect(hojeEmSaoPaulo(new Date(agora))).toBe(esperado);
  });

  it('data inválida estoura em vez de devolver lixo', () => {
    expect(() => hojeEmSaoPaulo(new Date('não é data'))).toThrow(RangeError);
  });
});

describe('horaEmSaoPaulo', () => {
  it('a hora do instante em São Paulo, HH:MM de 00:00 a 23:59', () => {
    expect(horaEmSaoPaulo(new Date('2026-11-10T13:05:00Z'))).toBe('10:05');
    expect(horaEmSaoPaulo(new Date('2026-11-11T02:59:00Z'))).toBe('23:59');
    expect(horaEmSaoPaulo(new Date('2026-11-11T03:00:00Z'))).toBe('00:00');
  });
});

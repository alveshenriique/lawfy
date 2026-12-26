import { describe, expect, it } from 'vitest';
import { diaDoMes, diasEntre, hojeEmSaoPaulo, somarDias } from './datas.mjs';

describe('hojeEmSaoPaulo', () => {
  it('vira o dia às 03:00 UTC (São Paulo é UTC-3, sem horário de verão)', () => {
    expect(hojeEmSaoPaulo(new Date('2026-12-25T02:59:59Z'))).toBe('2026-12-24');
    expect(hojeEmSaoPaulo(new Date('2026-12-25T03:00:00Z'))).toBe('2026-12-25');
    expect(hojeEmSaoPaulo(new Date('2027-01-01T02:30:00Z'))).toBe('2026-12-31');
  });

  it('recusa data inválida', () => {
    expect(() => hojeEmSaoPaulo(new Date('x'))).toThrow(RangeError);
    expect(() => hojeEmSaoPaulo('2026-12-24')).toThrow(RangeError);
  });
});

describe('somarDias', () => {
  it('vira mês, ano e fevereiro', () => {
    expect(somarDias('2026-12-31', 1)).toBe('2027-01-01');
    expect(somarDias('2027-01-01', -1)).toBe('2026-12-31');
    expect(somarDias('2025-02-28', 1)).toBe('2025-03-01');
    expect(somarDias('2028-02-28', 1)).toBe('2028-02-29');
    expect(somarDias('2028-03-01', -1)).toBe('2028-02-29');
    expect(somarDias('2100-02-28', 1)).toBe('2100-03-01');
    expect(somarDias('2000-02-28', 1)).toBe('2000-02-29');
    expect(somarDias('2026-12-24', 0)).toBe('2026-12-24');
    expect(somarDias('2026-12-24', 60)).toBe('2027-02-22');
    expect(somarDias('2026-12-24', -34)).toBe('2026-11-20');
  });

  it('bate com o calendário em UTC, dia a dia, de 1999 a 2101', () => {
    // O Date em UTC só como oráculo do teste.
    let data = '1999-01-01';
    let ms = Date.UTC(1999, 0, 1);
    while (data < '2101-01-01') {
      ms += 86_400_000;
      data = somarDias(data, 1);
      expect(data).toBe(new Date(ms).toISOString().slice(0, 10));
    }
  });

  it('recusa data malformada, inexistente ou dias não inteiros', () => {
    for (const data of ['2026-2-01', '26-02-01', '2026-02-30', '2027-02-29', '2026-13-01', '2026-00-10', '', '2026-12-24T00:00']) {
      expect(() => somarDias(data, 1)).toThrow(RangeError);
    }
    for (const dias of [1.5, Number.NaN, Infinity, '1']) {
      expect(() => somarDias('2026-12-24', dias)).toThrow(RangeError);
    }
  });
});

describe('diasEntre', () => {
  it('conta a diferença, negativa quando b vem antes', () => {
    expect(diasEntre('2026-12-24', '2026-12-24')).toBe(0);
    expect(diasEntre('2026-12-24', '2027-01-01')).toBe(8);
    expect(diasEntre('2027-01-01', '2026-12-24')).toBe(-8);
    expect(diasEntre('2028-02-01', '2028-03-01')).toBe(29);
    expect(() => diasEntre('2026-02-30', '2026-03-01')).toThrow(RangeError);
  });
});

describe('diaDoMes', () => {
  it('anda meses para trás e para a frente, virando o ano', () => {
    expect(diaDoMes('2026-12-26', 0, 10)).toBe('2026-12-10');
    expect(diaDoMes('2026-12-26', -5, 8)).toBe('2026-07-08');
    expect(diaDoMes('2026-01-15', -1, 20)).toBe('2025-12-20');
    expect(diaDoMes('2026-11-30', 2, 1)).toBe('2027-01-01');
    expect(diaDoMes('2026-12-26', -12, 26)).toBe('2025-12-26');
  });

  it('ajusta ao último dia do mês, com fevereiro bissexto', () => {
    expect(diaDoMes('2026-12-26', -10, 31)).toBe('2026-02-28');
    expect(diaDoMes('2028-03-31', -1, 31)).toBe('2028-02-29');
    expect(diaDoMes('2026-05-31', -1, 31)).toBe('2026-04-30');
  });

  it('recusa data, meses ou dia inválidos', () => {
    expect(() => diaDoMes('2026-12', 0, 1)).toThrow(RangeError);
    expect(() => diaDoMes('2026-12-26', 1.5, 1)).toThrow(RangeError);
    expect(() => diaDoMes('2026-12-26', 0, 0)).toThrow(RangeError);
    expect(() => diaDoMes('2026-12-26', 0, 32)).toThrow(RangeError);
  });
});

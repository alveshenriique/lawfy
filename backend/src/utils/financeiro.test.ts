import { describe, expect, it } from 'vitest';
import {
  centavosParaReais,
  hojeEmSaoPaulo,
  ratearEmCentavos,
  ratearProporcionalEmCentavos,
  reaisParaCentavos,
  somarDias,
  somarMeses,
} from './financeiro';

const somar = (valores: number[]) => valores.reduce((acc, v) => acc + v, 0);

describe('ratearEmCentavos', () => {
  it.each([
    { total: 9000, parcelas: 3, esperado: [3000, 3000, 3000] },
    { total: 10000, parcelas: 3, esperado: [3334, 3333, 3333] },
    { total: 10, parcelas: 3, esperado: [4, 3, 3] },
  ])('divide $total centavos em $parcelas parcelas como $esperado', ({ total, parcelas, esperado }) => {
    // Arrange: dados vêm da tabela

    // Act
    const resultado = ratearEmCentavos(total, parcelas);

    // Assert
    expect(resultado).toEqual(esperado);
  });

  it('divide 10000 centavos em 7 parcelas com soma exata e nenhuma negativa', () => {
    // Arrange
    const total = 10000;
    const parcelas = 7;

    // Act
    const resultado = ratearEmCentavos(total, parcelas);

    // Assert
    expect(resultado).toHaveLength(7);
    expect(somar(resultado)).toBe(10000);
    expect(resultado.every((v) => v >= 0)).toBe(true);
  });

  it.each([
    { total: 0, parcelas: 1 },
    { total: 0, parcelas: 5 },
    { total: 1, parcelas: 1 },
    { total: 2, parcelas: 3 },
    { total: 9999, parcelas: 12 },
    { total: 100001, parcelas: 7 },
    { total: 123456789, parcelas: 48 },
  ])('a soma de $parcelas parcelas sempre bate com o total $total', ({ total, parcelas }) => {
    // Arrange: dados vêm da tabela

    // Act
    const resultado = ratearEmCentavos(total, parcelas);

    // Assert
    expect(resultado).toHaveLength(parcelas);
    expect(somar(resultado)).toBe(total);
    expect(resultado.every((v) => Number.isInteger(v) && v >= 0)).toBe(true);
  });

  it.each([
    { total: -1, parcelas: 3, caso: 'total negativo' },
    { total: 100, parcelas: 0, caso: 'zero parcelas' },
    { total: 1.5, parcelas: 3, caso: 'total não inteiro' },
  ])('rejeita $caso com RangeError', ({ total, parcelas }) => {
    // Arrange: dados vêm da tabela

    // Act
    const chamar = () => ratearEmCentavos(total, parcelas);

    // Assert
    expect(chamar).toThrow(RangeError);
  });
});

describe('somarMeses', () => {
  it.each([
    { data: '2025-01-15', meses: 1, esperado: '2025-02-15', caso: 'mantém o dia quando ele existe no mês destino' },
    { data: '2025-01-31', meses: 1, esperado: '2025-02-28', caso: 'usa o último dia de fevereiro em ano comum' },
    { data: '2024-01-31', meses: 1, esperado: '2024-02-29', caso: 'usa o último dia de fevereiro em ano bissexto' },
    { data: '2025-03-31', meses: 1, esperado: '2025-04-30', caso: 'usa o último dia de mês com 30 dias' },
    { data: '2025-12-15', meses: 1, esperado: '2026-01-15', caso: 'vira o ano' },
  ])('$data + $meses mês -> $esperado ($caso)', ({ data, meses, esperado }) => {
    // Arrange: dados vêm da tabela

    // Act
    const resultado = somarMeses(data, meses);

    // Assert
    expect(resultado).toBe(esperado);
  });

  it.each([
    { data: '2025-13-01', caso: 'mês 13' },
    { data: '2025-02-30', caso: 'dia que não existe no mês' },
    { data: '2025/01/01', caso: 'formato com barras' },
  ])('rejeita $data ($caso) com RangeError', ({ data }) => {
    // Arrange: dados vêm da tabela

    // Act
    const chamar = () => somarMeses(data, 1);

    // Assert
    expect(chamar).toThrow(RangeError);
  });
});

describe('somarDias', () => {
  it.each([
    { data: '2026-12-15', dias: 0, esperado: '2026-12-15', caso: 'zero devolve a mesma data' },
    { data: '2026-12-15', dias: -14, esperado: '2026-12-01', caso: 'volta dentro do mês' },
    { data: '2025-02-28', dias: 1, esperado: '2025-03-01', caso: 'vira o mês no fim de fevereiro comum' },
    { data: '2024-02-28', dias: 1, esperado: '2024-02-29', caso: 'passa pelo 29 de fevereiro bissexto' },
    { data: '2025-03-01', dias: -1, esperado: '2025-02-28', caso: 'volta para o fim de fevereiro comum' },
    { data: '2024-03-01', dias: -1, esperado: '2024-02-29', caso: 'volta para o 29 de fevereiro bissexto' },
    { data: '2025-12-31', dias: 1, esperado: '2026-01-01', caso: 'vira o ano para frente' },
    { data: '2026-01-05', dias: -14, esperado: '2025-12-22', caso: 'vira o ano para trás' },
    { data: '2025-03-05', dias: -36, esperado: '2025-01-28', caso: 'atravessa dois meses para trás' },
    { data: '2025-01-01', dias: 365, esperado: '2026-01-01', caso: 'um ano comum inteiro' },
    { data: '2024-01-01', dias: 366, esperado: '2025-01-01', caso: 'um ano bissexto inteiro' },
  ])('$data + $dias dia(s) -> $esperado ($caso)', ({ data, dias, esperado }) => {
    // Arrange: dados vêm da tabela

    // Act
    const resultado = somarDias(data, dias);

    // Assert
    expect(resultado).toBe(esperado);
  });

  it.each([
    { data: '2025-02-29', dias: 1, caso: '29 de fevereiro em ano comum' },
    { data: '2025-1-01', dias: 1, caso: 'mês sem zero à esquerda' },
    { data: '2025-01-01', dias: 1.5, caso: 'dias fracionário' },
    { data: '2025-01-01', dias: Number.NaN, caso: 'dias NaN' },
  ])('rejeita $data com $dias ($caso) com RangeError', ({ data, dias }) => {
    // Arrange: dados vêm da tabela

    // Act
    const chamar = () => somarDias(data, dias);

    // Assert
    expect(chamar).toThrow(RangeError);
  });
});

describe('ratearProporcionalEmCentavos', () => {
  it.each([
    { pesos: [3000, 3000, 3000], total: 10000 },
    { pesos: [1, 1, 1], total: 10 },
    { pesos: [5000, 5000, 5000, 5000, 5000, 5000, 5000], total: 10000 },
    { pesos: [7, 7], total: 10001 },
  ])('com pesos iguais $pesos e total $total, bate com ratearEmCentavos', ({ pesos, total }) => {
    // Arrange
    const esperado = ratearEmCentavos(total, pesos.length);

    // Act
    const resultado = ratearProporcionalEmCentavos(pesos, total);

    // Assert
    expect(resultado).toEqual(esperado);
  });

  it.each([
    { pesos: [10000, 5000, 5000], total: 30000, esperado: [15000, 7500, 7500] },
    { pesos: [1, 1], total: 10001, esperado: [5001, 5000] },
    { pesos: [2, 1], total: 100, esperado: [67, 33] },
    { pesos: [0, 5000, 5000], total: 3001, esperado: [1, 1500, 1500] },
  ])('rateia $total na proporção de $pesos como $esperado', ({ pesos, total, esperado }) => {
    // Act
    const resultado = ratearProporcionalEmCentavos(pesos, total);

    // Assert
    expect(resultado).toEqual(esperado);
    expect(somar(resultado)).toBe(total);
  });

  it('não perde precisão quando peso × total passa do maior inteiro seguro', () => {
    // Arrange: dois valores perto do teto de numeric(10,2)
    const pesos = [9_999_999_999, 9_999_999_999];
    const total = 9_999_999_999;

    // Act
    const resultado = ratearProporcionalEmCentavos(pesos, total);

    // Assert
    expect(resultado).toEqual([5_000_000_000, 4_999_999_999]);
    expect(somar(resultado)).toBe(total);
  });

  it.each([
    { pesos: [], total: 100, caso: 'pesos vazio' },
    { pesos: [100, 1.5], total: 100, caso: 'peso não inteiro' },
    { pesos: [100, -1], total: 100, caso: 'peso negativo' },
    { pesos: [0, 0], total: 100, caso: 'soma dos pesos zero' },
    { pesos: [100], total: 1.5, caso: 'novo total não inteiro' },
    { pesos: [100], total: 0, caso: 'novo total zero' },
    { pesos: [100], total: -100, caso: 'novo total negativo' },
  ])('rejeita $caso com RangeError', ({ pesos, total }) => {
    // Act
    const chamar = () => ratearProporcionalEmCentavos(pesos, total);

    // Assert
    expect(chamar).toThrow(RangeError);
  });
});

describe('hojeEmSaoPaulo', () => {
  it.each([
    { agora: '2026-12-22T01:30:00Z', esperado: '2026-12-21', caso: '22:30 do dia 21 em Brasília, já dia 22 em UTC' },
    { agora: '2026-12-21T02:00:00Z', esperado: '2026-12-20', caso: '23:00 do dia 20 em Brasília, já dia 21 em UTC' },
    { agora: '2026-12-21T15:00:00Z', esperado: '2026-12-21', caso: 'meio do dia, mesma data nos dois fusos' },
    { agora: '2027-01-01T02:59:59Z', esperado: '2026-12-31', caso: 'virada de ano: ainda 31/12 em Brasília' },
  ])('$agora -> $esperado ($caso)', ({ agora, esperado }) => {
    // Act
    const resultado = hojeEmSaoPaulo(new Date(agora));

    // Assert
    expect(resultado).toBe(esperado);
  });

  it('rejeita data inválida com RangeError', () => {
    // Act
    const chamar = () => hojeEmSaoPaulo(new Date('não é data'));

    // Assert
    expect(chamar).toThrow(RangeError);
  });
});

describe('reaisParaCentavos', () => {
  it.each([
    { reais: 100.07, esperado: 10007 },
    { reais: '3333.33', esperado: 333333 },
    { reais: 0, esperado: 0 },
    { reais: 0.29, esperado: 29 },
    { reais: '1000.00', esperado: 100000 },
  ])('converte $reais para $esperado centavos', ({ reais, esperado }) => {
    // Act
    const resultado = reaisParaCentavos(reais);

    // Assert
    expect(resultado).toBe(esperado);
  });

  it.each([
    { reais: 'abc' },
    { reais: '' },
    { reais: Number.NaN },
    { reais: Number.POSITIVE_INFINITY },
  ])('rejeita $reais com RangeError', ({ reais }) => {
    // Act
    const chamar = () => reaisParaCentavos(reais);

    // Assert
    expect(chamar).toThrow(RangeError);
  });
});

describe('centavosParaReais', () => {
  it.each([
    { centavos: 333333, esperado: 3333.33 },
    { centavos: 10007, esperado: 100.07 },
    { centavos: 0, esperado: 0 },
    { centavos: 29, esperado: 0.29 },
  ])('converte $centavos centavos para $esperado reais', ({ centavos, esperado }) => {
    // Act
    const resultado = centavosParaReais(centavos);

    // Assert
    expect(resultado).toBe(esperado);
  });

  it.each([{ centavos: 1.5 }, { centavos: Number.NaN }])('rejeita $centavos com RangeError', ({ centavos }) => {
    // Act
    const chamar = () => centavosParaReais(centavos);

    // Assert
    expect(chamar).toThrow(RangeError);
  });
});

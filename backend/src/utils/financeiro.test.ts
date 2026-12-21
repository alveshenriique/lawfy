import { describe, expect, it } from 'vitest';
import { ratearEmCentavos, somarMeses } from './financeiro';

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

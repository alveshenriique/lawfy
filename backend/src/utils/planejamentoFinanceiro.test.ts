import { describe, expect, it } from 'vitest';
import {
  EdicaoInvalidaError,
  planejarCascataDatas,
  planejarContrato,
  planejarReequilibrio,
  planejarReescalaPagas,
  planejarRecriacaoNaoPagas,
} from './planejamentoFinanceiro';

const somar = (valores: number[]) => valores.reduce((acc, v) => acc + v, 0);

describe('planejarContrato', () => {
  it('rateia 10000 em 3 e vence no fim de mês ajustado a partir de 31/01', () => {
    // Arrange
    const hoje = '2026-01-31';

    // Act
    const parcelas = planejarContrato(10000, 3, hoje);

    // Assert
    expect(parcelas).toEqual([
      { valorCentavos: 3334, vencimento: '2026-02-28' },
      { valorCentavos: 3333, vencimento: '2026-03-31' },
      { valorCentavos: 3333, vencimento: '2026-04-30' },
    ]);
    expect(somar(parcelas.map((p) => p.valorCentavos))).toBe(10000);
  });

  it('a primeira parcela vence um mês depois de hoje, virando o ano', () => {
    // Act
    const parcelas = planejarContrato(9000, 2, '2026-12-21');

    // Assert
    expect(parcelas.map((p) => p.vencimento)).toEqual(['2027-01-21', '2027-02-21']);
  });
});

describe('planejarRecriacaoNaoPagas', () => {
  it('com uma paga, rateia o saldo e vence a partir da última paga', () => {
    // Arrange: contrato de 10000 com a primeira (3334) paga em 31/01
    const pagas = [3334];

    // Act
    const novas = planejarRecriacaoNaoPagas(10000, pagas, 2, '2026-01-31', '2026-12-21');

    // Assert
    expect(novas).toEqual([
      { valorCentavos: 3333, vencimento: '2026-02-28' },
      { valorCentavos: 3333, vencimento: '2026-03-31' },
    ]);
    expect(somar(pagas) + somar(novas.map((p) => p.valorCentavos))).toBe(10000);
  });

  it('sem nada pago, usa hoje como base', () => {
    // Act
    const novas = planejarRecriacaoNaoPagas(10000, [], 3, null, '2026-12-21');

    // Assert
    expect(novas).toEqual([
      { valorCentavos: 3334, vencimento: '2027-01-21' },
      { valorCentavos: 3333, vencimento: '2027-02-21' },
      { valorCentavos: 3333, vencimento: '2027-03-21' },
    ]);
  });

  it('saldo zero gera parcelas de valor zero', () => {
    // Act
    const novas = planejarRecriacaoNaoPagas(6000, [3000, 3000], 2, '2026-03-15', '2026-12-21');

    // Assert
    expect(novas.map((p) => p.valorCentavos)).toEqual([0, 0]);
    expect(novas.map((p) => p.vencimento)).toEqual(['2026-04-15', '2026-05-15']);
  });

  it('novo total menor que o já pago lança EdicaoInvalidaError', () => {
    // Act
    const chamar = () => planejarRecriacaoNaoPagas(5000, [3000, 3000], 1, '2026-03-15', '2026-12-21');

    // Assert
    expect(chamar).toThrow(EdicaoInvalidaError);
    expect(chamar).toThrow('O novo valor total e menor que o ja pago');
  });
});

describe('planejarReescalaPagas', () => {
  it.each([
    { pagas: [3334, 3333, 3333], novoTotal: 20000, esperado: [6668, 6666, 6666], caso: 'dobrando o total' },
    { pagas: [3334, 3333, 3333], novoTotal: 10000, esperado: [3334, 3333, 3333], caso: 'total igual à soma' },
    { pagas: [6000, 4000], novoTotal: 5000, esperado: [3000, 2000], caso: 'reduzindo o total' },
  ])('reescala $pagas para $novoTotal ($caso)', ({ pagas, novoTotal, esperado }) => {
    // Act
    const resultado = planejarReescalaPagas(pagas, novoTotal);

    // Assert
    expect(resultado).toEqual(esperado);
    expect(somar(resultado)).toBe(novoTotal);
  });

  it('novo total zero lança RangeError', () => {
    // Act
    const chamar = () => planejarReescalaPagas([3334, 3333, 3333], 0);

    // Assert
    expect(chamar).toThrow(RangeError);
  });
});

describe('planejarReequilibrio', () => {
  it.each([
    { total: 10000, pagas: 3334, editada: 2666, ajustar: 2, esperado: [2000, 2000] },
    { total: 10000, pagas: 0, editada: 5000, ajustar: 3, esperado: [1668, 1666, 1666] },
    { total: 10000, pagas: 3334, editada: 6666, ajustar: 2, esperado: [0, 0] },
  ])(
    'total $total, pagas $pagas, editada $editada, $ajustar a ajustar -> $esperado',
    ({ total, pagas, editada, ajustar, esperado }) => {
      // Act
      const resultado = planejarReequilibrio(total, pagas, editada, ajustar);

      // Assert
      expect(resultado).toEqual(esperado);
      expect(pagas + editada + somar(resultado)).toBe(total);
    },
  );

  it('sem parcelas para ajustar devolve lista vazia', () => {
    // Act
    const resultado = planejarReequilibrio(10000, 3334, 2666, 0);

    // Assert
    expect(resultado).toEqual([]);
  });

  it('valor novo que passa do saldo lança EdicaoInvalidaError', () => {
    // Act
    const chamar = () => planejarReequilibrio(10000, 3334, 7000, 2);

    // Assert
    expect(chamar).toThrow(EdicaoInvalidaError);
    expect(chamar).toThrow('O novo valor da parcela deixa o contrato negativo');
  });
});

describe('planejarCascataDatas', () => {
  it.each([
    { ancora: '2026-01-31', n: 3, esperado: ['2026-02-28', '2026-03-31', '2026-04-30'] },
    { ancora: '2026-11-15', n: 2, esperado: ['2026-12-15', '2027-01-15'] },
    { ancora: '2026-01-31', n: 0, esperado: [] },
  ])('âncora $ancora com $n seguintes -> $esperado', ({ ancora, n, esperado }) => {
    // Act
    const datas = planejarCascataDatas(ancora, n);

    // Assert
    expect(datas).toEqual(esperado);
  });
});

describe('EdicaoInvalidaError', () => {
  it.each([
    { origem: 'planejarRecriacaoNaoPagas', chamar: () => planejarRecriacaoNaoPagas(1, [2], 1, null, '2026-12-21') },
    { origem: 'planejarReequilibrio', chamar: () => planejarReequilibrio(1, 0, 2, 1) },
  ])('o erro lançado por $origem é instanceof EdicaoInvalidaError e Error, com name próprio', ({ chamar }) => {
    // Act
    let capturado: unknown;
    try {
      chamar();
    } catch (e) {
      capturado = e;
    }

    // Assert
    expect(capturado).toBeInstanceOf(EdicaoInvalidaError);
    expect(capturado).toBeInstanceOf(Error);
    expect((capturado as Error).name).toBe('EdicaoInvalidaError');
  });
});

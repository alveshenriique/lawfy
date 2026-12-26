import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Financeiro } from '../types/financeiro';
import { hojeEmSaoPaulo } from './formatters';
import {
  caminhosDoGrafico, historicoDeRecebidos, historicoRalo, mesCurto, periodoDoHistorico, pontosDoGrafico,
} from './historicoDeRecebidos';

type ParcelaDeTeste = { valor: number | string; pago: boolean; em: string | null; venc?: string };
let proximoId = 1;
function lancamento(tipo: 'receita' | 'despesa', parcelas: ParcelaDeTeste[]): Financeiro {
  const id = proximoId++;
  return {
    id, processo_id: id, tipo, valor_total: 0, descricao: '', status: 'pendente', user_id: 'u',
    parcelas: parcelas.map(p => ({
      id: proximoId++, financeiro_id: id, valor_parcela: p.valor as number, data_vencimento: p.venc ?? '2026-01-10',
      data_pagamento: p.em, pago: p.pago, user_id: 'u',
    })),
  };
}

describe('historicoDeRecebidos', () => {
  const hoje = '2026-12-26';

  it('os seis meses até o de hoje, do mais antigo ao atual, inclusive os vazios', () => {
    expect(historicoDeRecebidos([], hoje).meses.map(m => m.mes))
      .toEqual(['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
  });

  it('soma por mês de pagamento em centavos, só receita paga, ao centavo', () => {
    const historico = historicoDeRecebidos([
      lancamento('receita', [
        { valor: 1500.1, pago: true, em: '2026-07-01' },
        { valor: '1649.9', pago: true, em: '2026-07-31' },
        { valor: 0.1, pago: true, em: '2026-12-26' },
        { valor: 0.2, pago: true, em: '2026-12-01' },
        // Vence em julho mas foi paga em outubro: conta em outubro.
        { valor: 333.33, pago: true, em: '2026-10-15', venc: '2026-07-10' },
        { valor: 9999, pago: false, em: null, venc: '2026-08-10' },
      ]),
      lancamento('despesa', [{ valor: 700, pago: true, em: '2026-07-10' }]),
    ], hoje);

    expect(historico.meses.map(m => [m.mes, m.centavos, m.parcelas])).toEqual([
      ['2026-07', 315000, 2], ['2026-08', 0, 0], ['2026-09', 0, 0], ['2026-10', 33333, 1], ['2026-11', 0, 0], ['2026-12', 30, 2],
    ]);
    expect(historico.centavos).toBe(348363);
    expect(historico.mesesComDado).toBe(3);
    expect(historico.semData).toBe(0);
  });

  it('fora da janela não entra: antes do primeiro mês e depois de hoje', () => {
    const historico = historicoDeRecebidos([lancamento('receita', [
      { valor: 100, pago: true, em: '2026-06-30' },
      { valor: 200, pago: true, em: '2026-07-01' },
      { valor: 400, pago: true, em: '2027-01-01' },
    ])], hoje);

    expect(historico.centavos).toBe(20000);
    expect(historico.mesesComDado).toBe(1);
  });

  it('paga sem data_pagamento fica de fora e é contada; despesa sem data não conta', () => {
    const historico = historicoDeRecebidos([
      lancamento('receita', [{ valor: 500, pago: true, em: null }, { valor: 500, pago: true, em: '' }, { valor: 100, pago: true, em: '2026-11-03' }]),
      lancamento('despesa', [{ valor: 500, pago: true, em: null }]),
    ], hoje);

    expect(historico.centavos).toBe(10000);
    expect(historico.semData).toBe(2);
  });

  it('data malformada não derruba: conta como sem data válida', () => {
    const historico = historicoDeRecebidos([lancamento('receita', [
      { valor: 100, pago: true, em: '20266-01-10' },
      { valor: 100, pago: true, em: '0001-01-01 BC' },
      { valor: 100, pago: true, em: '2026-12-26T10:00:00' },
      { valor: 250, pago: true, em: '2026-12-02' },
    ])], hoje);

    expect(historico.semData).toBe(3);
    expect(historico.centavos).toBe(25000);
  });

  it('data de pagamento no futuro: no mês de hoje conta; depois dele, fica de fora', () => {
    const historico = historicoDeRecebidos([lancamento('receita', [
      { valor: 100, pago: true, em: '2026-12-30' },
      { valor: 200, pago: true, em: '2027-01-05' },
    ])], hoje);

    expect(historico.meses.at(-1)!.centavos).toBe(10000);
    expect(historico.centavos).toBe(10000);
    expect(historico.semData).toBe(0);
  });

  it('virada de ano: a janela de janeiro começa em agosto do ano anterior', () => {
    expect(historicoDeRecebidos([], '2027-01-02').meses.map(m => m.mes))
      .toEqual(['2026-08', '2026-09', '2026-10', '2026-11', '2026-12', '2027-01']);
  });

  describe('virada de mês SP/UTC', () => {
    afterEach(() => { vi.useRealTimers(); });

    it('às 22h de 31/12 em São Paulo (já 01/01 em UTC), o mês atual é dezembro', () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2027-01-01T01:00:00Z'));
      const hojeSp = hojeEmSaoPaulo();
      expect(hojeSp).toBe('2026-12-31');

      const historico = historicoDeRecebidos([lancamento('receita', [
        // Paga hoje, 31/12 em São Paulo: a API grava o dia de São Paulo.
        { valor: 1000, pago: true, em: '2026-12-31' },
        { valor: 50, pago: true, em: '2026-07-01' },
      ])], hojeSp);

      expect(historico.meses.at(-1)).toEqual({ mes: '2026-12', centavos: 100000, parcelas: 1 });
      // Julho ainda está na janela de dezembro; na de janeiro, sairia.
      expect(historico.meses[0]).toEqual({ mes: '2026-07', centavos: 5000, parcelas: 1 });
    });
  });
});

describe('historicoRalo', () => {
  const comMeses = (n: number) => ({ meses: [], centavos: 0, mesesComDado: n, semData: 0 });
  it('menos de dois meses com dado é ralo', () => {
    expect([0, 1, 2, 6].map(n => historicoRalo(comMeses(n)))).toEqual([true, true, false, false]);
  });
});

describe('gráfico', () => {
  const meses = [0, 50, 100, 0, 25, 100].map((reais, i) => ({ mes: `2026-0${i + 1}`, centavos: reais * 100, parcelas: reais ? 1 : 0 }));

  it('um ponto por mês, de ponta a ponta; o zero na base e o maior a 90% da altura', () => {
    expect(pontosDoGrafico(meses).map(p => [p.x, p.y])).toEqual([[0, 100], [20, 55], [40, 10], [60, 100], [80, 77.5], [100, 10]]);
  });

  it('tudo zero: os pontos na base, sem dividir por zero', () => {
    expect(pontosDoGrafico(meses.map(m => ({ ...m, centavos: 0 }))).every(p => p.y === 100)).toBe(true);
  });

  it('a linha passa pelos pontos e a área fecha na base', () => {
    const { linha, area } = caminhosDoGrafico(pontosDoGrafico(meses.slice(0, 3)));
    expect(linha).toBe('M0 100 L50 55 L100 10');
    expect(area).toBe('M0 100 L50 55 L100 10 L100 100 L0 100 Z');
  });
});

describe('rótulos', () => {
  it('período no mesmo ano e na virada', () => {
    const de = (...ms: string[]) => ms.map(mes => ({ mes, centavos: 0, parcelas: 0 }));
    expect(periodoDoHistorico(de('2026-07', '2026-12'))).toBe('julho a dezembro de 2026');
    expect(periodoDoHistorico(de('2026-08', '2027-01'))).toBe('agosto de 2026 a janeiro de 2027');
  });

  it('mês curto', () => {
    expect(['2026-03', '2026-05', '2026-12'].map(mesCurto)).toEqual(['mar', 'mai', 'dez']);
  });
});

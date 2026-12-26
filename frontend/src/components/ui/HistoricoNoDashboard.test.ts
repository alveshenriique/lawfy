import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { HistoricoDeRecebidos } from '../../utils/historicoDeRecebidos';
import { PainelDeRecebidos } from './HistoricoNoDashboard';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const texto = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\u00a0/g, ' ');
const MESES = ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'];

function historico(reais: (number | null)[], semData = 0): HistoricoDeRecebidos {
  const meses = MESES.map((mes, i) => ({ mes, centavos: (reais[i] ?? 0) * 100, parcelas: reais[i] === null ? 0 : 1 }));
  return {
    meses, semData,
    centavos: meses.reduce((s, m) => s + m.centavos, 0),
    mesesComDado: meses.filter(m => m.parcelas > 0).length,
  };
}

let container: HTMLDivElement;
let root: Root | null = null;

async function montar(elemento: ReactElement) {
  container = document.createElement('div');
  document.body.append(container);
  const montado = createRoot(container);
  root = montado;
  await act(async () => montado.render(elemento));
}

afterEach(() => {
  const montado = root;
  root = null;
  if (montado) act(() => montado.unmount());
  container.remove();
});

const pronto = (h: HistoricoDeRecebidos) => ({ historico: h, loading: false, error: null, onTentarDeNovo: vi.fn() });
const pontos = () => [...container.querySelectorAll<HTMLElement>('.historico-ponto')];

describe('PainelDeRecebidos', () => {
  it('com dois meses ou mais: linha e área, um ponto por mês, total e período', async () => {
    await montar(createElement(PainelDeRecebidos, pronto(historico([3000, null, 1500, 6000, null, 2500.5]))));

    expect(texto(container.querySelector('.recebiveis-titulo'))).toBe('R$ 13.000,50 recebidos');
    expect(texto(container.querySelector('.recebiveis-subtitulo'))).toBe('De julho a dezembro de 2026');
    expect(container.querySelector('path.historico-linha')!.getAttribute('d')).toBe('M0 55 L20 100 L40 77.5 L60 10 L80 100 L100 62.4925');
    expect(container.querySelector('path.historico-area')).not.toBeNull();
    expect(pontos().map(p => p.style.left)).toEqual(['0%', '20%', '40%', '60%', '80%', '100%']);
    expect([...container.querySelectorAll('.historico-rotulo')].map(r => texto(r))).toEqual([
      'R$ 3.000jul', '—ago', 'R$ 1.500set', 'R$ 6.000out', '—nov', 'R$ 2.500,50dez',
    ]);
    expect(container.querySelector('.historico-nota')).toBeNull();
  });

  it('o leitor de tela ouve a tabela por mês, não o desenho', async () => {
    await montar(createElement(PainelDeRecebidos, pronto(historico([3000, null, 1500, 6000, null, 2500.5]))));

    expect(container.querySelector('.historico-grafico')!.getAttribute('aria-hidden')).toBe('true');
    expect([...container.querySelectorAll('table tbody tr')].map(tr => texto(tr)).slice(0, 2))
      .toEqual(['julho de 2026R$ 3.000,00, 1 parcela', 'agosto de 2026R$ 0,00, 0 parcelas']);
  });

  it('ralo (um mês com dado): só o marcador do mês, sem linha, e a nota', async () => {
    await montar(createElement(PainelDeRecebidos, pronto(historico([null, null, null, null, null, 800]))));

    expect(container.querySelector('svg')).toBeNull();
    expect(pontos().map(p => [p.style.left, p.style.top])).toEqual([['100%', '10%']]);
    expect(texto(container.querySelector('.historico-nota'))).toBe('O histórico aparece conforme os meses passam.');
  });

  it('nenhum mês com dado: o estado vazio', async () => {
    await montar(createElement(PainelDeRecebidos, pronto(historico([null, null, null, null, null, null]))));

    expect(texto(container.querySelector('.dashboard-panel-empty'))).toBe('Nenhum recebimento nos últimos 6 meses.');
    expect(container.querySelector('.historico')).toBeNull();
  });

  it('pagas sem data: a contagem do que ficou de fora', async () => {
    await montar(createElement(PainelDeRecebidos, pronto(historico([100, 200, null, null, null, null], 3))));

    expect([...container.querySelectorAll('.historico-nota')].map(texto)).toEqual(['3 parcelas pagas sem data de pagamento válida ficaram de fora.']);
  });

  it('vazio com pagas sem data: o vazio e a contagem do que ficou de fora', async () => {
    await montar(createElement(PainelDeRecebidos, pronto(historico([null, null, null, null, null, null], 1))));

    expect(texto(container.querySelector('.dashboard-panel-empty'))).toBe('Nenhum recebimento nos últimos 6 meses.');
    expect(texto(container.querySelector('.historico-nota'))).toBe('1 parcela paga sem data de pagamento válida ficou de fora.');
  });

  it('carregando e erro, no padrão dos outros painéis', async () => {
    await montar(createElement(PainelDeRecebidos, { historico: null, loading: true, error: null, onTentarDeNovo: vi.fn() }));
    expect(texto(container.querySelector('[role="status"]'))).toBe('Carregando o histórico de recebidos');
    act(() => root!.unmount());
    root = null;
    container.remove();

    const onTentarDeNovo = vi.fn();
    await montar(createElement(PainelDeRecebidos, { historico: null, loading: false, error: 'Falhou.', onTentarDeNovo }));
    expect(texto(container.querySelector('[role="alert"]'))).toContain('Falhou.');
    await act(async () => container.querySelector<HTMLButtonElement>('button.btn-repetir')!.click());
    expect(onTentarDeNovo).toHaveBeenCalledOnce();
  });
});

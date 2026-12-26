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

  it('o leitor de tela ouve a tabela por mês e os pontos pelo nome, não o desenho', async () => {
    await montar(createElement(PainelDeRecebidos, pronto(historico([3000, null, 1500, 6000, null, 2500.5]))));

    expect(container.querySelector('.historico-svg')!.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelector('.historico-eixo')!.getAttribute('aria-hidden')).toBe('true');
    expect(pontos()[0].getAttribute('aria-label')!.replace(/\u00a0/g, ' ')).toBe('Julho de 2026: R$ 3.000,00 recebidos, em 1 parcela');
    expect([...container.querySelectorAll('table tbody tr')].map(tr => texto(tr)).slice(0, 2))
      .toEqual(['julho de 2026R$ 3.000,00, 1 parcela', 'agosto de 2026R$ 0,00, 0 parcelas']);
  });

  describe('dica do ponto', () => {
    const dica = () => container.querySelector('.historico-dica');
    const dados = () => [...(dica()?.children ?? [])].map(texto);
    const evento = (el: Element, tipo: string) => act(async () => { el.dispatchEvent(new MouseEvent(tipo, { bubbles: true })); });
    const tecla = (el: Element, key: string) => act(async () => { el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })); });
    // Três parcelas em outubro, para o plural.
    const comParcelas = () => {
      const h = historico([3000, 1200, 1500, 6000, 2000, 2500.5]);
      h.meses[3].parcelas = 3;
      return h;
    };

    it('sem mouse nem foco, nenhuma dica', async () => {
      await montar(createElement(PainelDeRecebidos, pronto(comParcelas())));
      expect(dica()).toBeNull();
    });

    it('o mouse sobre um ponto mostra mês, valor e parcelas dele; ao sair, some', async () => {
      await montar(createElement(PainelDeRecebidos, pronto(comParcelas())));

      // O React ouve mouseover e mouseout para o enter e o leave.
      await evento(pontos()[3], 'mouseover');
      expect(dados()).toEqual(['Outubro de 2026', 'R$ 6.000,00', '3 parcelas']);
      expect((dica() as HTMLElement).style.left).toBe('60%');
      await evento(pontos()[3], 'mouseout');
      expect(dica()).toBeNull();
    });

    it('um ponto por vez: passar para outro troca a dica', async () => {
      await montar(createElement(PainelDeRecebidos, pronto(comParcelas())));

      await evento(pontos()[1], 'mouseover');
      await act(async () => { pontos()[1].dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: pontos()[2] })); });
      await evento(pontos()[2], 'mouseover');
      expect(container.querySelectorAll('.historico-dica')).toHaveLength(1);
      expect(dados()[0]).toBe('Setembro de 2026');
    });

    it('teclado: uma parada de Tab, no último mês; as setas, Home e End andam, com a dica do ponto em foco', async () => {
      await montar(createElement(PainelDeRecebidos, pronto(comParcelas())));

      expect(pontos().map(p => p.tabIndex)).toEqual([-1, -1, -1, -1, -1, 0]);
      await act(async () => { pontos()[5].focus(); });
      expect(dados()[0]).toBe('Dezembro de 2026');

      await tecla(pontos()[5], 'ArrowLeft');
      expect(document.activeElement).toBe(pontos()[4]);
      expect(dados()).toEqual(['Novembro de 2026', 'R$ 2.000,00', '1 parcela']);
      expect(pontos().map(p => p.tabIndex)).toEqual([-1, -1, -1, -1, 0, -1]);

      await tecla(pontos()[4], 'Home');
      expect(document.activeElement).toBe(pontos()[0]);
      await tecla(pontos()[0], 'ArrowLeft');
      expect(document.activeElement).toBe(pontos()[0]);
      await tecla(pontos()[0], 'End');
      expect(document.activeElement).toBe(pontos()[5]);

      await act(async () => { pontos()[5].blur(); });
      expect(dica()).toBeNull();
    });

    it('Esc esconde a dica, e o próximo ponto a mostra de novo', async () => {
      await montar(createElement(PainelDeRecebidos, pronto(comParcelas())));

      await act(async () => { pontos()[5].focus(); });
      await tecla(pontos()[5], 'Escape');
      expect(dica()).toBeNull();
      await tecla(pontos()[5], 'ArrowLeft');
      expect(dados()[0]).toBe('Novembro de 2026');
    });

    it('nas pontas, a dica fica para dentro do painel; ponto alto, a dica vai abaixo', async () => {
      await montar(createElement(PainelDeRecebidos, pronto(comParcelas())));

      await evento(pontos()[0], 'mouseover');
      expect(dica()!.classList.contains('historico-dica-inicio')).toBe(true);
      await evento(pontos()[0], 'mouseout');
      await evento(pontos()[5], 'mouseover');
      expect(dica()!.classList.contains('historico-dica-fim')).toBe(true);
      await evento(pontos()[5], 'mouseout');
      // Outubro é o maior: o ponto no topo, a dica abaixo dele.
      await evento(pontos()[3], 'mouseover');
      expect(dica()!.classList.contains('historico-dica-abaixo')).toBe(true);
    });

    it('ralo: só o mês com dado tem ponto, e é a parada de Tab', async () => {
      await montar(createElement(PainelDeRecebidos, pronto(historico([null, null, null, 800, null, null]))));
      expect(pontos().map(p => p.tabIndex)).toEqual([0]);
      await act(async () => { pontos()[0].focus(); });
      expect(dados()[0]).toBe('Outubro de 2026');
    });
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

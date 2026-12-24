import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { Intimacao, PrazoDaIntimacao } from '../../types/intimacao';

vi.mock('../../services/intimacoes', () => ({ intimacoesService: { listar: vi.fn(), criarPrazo: vi.fn() } }));

import { DICA_PRELIMINAR, SeloDoCalendario } from './SeloDoCalendario';
import { PrazosDaIntimacao } from './PrazosDaIntimacao';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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

describe('SeloDoCalendario', () => {
  it('confirmado: "Prazo confirmado", sem dica', async () => {
    await montar(createElement(SeloDoCalendario, { confirmado: true }));
    expect(container.textContent).toBe('Prazo confirmado');
    expect(container.querySelector('[role="tooltip"]')).toBeNull();
    expect(container.querySelector('[tabindex]')).toBeNull();
  });

  it('preliminar: "Prazo preliminar", focável, com a dica como descrição', async () => {
    await montar(createElement(SeloDoCalendario, { confirmado: false }));
    const selo = container.querySelector<HTMLElement>('.badge-calendario-preliminar')!;
    const dica = container.querySelector('[role="tooltip"]')!;

    expect(selo.textContent).toBe('Prazo preliminar');
    expect(selo.tabIndex).toBe(0);
    expect(selo.getAttribute('aria-describedby')).toBe(dica.id);
    expect(dica.textContent).toBe(DICA_PRELIMINAR);
    expect(DICA_PRELIMINAR).toMatch(/sem calendário forense confirmado para todo o período/);
    expect(DICA_PRELIMINAR).not.toMatch(/feriados nacionais/);
    expect(DICA_PRELIMINAR).toMatch(/mais cedo que o definitivo/);
  });

  it('Esc tira o foco do selo, o que fecha a dica', async () => {
    await montar(createElement(SeloDoCalendario, { confirmado: false }));
    const selo = container.querySelector<HTMLElement>('.badge-calendario-preliminar')!;
    act(() => selo.focus());
    expect(document.activeElement).toBe(selo);

    act(() => { selo.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });

    expect(document.activeElement).not.toBe(selo);
  });
});

describe('selo do calendário nos prazos da intimação', () => {
  const prazo = (id: string, dataFim: string, confirmado: boolean): PrazoDaIntimacao => ({
    id, descricao: null, dias: 5, tipo_contagem: 'uteis', data_inicio: '2026-06-03', data_fim: dataFim,
    status: 'aberto', responsavel: null, calendario_confirmado: confirmado,
  });
  const intimacao: Intimacao = {
    id: 'i1', oab_id: 'oab', numero_processo: null, numero_processo_mascara: null, sigla_tribunal: 'TRF6',
    nome_orgao: null, tipo_comunicacao: null, tipo_documento: null, nome_classe: null,
    data_disponibilizacao: '2026-06-01', texto: null, link: null, processo_id: null, processos: null,
    prazos: [prazo('confirmado', '2026-06-11', true), prazo('preliminar', '2027-01-25', false)],
  };

  it('cada prazo mostra o selo do próprio calendário', async () => {
    await montar(createElement(PrazosDaIntimacao, {
      intimacao, hoje: '2026-06-01', onPrazoCriado: () => {}, onPrazoEditado: () => {}, onPrazoRemovido: () => {},
    }));
    const itens = [...container.querySelectorAll('li.prazo-item')];

    expect(itens).toHaveLength(2);
    expect(itens[0].querySelector('.badge-calendario-confirmado')?.textContent).toBe('Prazo confirmado');
    expect(itens[1].querySelector('.badge-calendario-preliminar')?.textContent).toBe('Prazo preliminar');
  });
});

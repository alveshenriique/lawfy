import { afterEach, describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { BottomNav } from './BottomNav';
import { SideBar } from './SideBar';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root | null = null;

async function destinos(menu: () => ReturnType<typeof createElement>) {
  container = document.createElement('div');
  document.body.append(container);
  const montado = createRoot(container);
  root = montado;
  await act(async () => montado.render(createElement(MemoryRouter, null, menu())));
  return [...container.querySelectorAll('a')].map(a => a.getAttribute('href'));
}

describe('menus', () => {
  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    container.remove();
  });

  it('a barra de baixo leva à Agenda no lugar de Prazos, com seis itens', async () => {
    const hrefs = await destinos(() => createElement(BottomNav));
    expect(hrefs).toEqual(['/', '/clientes', '/processos', '/financeiro', '/intimacoes', '/agenda']);
  });

  it('a barra lateral tem Prazos e Agenda', async () => {
    const hrefs = await destinos(() => createElement(SideBar));
    expect(hrefs).toContain('/prazos');
    expect(hrefs).toContain('/agenda');
  });
});

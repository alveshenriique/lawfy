import { afterEach, describe, expect, it } from 'vitest';
import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { CardDeEstatistica } from './CardDeEstatistica';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root | null = null;

// Mostra a rota atual, para ver se o card navegou.
function Rota() {
  const { pathname, search } = useLocation();
  return createElement('output', null, `${pathname}${search}`);
}

async function montar(elemento: ReactElement) {
  container = document.createElement('div');
  document.body.append(container);
  const montado = createRoot(container);
  root = montado;
  await act(async () => montado.render(createElement(MemoryRouter, null, elemento, createElement(Rota))));
}

afterEach(() => {
  const montado = root;
  root = null;
  if (montado) act(() => montado.unmount());
  container.remove();
});

const props = {
  icone: null, cor: 'blue' as const, rotulo: 'Clientes', loading: false, valor: 8, sublinha: '2 novos em março',
};
const card = () => container.querySelector('article')!;
const rota = () => container.querySelector('output')!.textContent;
const tecla = (key: string) => {
  const evento = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  act(() => { card().dispatchEvent(evento); });
  return evento;
};

describe('CardDeEstatistica', () => {
  it('com destino, é um link focável que diz para onde vai', async () => {
    await montar(createElement(CardDeEstatistica, { ...props, destino: { para: '/clientes', nome: 'Clientes' } }));

    expect(card().getAttribute('role')).toBe('link');
    expect(card().tabIndex).toBe(0);
    expect(card().className).toContain('stat-card-link');
    expect(card().querySelector('.sr-only')!.textContent).toBe(', abre Clientes');
  });

  it('Enter e Espaço navegam, como o clique; o Espaço não rola a página', async () => {
    await montar(createElement(CardDeEstatistica, { ...props, destino: { para: '/financeiro?status=pendente', nome: 'Financeiro' } }));
    expect(rota()).toBe('/');

    expect(tecla('Enter').defaultPrevented).toBe(true);
    expect(rota()).toBe('/financeiro?status=pendente');

    await act(async () => root!.render(createElement(MemoryRouter, null,
      createElement(CardDeEstatistica, { ...props, destino: { para: '/clientes', nome: 'Clientes' } }), createElement(Rota))));
    expect(tecla(' ').defaultPrevented).toBe(true);
    expect(rota()).toBe('/clientes');
  });

  it('outra tecla não navega', async () => {
    await montar(createElement(CardDeEstatistica, { ...props, destino: { para: '/clientes', nome: 'Clientes' } }));

    expect(tecla('a').defaultPrevented).toBe(false);
    expect(rota()).toBe('/');
  });

  it('o clique navega', async () => {
    await montar(createElement(CardDeEstatistica, { ...props, destino: { para: '/clientes', nome: 'Clientes' } }));

    act(() => card().click());
    expect(rota()).toBe('/clientes');
  });

  it('sem destino, é só leitura: sem papel de link, fora do Tab e sem cara de clicável', async () => {
    await montar(createElement(CardDeEstatistica, props));

    expect(card().getAttribute('role')).toBeNull();
    expect(card().hasAttribute('tabindex')).toBe(false);
    expect(card().className).not.toContain('stat-card-link');
    expect(card().querySelector('.sr-only')).toBeNull();
  });

  it('carregando, é só o esqueleto, sem link', async () => {
    await montar(createElement(CardDeEstatistica, { ...props, loading: true, destino: { para: '/clientes', nome: 'Clientes' } }));

    expect(card().getAttribute('role')).toBeNull();
    expect(card().querySelector('.skeleton')).not.toBeNull();
  });
});

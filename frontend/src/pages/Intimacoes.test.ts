import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement, Fragment, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import type { Intimacao, PaginaDeIntimacoes } from '../types/intimacao';

const { listar } = vi.hoisted(() => ({ listar: vi.fn() }));
vi.mock('../services/intimacoes', () => ({ intimacoesService: { listar, criarPrazo: vi.fn() } }));
vi.mock('../components/layout/Layout', () => ({ Layout: ({ children }: { children: ReactNode }) => children }));
vi.mock('../utils/formatters', async (original) => ({
  ...(await original<typeof import('../utils/formatters')>()),
  hojeEmSaoPaulo: () => '2026-12-23',
}));

import { Intimacoes } from './Intimacoes';
import { PAGINAS_DA_BUSCA } from '../utils/intimacao';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function intimacao(id: string): Intimacao {
  return {
    id, oab_id: 'oab', numero_processo: null, numero_processo_mascara: `processo-${id}`, sigla_tribunal: 'TJMG',
    nome_orgao: null, tipo_comunicacao: 'Intimação', tipo_documento: null, nome_classe: null,
    data_disponibilizacao: '2026-12-01', texto: null, link: null, processo_id: null, processos: null, prazos: [],
  };
}
// Cada página com 20 intimações de ids próprios.
const paginaDe = (numero: number, temMais: boolean, extra: string[] = []): PaginaDeIntimacoes => ({
  dados: [...Array.from({ length: 20 - extra.length }, (_, i) => intimacao(`p${numero}-${i}`)), ...extra.map(intimacao)],
  pagina: numero, porPagina: 20, temMais,
});

let container: HTMLDivElement;
let root: Root | null = null;

function Endereco() {
  const local = useLocation();
  return createElement('output', { 'data-testid': 'endereco' }, `${local.pathname}${local.search}`);
}

async function montar(url: string) {
  container = document.createElement('div');
  document.body.append(container);
  const montado = createRoot(container);
  root = montado;
  await act(async () => montado.render(
    createElement(MemoryRouter, { initialEntries: [url] },
      createElement(Routes, null,
        createElement(Route, { path: '/intimacoes', element: createElement(Fragment, null, createElement(Intimacoes), createElement(Endereco)) }),
      )),
  ));
  // A busca encadeia uma página por vez; deixa cada resposta assentar.
  for (let i = 0; i < PAGINAS_DA_BUSCA + 2; i++) await act(async () => {});
}

const endereco = () => container.querySelector('[data-testid="endereco"]')!.textContent;
const linha = (id: string) => [...container.querySelectorAll('ul[aria-label="Intimações"] > li')]
  .find(li => li.textContent?.includes(`processo-${id}`));

describe('página Intimações, aberta pelo "Ver intimação" (?intimacao=id)', () => {
  beforeEach(() => listar.mockReset());
  afterEach(() => {
    const montado = root;
    root = null;
    if (montado) act(() => montado.unmount());
    container.remove();
  });

  it('carrega até achar a intimação da página 2, abre, foca e tira o parâmetro da URL', async () => {
    listar.mockImplementation(async (n: number) => (n === 1 ? paginaDe(1, true) : paginaDe(2, true, ['alvo'])));
    await montar('/intimacoes?intimacao=alvo');

    expect(listar.mock.calls.map(c => c[0])).toEqual([1, 2]);
    const resumo = linha('alvo')!.querySelector('button.intimacao-resumo')!;
    expect(resumo.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(resumo);
    expect(endereco()).toBe('/intimacoes');
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });

  it(`para em ${PAGINAS_DA_BUSCA} páginas, avisa e não rouba o foco`, async () => {
    listar.mockImplementation(async (n: number) => paginaDe(n, true));
    await montar('/intimacoes?intimacao=nao-existe');

    expect(listar.mock.calls.map(c => c[0])).toEqual(Array.from({ length: PAGINAS_DA_BUSCA }, (_, i) => i + 1));
    expect(container.querySelector('[role="alert"]')!.textContent).toContain('não está entre as mais recentes da caixa');
    // Nenhuma linha puxou o foco: a página da busca não leva a tela para longe do aviso.
    expect(document.activeElement).toBe(document.body);
    expect(endereco()).toBe('/intimacoes?intimacao=nao-existe');
  });

  it('a lista acaba sem a intimação: avisa que não encontrou', async () => {
    listar.mockImplementation(async (n: number) => paginaDe(n, n < 2));
    await montar('/intimacoes?intimacao=nao-existe');

    expect(listar.mock.calls.map(c => c[0])).toEqual([1, 2]);
    expect(container.querySelector('[role="alert"]')!.textContent).toContain('Não encontramos essa intimação');
  });
});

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

describe('página Intimações: filtros', () => {
  // Com chaves: devolvido pelo beforeEach, o mock viraria limpeza e seria chamado sem argumentos.
  beforeEach(() => { listar.mockReset(); });
  afterEach(() => {
    const montado = root;
    root = null;
    if (montado) act(() => montado.unmount());
    container.remove();
  });

  const controle = (rotulo: string) =>
    container.querySelector<HTMLInputElement | HTMLSelectElement>(`[aria-label="${rotulo}"]`)!;

  async function preencher(rotulo: string, valor: string) {
    const el = controle(rotulo);
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    await act(async () => {
      Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, valor);
      el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
    });
  }

  const botao = (texto: string) => [...container.querySelectorAll('button')].find(b => b.textContent === texto);

  it('mudar um filtro recomeça da primeira página, já filtrada pela API', async () => {
    listar.mockImplementation(async (n: number) => paginaDe(n, true));
    await montar('/intimacoes');
    await act(async () => { botao('Carregar mais')!.click(); });
    expect(listar.mock.calls.map(c => c[0])).toEqual([1, 2]);

    await preencher('Tribunal', 'TJMG');

    expect(listar.mock.calls.at(-1)).toEqual([1, 20, { tribunal: 'TJMG', inicio: '', fim: '', prazo: '' }]);
    expect(container.querySelectorAll('ul[aria-label="Intimações"] > li')).toHaveLength(20);

    await act(async () => { botao('Sem prazo')!.click(); });
    expect(botao('Sem prazo')!.getAttribute('aria-pressed')).toBe('true');
    expect(botao('Todas')!.getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelector('.search-results')!.textContent).toBe('20+ resultados encontrados');
    await act(async () => { botao('Carregar mais')!.click(); });

    expect(listar.mock.calls.slice(-2)).toEqual([
      [1, 20, { tribunal: 'TJMG', inicio: '', fim: '', prazo: 'sem' }],
      [2, 20, { tribunal: 'TJMG', inicio: '', fim: '', prazo: 'sem' }],
    ]);
  });

  it('período ao contrário avisa e não vai para a API; corrigido, vai', async () => {
    listar.mockImplementation(async (n: number) => paginaDe(n, false));
    await montar('/intimacoes');
    await preencher('Disponibilizada a partir de', '2026-12-10');
    const chamadas = listar.mock.calls.length;

    await preencher('Disponibilizada até', '2026-12-01');

    expect(listar.mock.calls).toHaveLength(chamadas);
    expect(container.querySelector('[role="alert"]')!.textContent).toBe('A data inicial deve ser igual ou anterior à final.');
    expect(controle('Disponibilizada até').getAttribute('aria-invalid')).toBe('true');

    await preencher('Disponibilizada até', '2026-12-31');

    expect(listar.mock.calls.at(-1)).toEqual([1, 20, { tribunal: '', inicio: '2026-12-10', fim: '2026-12-31', prazo: '' }]);
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });

  it('lista vazia com filtro diz que é do filtro; limpar volta à caixa inteira', async () => {
    listar.mockImplementation(async (_n: number, _p: number, f: { prazo: string }) =>
      (f.prazo === 'com' ? { dados: [], pagina: 1, porPagina: 20, temMais: false } : paginaDe(1, false)));
    await montar('/intimacoes');

    await act(async () => { botao('Com prazo')!.click(); });

    expect(container.textContent).toContain('Nenhuma intimação com esses filtros');
    expect(container.querySelector('.search-results')!.textContent).toBe('0 resultados encontrados');

    await act(async () => { botao('Limpar filtros')!.click(); });

    expect(listar.mock.calls.at(-1)).toEqual([1, 20, { tribunal: '', inicio: '', fim: '', prazo: '' }]);
    expect(container.querySelectorAll('ul[aria-label="Intimações"] > li')).toHaveLength(20);
    expect(botao('Limpar filtros')).toBeUndefined();
    expect(container.querySelector('.search-results')).toBeNull();
    expect(botao('Todas')!.getAttribute('aria-pressed')).toBe('true');
  });

  it('filtrar durante a busca do "Ver intimação" encerra a busca, sem aviso de não encontrada', async () => {
    listar.mockImplementation(async (n: number) => paginaDe(n, n < 2));
    await montar('/intimacoes?intimacao=nao-existe');
    expect(container.querySelector('[role="alert"]')!.textContent).toContain('Não encontramos essa intimação');

    await preencher('Tribunal', 'TRF6');
    for (let i = 0; i < 3; i++) await act(async () => {});

    expect(endereco()).toBe('/intimacoes');
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(listar.mock.calls.at(-1)).toEqual([1, 20, { tribunal: 'TRF6', inicio: '', fim: '', prazo: '' }]);
  });
});

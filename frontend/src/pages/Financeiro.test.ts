import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement, Fragment, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import type { Financeiro as Lancamento } from '../types/financeiro';

const { listarFinanceiro } = vi.hoisted(() => ({ listarFinanceiro: vi.fn() }));
vi.mock('../services/financeiro', () => ({ financeiroService: { getAll: listarFinanceiro } }));
vi.mock('../services/processos', () => ({ processosService: { getAll: () => Promise.resolve([]) } }));
// A moldura (menu, barra do topo) não entra aqui; o teste é da página.
vi.mock('../components/layout/Layout', () => ({ Layout: ({ children }: { children: ReactNode }) => children }));

import { Financeiro } from './Financeiro';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function lancamento(id: number, tipo: Lancamento['tipo'] = 'receita'): Lancamento {
  return {
    id, processo_id: id, tipo, valor_total: 300, descricao: `Lançamento ${id}`, status: 'pendente', user_id: 'u',
    processos: { id, numero_processo: null, nome_partes: 'A x B', clientes: { id, nome: `Cliente ${id}` } },
    parcelas: [1, 2].map(n => ({
      id: id * 10 + n, financeiro_id: id, valor_parcela: 150, data_vencimento: `2027-0${n}-10`,
      data_pagamento: null, pago: false, user_id: 'u',
    })),
  };
}

let container: HTMLDivElement;
let root: Root | null = null;

function Endereco() {
  const local = useLocation();
  return createElement('output', { 'data-testid': 'endereco' }, `${local.pathname}${local.search}`);
}

async function montar(entrada: string) {
  container = document.createElement('div');
  document.body.append(container);
  const montado = createRoot(container);
  root = montado;
  await act(async () => montado.render(
    createElement(MemoryRouter, { initialEntries: [entrada] },
      createElement(Routes, null,
        createElement(Route, {
          path: '/financeiro', element: createElement(Fragment, null, createElement(Financeiro), createElement(Endereco)),
        }),
      )),
  ));
}

const endereco = () => container.querySelector('[data-testid="endereco"]')!.textContent;
const linha = (id: number) =>
  [...container.querySelectorAll('tr.table-row')].find(tr => tr.querySelector('td')?.textContent === `Lançamento ${id}`)!;
const destacados = () => [...container.querySelectorAll('tr.financeiro-destacado')];
const abertas = () => container.querySelectorAll('tr.parcelas-row').length;

beforeEach(() => {
  listarFinanceiro.mockResolvedValue([lancamento(1), lancamento(2), lancamento(3)]);
});

afterEach(() => {
  const montado = root;
  root = null;
  if (montado) act(() => montado.unmount());
  container.remove();
  vi.clearAllMocks();
});

describe('Financeiro, lançamento pedido no endereço', () => {
  it('?lancamento= de um lançamento da lista: abre as parcelas dele, destaca e põe o foco na linha', async () => {
    await montar('/financeiro?lancamento=2');

    expect(destacados()).toEqual([linha(2)]);
    expect(document.activeElement).toBe(linha(2));
    expect(linha(2).getAttribute('tabindex')).toBe('-1');
    expect(linha(2).getAttribute('aria-current')).toBe('true');
    expect(linha(1).getAttribute('aria-current')).toBeNull();
    // Só as duas parcelas do lançamento 2, logo abaixo dele.
    expect(abertas()).toBe(2);
    expect(linha(2).nextElementSibling!.nextElementSibling!.classList.contains('parcelas-row')).toBe(true);
    expect(linha(1).getAttribute('tabindex')).toBeNull();
  });

  it('o parâmetro sai do endereço, e os outros ficam', async () => {
    await montar('/financeiro?tipo=receita&lancamento=2');

    expect(endereco()).toBe('/financeiro?tipo=receita');
    expect(destacados()).toEqual([linha(2)]);
  });

  it.each(['abc', '0', '-2', '2.0', '02', '', '2abc'])('?lancamento=%j malformado é ignorado sem quebrar', async valor => {
    await montar(`/financeiro?lancamento=${valor}`);

    expect(container.querySelectorAll('tr.table-row')).toHaveLength(3);
    expect(destacados()).toHaveLength(0);
    expect(container.querySelectorAll('[aria-current]')).toHaveLength(0);
    expect(abertas()).toBe(0);
    expect(document.activeElement).toBe(document.body);
    expect(endereco()).toBe('/financeiro');
  });

  it('id que não está na lista é ignorado sem quebrar', async () => {
    await montar('/financeiro?lancamento=999');

    expect(container.querySelectorAll('tr.table-row')).toHaveLength(3);
    expect(destacados()).toHaveLength(0);
    expect(abertas()).toBe(0);
    expect(endereco()).toBe('/financeiro');
  });

  it('a carga falhou: o pedido cai, e a página mostra o erro como sempre', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    listarFinanceiro.mockRejectedValue(new Error('rede'));
    await montar('/financeiro?lancamento=2');

    expect(container.querySelector('.alert-error')!.textContent).toBe('Não foi possível carregar o financeiro.');
    expect(destacados()).toHaveLength(0);
    expect(endereco()).toBe('/financeiro');
  });

  it('sem o parâmetro, nada destacado nem aberto', async () => {
    await montar('/financeiro');

    expect(destacados()).toHaveLength(0);
    expect(abertas()).toBe(0);
  });

  it('o destaque não prende a linha: o Ocultar fecha as parcelas', async () => {
    await montar('/financeiro?lancamento=2');

    const ocultar = [...linha(2).querySelectorAll('button')].find(b => b.textContent === 'Ocultar')!;
    await act(async () => ocultar.click());
    expect(abertas()).toBe(0);
  });
});

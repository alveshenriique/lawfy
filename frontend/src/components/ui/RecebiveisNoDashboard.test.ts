import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import type { Financeiro } from '../../types/financeiro';
import { proximasParcelas, recebiveisPorFaixa } from '../../utils/dashboard';
import { PainelDeRecebiveis } from './RecebiveisNoDashboard';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const HOJE = '2027-03-16';
const texto = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\u00a0/g, ' ');

function receita(id: number, parcelas: [number, string, number, boolean?][]): Financeiro {
  return {
    id, processo_id: id, tipo: 'receita', valor_total: 0, descricao: '', status: 'pendente', user_id: 'u',
    processos: { id, numero_processo: null, nome_partes: 'A x B', clientes: { id, nome: `Cliente ${id}` } },
    parcelas: parcelas.map(([pid, data_vencimento, valor_parcela, pago = false]) => ({
      id: pid, financeiro_id: id, valor_parcela, data_vencimento, data_pagamento: null, pago, user_id: 'u',
    })),
  };
}

let container: HTMLDivElement;
let root: Root | null = null;

async function montar(elemento: ReactElement) {
  container = document.createElement('div');
  document.body.append(container);
  const montado = createRoot(container);
  root = montado;
  await act(async () => montado.render(createElement(MemoryRouter, null, elemento)));
}

afterEach(() => {
  const montado = root;
  root = null;
  if (montado) act(() => montado.unmount());
  container.remove();
});

const pronto = (financeiros: Financeiro[]) => ({
  faixas: recebiveisPorFaixa(financeiros, HOJE), proximas: proximasParcelas(financeiros),
  hoje: HOJE, loading: false, error: null, onTentarDeNovo: vi.fn(),
});
const faixas = () => [...container.querySelectorAll('ul[aria-label="Recebíveis por vencimento"] > li')];
const parcelas = () => [...container.querySelectorAll('ul.dashboard-list > li > a.dashboard-list-item')];
const larguras = () => faixas().map(li => (li.querySelector('.recebiveis-barra') as HTMLElement).style.width);

describe('PainelDeRecebiveis', () => {
  it('as quatro faixas com valor e contagem, o atraso em destaque e no título', async () => {
    await montar(createElement(PainelDeRecebiveis, pronto([receita(1, [
      [1, '2027-03-10', 1500], [2, '2027-03-15', 1650], // atraso
      [3, '2027-03-16', 1000], // hoje
      [4, '2027-06-14', 400], // hoje + 90
      [5, '2027-06-20', 2000, true], // paga
    ])])));

    expect(texto(container.querySelector('.recebiveis-titulo'))).toBe('R$ 3.150,00 em atraso, em 2 parcelas');
    expect(texto(container.querySelector('.recebiveis-subtitulo'))).toBe('R$ 4.550,00 a receber, por vencimento');
    expect(faixas().map(li => [
      texto(li.querySelector('.recebiveis-rotulo')), texto(li.querySelector('.recebiveis-centavos')), texto(li.querySelector('.recebiveis-contagem')),
    ])).toEqual([
      ['Em atraso', 'R$ 3.150,00', '2 parcelas'],
      ['Até 30 dias', 'R$ 1.000,00', '1 parcela'],
      ['31 a 90 dias', 'R$ 400,00', '1 parcela'],
      ['Depois de 90 dias', 'R$ 0,00', '0 parcelas'],
    ]);
    expect(faixas().map(li => li.classList.contains('recebiveis-faixa-atraso'))).toEqual([true, false, false, false]);
  });

  it('barras relativas à maior faixa; faixa vazia sem barra, faixa mínima ainda visível', async () => {
    await montar(createElement(PainelDeRecebiveis, pronto([receita(1, [
      [1, '2027-03-20', 1000], [2, '2027-05-01', 500], [3, '2027-09-01', 1],
    ])])));

    expect(larguras()).toEqual(['0%', '100%', '50%', '2%']);
    expect(texto(container.querySelector('.recebiveis-titulo'))).toBe('Nada em atraso');
  });

  it('próximas parcelas: as em atraso primeiro, com detalhe e etiqueta, e o "e mais N"', async () => {
    await montar(createElement(PainelDeRecebiveis, pronto([
      receita(1, [[1, '2027-03-20', 100], [2, '2027-03-16', 200], [3, '2027-03-01', 300]]),
      receita(2, [[4, '2027-04-10', 400], [5, '2027-04-11', 500], [6, '2027-04-12', 600], [7, '2027-04-13', 700], [8, '2027-04-14', 800]]),
    ])));

    expect(parcelas().map(li => [texto(li.querySelector('.dashboard-list-title')), texto(li.querySelector('.dashboard-tag'))])).toEqual([
      ['Cliente 1', 'Em atraso'],
      ['Cliente 1', 'Vence hoje'],
      ['Cliente 1', 'Vence em 4d'],
      ['Cliente 2', 'Vence em 25d'],
      ['Cliente 2', 'Vence em 26d'],
      ['Cliente 2', 'Vence em 27d'],
    ]);
    expect(texto(parcelas()[0].querySelector('.dashboard-list-sub'))).toBe('01/03/2027 · R$ 300,00 · parcela 1 de 3');
    expect(parcelas()[0].querySelector('.dashboard-tag')!.classList.contains('tag-vencimento-vencido')).toBe(true);
    expect(parcelas()[1].querySelector('.dashboard-tag')!.classList.contains('tag-vencimento-urgente')).toBe(true);
    expect(texto(container.querySelector('.dashboard-mais'))).toBe('e mais 2 parcelas a receber');
  });

  it('cada parcela leva ao seu lançamento no Financeiro; o "Ver lançamentos" segue', async () => {
    await montar(createElement(PainelDeRecebiveis, pronto([
      receita(7, [[1, '2027-03-20', 100], [2, '2027-04-20', 100]]),
      receita(42, [[3, '2027-03-25', 100]]),
    ])));

    expect(parcelas().map(a => a.getAttribute('href'))).toEqual([
      '/financeiro?lancamento=7', '/financeiro?lancamento=42', '/financeiro?lancamento=7',
    ]);
    const verLancamentos = [...container.querySelectorAll('a')].find(a => texto(a) === 'Ver lançamentos');
    expect(verLancamentos!.getAttribute('href')).toBe('/financeiro?tipo=receita&status=pendente');
  });

  it('sem "e mais" quando cabe tudo', async () => {
    await montar(createElement(PainelDeRecebiveis, pronto([receita(1, [[1, '2027-03-20', 100]])])));

    expect(parcelas()).toHaveLength(1);
    expect(container.querySelector('.dashboard-mais')).toBeNull();
  });

  it('nada em aberto: um vazio só, sem faixas nem lista, e o link segue', async () => {
    await montar(createElement(PainelDeRecebiveis, pronto([receita(1, [[1, '2027-03-20', 100, true]])])));

    expect([...container.querySelectorAll('.dashboard-panel-empty')].map(texto))
      .toEqual(['Nenhum recebível em aberto.']);
    expect(container.querySelector('.dashboard-subsecao')).toBeNull();
    expect(faixas()).toHaveLength(0);
    expect(container.querySelector('a')!.getAttribute('href')).toBe('/financeiro?tipo=receita&status=pendente');
  });

  it('só parcelas de R$ 0,00 em aberto: as faixas aparecem, sem barra, e o atraso conta', async () => {
    await montar(createElement(PainelDeRecebiveis, pronto([receita(1, [[1, '2027-03-10', 0], [2, '2027-03-20', 0]])])));

    expect(container.querySelectorAll('.dashboard-panel-empty')).toHaveLength(0);
    expect(larguras()).toEqual(['0%', '0%', '0%', '0%']);
    expect(texto(container.querySelector('.recebiveis-titulo'))).toBe('R$ 0,00 em atraso, em 1 parcela');
    expect(parcelas()).toHaveLength(2);
  });

  it('carregando: esqueleto, sem faixas', async () => {
    await montar(createElement(PainelDeRecebiveis, { ...pronto([]), faixas: null, proximas: null, loading: true }));

    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(texto(container.querySelector('[role="status"]'))).toBe('Carregando os recebíveis');
  });

  it('erro: aviso com tentar de novo', async () => {
    const onTentarDeNovo = vi.fn();
    await montar(createElement(PainelDeRecebiveis, { ...pronto([]), faixas: null, proximas: null, error: 'Falhou.', onTentarDeNovo }));

    expect(texto(container.querySelector('[role="alert"]'))).toContain('Falhou.');
    await act(async () => (container.querySelector('button') as HTMLButtonElement).click());
    expect(onTentarDeNovo).toHaveBeenCalledOnce();
  });
});

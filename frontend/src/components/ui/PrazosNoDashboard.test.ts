import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import type { PrazoDaAgenda } from '../../types/intimacao';
import { prazosEmBreve } from '../../utils/agenda';
import { PainelDePrazosEmBreve, StatDePrazos } from './PrazosNoDashboard';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const HOJE = '2026-12-23';

function prazo(id: string, dataFim: string, extra: Partial<PrazoDaAgenda> = {}): PrazoDaAgenda {
  return {
    id, intimacao_id: `int-${id}`, criado_em: '2026-12-01T12:00:00Z', descricao: null, dias: 5,
    tipo_contagem: 'uteis', data_inicio: '2026-12-01', data_fim: dataFim, status: 'aberto', responsavel: null,
    calendario_confirmado: false,
    intimacao: {
      id: `int-${id}`, numero_processo: null, numero_processo_mascara: `processo-${id}`, sigla_tribunal: 'TJMG',
      nome_orgao: null, tipo_comunicacao: 'Intimação', data_disponibilizacao: '2026-12-01', processos: null,
    },
    ...extra,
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

const itens = () => [...container.querySelectorAll('ul[aria-label="Prazos vencendo em breve"] > li')];

describe('PainelDePrazosEmBreve', () => {
  const pronto = (prazos: PrazoDaAgenda[], truncada = false, fronteira?: string | null) => ({
    resumo: prazosEmBreve(prazos, HOJE, truncada, fronteira), loading: false, error: null, hoje: HOJE, onTentarDeNovo: vi.fn(),
  });

  it('lista vencidos, hoje e semana com a etiqueta da urgência, e leva à intimação', async () => {
    await montar(createElement(PainelDePrazosEmBreve, pronto([
      prazo('v', '2026-12-20', { descricao: 'Réplica' }),
      prazo('h', '2026-12-23'),
      prazo('s', '2026-12-26'),
      prazo('d', '2027-01-15'),
    ])));

    expect(itens()).toHaveLength(3);
    const [vencido, hoje, semana] = itens();
    expect(vencido.querySelector('.dashboard-tag')!.className).toContain('tag-vencimento-vencido');
    expect(vencido.querySelector('.dashboard-tag')!.textContent).toBe('Vencido');
    expect(vencido.querySelector('.dashboard-list-sub')!.textContent).toBe('Vence em 20/12/2026 — Réplica');
    expect(vencido.querySelector('.dashboard-list-title')!.textContent).toBe('processo-v');
    expect(vencido.querySelector('a')!.getAttribute('href')).toBe('/intimacoes?intimacao=int-v');
    expect(hoje.querySelector('.dashboard-tag')!.textContent).toBe('Vence hoje');
    expect(hoje.querySelector('.dashboard-tag')!.className).toContain('tag-vencimento-urgente');
    expect(semana.querySelector('.dashboard-tag')!.className).toContain('tag-vencimento-alerta');
    expect(semana.querySelector('.dashboard-tag')!.textContent).toBe('Vence em 3d');
    expect(container.textContent).toContain('Ver agenda de prazos');
  });

  it('o nome do cliente vira o título; sem intimação visível, o item leva à agenda', async () => {
    await montar(createElement(PainelDePrazosEmBreve, pronto([
      prazo('c', '2026-12-22', {
        intimacao: { ...prazo('c', '2026-12-22').intimacao!, processos: { id: 1, numero_processo: null, clientes: { nome: 'Maria' } } },
      }),
      prazo('x', '2026-12-23', { intimacao: null }),
    ])));

    const [comCliente, semIntimacao] = itens();
    expect(comCliente.querySelector('.dashboard-list-title')!.textContent).toBe('Maria');
    expect(semIntimacao.querySelector('a')!.getAttribute('href')).toBe('/prazos');
    expect(semIntimacao.querySelector('.dashboard-list-title')!.textContent).toBe('Processo sem número');
  });

  it('mostra os primeiros e aponta os outros na agenda', async () => {
    await montar(createElement(PainelDePrazosEmBreve, pronto(
      Array.from({ length: 7 }, (_, i) => prazo(`v${i}`, '2026-12-01')),
    )));

    expect(itens()).toHaveLength(5);
    const link = [...container.querySelectorAll('a')].at(-1)!;
    expect(link.textContent).toBe('Ver 2 outros na agenda');
    expect(link.getAttribute('href')).toBe('/agenda');
  });

  it('agenda cortada dentro da semana: não diz quantos faltam', async () => {
    await montar(createElement(PainelDePrazosEmBreve, pronto([prazo('a', '2026-12-22'), prazo('b', '2026-12-24')], true, '2026-12-24')));

    expect([...container.querySelectorAll('a')].at(-1)!.textContent).toBe('Ver os outros na agenda');
  });

  it('nada vencendo: diz que não há', async () => {
    await montar(createElement(PainelDePrazosEmBreve, pronto([prazo('d', '2027-02-01')])));

    expect(itens()).toHaveLength(0);
    expect(container.textContent).toContain('Nenhum prazo vencido ou vencendo nos próximos 7 dias.');
  });

  it('erro: avisa no painel e tenta de novo', async () => {
    const onTentarDeNovo = vi.fn();
    await montar(createElement(PainelDePrazosEmBreve, {
      resumo: null, loading: false, error: 'Não foi possível carregar os prazos.', hoje: HOJE, onTentarDeNovo,
    }));

    expect(container.querySelector('[role="alert"]')!.textContent).toContain('Não foi possível carregar os prazos.');
    act(() => container.querySelector<HTMLButtonElement>('button.btn-repetir')!.click());
    expect(onTentarDeNovo).toHaveBeenCalledTimes(1);
  });

  it('carregando: esqueleto anunciado', async () => {
    await montar(createElement(PainelDePrazosEmBreve, { resumo: null, loading: true, error: null, hoje: HOJE, onTentarDeNovo: vi.fn() }));

    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(container.querySelector('[role="status"]')!.textContent).toBe('Carregando prazos');
  });
});

describe('StatDePrazos', () => {
  const valor = () => container.querySelector('.stat-value')!;
  const indicador = () => container.querySelector('.stat-indicator')!.textContent;

  it('conta vencidos e os de até 7 dias; o vencido em destaque quando há algum', async () => {
    await montar(createElement(StatDePrazos, {
      resumo: prazosEmBreve([prazo('v', '2026-12-20'), prazo('h', '2026-12-23'), prazo('s', '2026-12-30'), prazo('d', '2026-12-31')], HOJE),
      loading: false, error: null,
    }));

    expect(valor().textContent).toBe('3');
    expect(indicador()).toBe('1 vencido · 2 em 7 dias');
    expect(container.querySelector('.stat-destaque')!.textContent).toBe('1 vencido');
  });

  it('nada vencendo: zero, sem destaque', async () => {
    await montar(createElement(StatDePrazos, { resumo: prazosEmBreve([], HOJE), loading: false, error: null }));

    expect(valor().textContent).toBe('0');
    expect(indicador()).toBe('0 vencidos · 0 em 7 dias');
    expect(container.querySelector('.stat-destaque')).toBeNull();
  });

  it('agenda cortada dentro da semana: contagem com "+"', async () => {
    await montar(createElement(StatDePrazos, {
      resumo: prazosEmBreve([prazo('v', '2026-12-20'), prazo('s', '2026-12-24')], HOJE, true, '2026-12-24'),
      loading: false, error: null,
    }));

    expect(valor().textContent).toBe('2+');
    expect(indicador()).toBe('1 vencido · 1+ em 7 dias');
  });

  it('erro: sem número, com o aviso', async () => {
    await montar(createElement(StatDePrazos, { resumo: null, loading: false, error: 'Não foi possível carregar os prazos.' }));

    expect(valor().textContent).toBe('—');
    expect(indicador()).toBe('Não foi possível carregar os prazos.');
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import type { PaginaDePrazos, PrazoDaAgenda } from '../types/intimacao';
import type { DashboardResumo } from '../services/dashboard';

const { listar, useDashboard } = vi.hoisted(() => ({ listar: vi.fn(), useDashboard: vi.fn() }));
vi.mock('../services/prazos', () => ({ prazosService: { listar } }));
vi.mock('../hooks/useDashboard', () => ({ useDashboard }));
vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ user: { nome: 'Teste' } }) }));
vi.mock('../hooks/useCoresTema', () => ({ useCoresTema: () => new Proxy({}, { get: () => '#000' }) }));
vi.mock('../components/layout/Layout', () => ({ Layout: ({ children }: { children: ReactNode }) => children }));
vi.mock('../components/ui/GoogleCalendarWidget', () => ({ GoogleCalendarWidget: () => null }));
// Os gráficos não importam aqui; em jsdom, sem tamanho, só avisariam.
vi.mock('recharts', () => {
  const Passa = ({ children }: { children?: ReactNode }) => children ?? null;
  return Object.fromEntries(
    ['AreaChart', 'Area', 'XAxis', 'YAxis', 'CartesianGrid', 'Tooltip', 'ResponsiveContainer', 'PieChart', 'Pie', 'Cell', 'Legend']
      .map(nome => [nome, Passa]),
  );
});

import { Dashboard } from './Dashboard';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const resumo: DashboardResumo = {
  totalClientes: 3, processosAtivos: 2, processosEncerrados: 0, processosArquivados: 0, totalProcessos: 2,
  valorAReceber: 1500,
  parcelasVencendo: [{
    id: 1, valor_parcela: 500, data_vencimento: '2027-01-10',
    financeiro: { tipo: 'receita', descricao: 'Honorários', processos: { nome_partes: 'A x B', clientes: { nome: 'Cliente da parcela' } } },
  }],
  totalParcelasVencendo: 1,
  financeiroPorMes: [],
};

function prazo(id: string, dataFim: string): PrazoDaAgenda {
  return {
    id, intimacao_id: `int-${id}`, criado_em: '2026-12-01T12:00:00Z', descricao: null, dias: 5, tipo_contagem: 'uteis',
    data_inicio: '2026-12-01', data_fim: dataFim, status: 'aberto', responsavel: null, calendario_confirmado: false,
    intimacao: {
      id: `int-${id}`, numero_processo: null, numero_processo_mascara: `processo-${id}`, sigla_tribunal: 'TJMG',
      nome_orgao: null, tipo_comunicacao: 'Intimação', data_disponibilizacao: '2026-12-01', processos: null,
    },
  };
}

const pagina = (dados: PrazoDaAgenda[], temMais = false): PaginaDePrazos => ({ dados, pagina: 1, porPagina: 100, temMais });

let container: HTMLDivElement;
let root: Root | null = null;

async function montar() {
  container = document.createElement('div');
  document.body.append(container);
  const montado = createRoot(container);
  root = montado;
  await act(async () => montado.render(createElement(MemoryRouter, null, createElement(Dashboard))));
}

const statDePrazos = () => [...container.querySelectorAll('.stat-card')]
  .find(c => c.querySelector('.stat-label')?.textContent === 'Prazos vencendo')!;
const itensDePrazo = () => [...container.querySelectorAll('ul[aria-label="Prazos vencendo em breve"] > li')];

describe('Dashboard: card de prazos', () => {
  beforeEach(() => {
    listar.mockReset();
    useDashboard.mockReturnValue({ resumo, loading: false, error: null, refresh: vi.fn() });
    // 02h30 UTC do dia 31 ainda é dia 30 em São Paulo. Só o Date é falso: as
    // promessas e o act seguem com os timers reais.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-31T02:30:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    const montado = root;
    root = null;
    if (montado) act(() => montado.unmount());
    container.remove();
  });

  it('lê os abertos da agenda e conta pelo hoje de São Paulo, não pelo dia em UTC', async () => {
    listar.mockResolvedValue(pagina([prazo('ontem', '2026-12-29'), prazo('hoje', '2026-12-30'), prazo('amanha', '2026-12-31')]));

    await montar();

    expect(listar).toHaveBeenCalledWith(1, 100, 'aberto');
    expect(statDePrazos().querySelector('.stat-value')!.textContent).toBe('3');
    expect(statDePrazos().querySelector('.stat-indicator')!.textContent).toBe('1 vencido · 2 em 7 dias →');
    const tags = itensDePrazo().map(li => li.querySelector('.dashboard-tag')!.textContent);
    // Em UTC já seria dia 31: o de 30 estaria vencido e o de 31 venceria hoje.
    expect(tags).toEqual(['Vencido', 'Vence hoje', 'Vence amanhã']);
  });

  it('mantém o resto do dashboard: os quatro stats de antes, mais o de prazos, e as parcelas', async () => {
    listar.mockResolvedValue(pagina([]));

    await montar();

    const rotulos = [...container.querySelectorAll('.stat-label')].map(l => l.textContent);
    expect(rotulos).toEqual(['Clientes', 'Processos ativos', 'Parcelas vencendo', 'Valor a receber', 'Prazos vencendo']);
    expect(container.textContent).toContain('Parcelas vencendo em breve');
    expect(container.textContent).toContain('Cliente da parcela');
    expect(container.textContent).toContain('Nenhum prazo vencido ou vencendo nos próximos 7 dias.');
  });

  it('parcela que vence hoje diz "Vence hoje", não "Vence em 0d"', async () => {
    vi.setSystemTime(new Date('2026-12-30T15:00:00Z'));
    useDashboard.mockReturnValue({
      resumo: { ...resumo, parcelasVencendo: [{ ...resumo.parcelasVencendo[0], data_vencimento: '2026-12-30' }] },
      loading: false, error: null, refresh: vi.fn(),
    });
    listar.mockResolvedValue(pagina([]));

    await montar();

    const parcela = [...container.querySelectorAll('.dashboard-list-item')].find(li => li.textContent?.includes('Cliente da parcela'))!;
    expect(parcela.querySelector('.dashboard-tag')!.textContent).toBe('Vence hoje');
    expect(parcela.querySelector('.dashboard-tag')!.className).toContain('tag-vencimento-urgente');
  });

  it('erro na agenda fica no card de prazos; as parcelas seguem na tela', async () => {
    const erroDoConsole = vi.spyOn(console, 'error').mockImplementation(() => {});
    listar.mockRejectedValue(new Error('rede'));

    await montar();
    erroDoConsole.mockRestore();

    expect(statDePrazos().querySelector('.stat-value')!.textContent).toBe('—');
    expect(container.querySelector('[role="alert"]')!.textContent).toContain('Não foi possível carregar os prazos.');
    expect(container.textContent).toContain('Cliente da parcela');

    listar.mockResolvedValue(pagina([prazo('hoje', '2026-12-30')]));
    await act(async () => { container.querySelector<HTMLButtonElement>('button.btn-repetir')!.click(); });

    expect(itensDePrazo()).toHaveLength(1);
  });
});

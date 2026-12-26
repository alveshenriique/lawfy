import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import type { PaginaDePrazos, PrazoDaAgenda } from '../types/intimacao';
import type { DashboardResumo } from '../services/dashboard';
import type { Financeiro } from '../types/financeiro';
import type { Cliente } from '../types/cliente';
import type { Compromisso } from '../types/compromisso';

const { listar, useDashboard, getFinanceiros, getClientes, listarCompromissos } = vi.hoisted(() => ({
  listar: vi.fn(), useDashboard: vi.fn(), getFinanceiros: vi.fn(), getClientes: vi.fn(), listarCompromissos: vi.fn(),
}));
vi.mock('../services/prazos', () => ({ prazosService: { listar } }));
vi.mock('../services/financeiro', () => ({ financeiroService: { getAll: getFinanceiros } }));
vi.mock('../services/clientes', () => ({ clientesService: { getAll: getClientes } }));
vi.mock('../services/compromissos', () => ({ compromissosService: { listar: listarCompromissos } }));
vi.mock('../hooks/useDashboard', () => ({ useDashboard }));
vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ user: { nome: 'Helena Andrade' } }) }));
vi.mock('../components/layout/Layout', () => ({ Layout: ({ children }: { children: ReactNode }) => children }));

import { Dashboard } from './Dashboard';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const resumo: DashboardResumo = { processosAtivos: 2, totalProcessos: 3 };

// Hoje em São Paulo é 30/12/2026 (o relógio está em 31/12 02h30 UTC).
const financeiros: Financeiro[] = [{
  id: 1, processo_id: 1, tipo: 'receita', valor_total: 0, descricao: 'Honorários', status: 'pendente', user_id: 'u',
  parcelas: [
    { id: 1, financeiro_id: 1, valor_parcela: 3150, data_vencimento: '2026-12-29', data_pagamento: null, pago: false, user_id: 'u' },
    { id: 2, financeiro_id: 1, valor_parcela: 1500, data_vencimento: '2026-12-30', data_pagamento: null, pago: false, user_id: 'u' },
    { id: 3, financeiro_id: 1, valor_parcela: 600.5, data_vencimento: '2027-01-20', data_pagamento: null, pago: false, user_id: 'u' },
  ],
}];

const cliente = (id: number, criado_em: string): Cliente => ({ id, nome: `Cliente ${id}`, cpf_cnpj: '', criado_em, user_id: 'u' });
const clientes = [
  cliente(1, '2026-12-05T12:00:00Z'),
  // 22h30 de 30/11 em São Paulo: é de novembro, mesmo já sendo dezembro em UTC.
  cliente(2, '2026-12-01T01:30:00Z'),
  cliente(3, '2026-10-10T12:00:00Z'),
];

const compromisso = (id: string, tipo: Compromisso['tipo'], data = '2026-12-30'): Compromisso => ({
  id, tipo, titulo: id, data, horaInicio: null, horaFim: null, local: null, descricao: null,
  processoId: null, clienteId: null, lembreteDias: null, criadoEm: null,
});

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

const stat = (rotulo: string) => [...container.querySelectorAll('.stat-card')]
  .find(c => c.querySelector('.stat-label')?.textContent === rotulo)!;
const valorDo = (rotulo: string) => stat(rotulo).querySelector('.stat-value')!.textContent;
const sublinhaDo = (rotulo: string) => stat(rotulo).querySelector('.stat-indicator')!.textContent;
const itensDePrazo = () => [...container.querySelectorAll('ul[aria-label="Prazos vencendo em breve"] > li')];
const subtitulo = () => container.querySelector('.page-subtitle')!.textContent;

describe('Dashboard', () => {
  beforeEach(() => {
    listar.mockReset();
    useDashboard.mockReturnValue({ resumo, loading: false, error: null, refresh: vi.fn() });
    getFinanceiros.mockResolvedValue(financeiros);
    getClientes.mockResolvedValue(clientes);
    listarCompromissos.mockResolvedValue([compromisso('a', 'audiencia'), compromisso('r', 'reuniao')]);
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

  it('saúda pelo primeiro nome e pela hora de São Paulo, com a data e o resumo de hoje', async () => {
    listar.mockResolvedValue(pagina([prazo('ontem', '2026-12-29'), prazo('hoje', '2026-12-30'), prazo('amanha', '2026-12-31')]));

    await montar();

    expect(container.querySelector('.page-title')!.textContent).toBe('Boa noite, Helena');
    // Os do mês: o calendário da agenda marca o mês; o resumo conta só os de hoje.
    expect(listarCompromissos).toHaveBeenCalledWith('2026-12-01', '2026-12-31');
    expect(subtitulo()).toBe('Quarta-feira, 30 de dezembro de 2026 · 1 prazo, 1 audiência e 1 parcela hoje.');
  });

  it('as cinco estatísticas, na ordem, com número e sublinha', async () => {
    listar.mockResolvedValue(pagina([prazo('ontem', '2026-12-29'), prazo('hoje', '2026-12-30'), prazo('amanha', '2026-12-31')]));

    await montar();

    const rotulos = [...container.querySelectorAll('.stat-label')].map(l => l.textContent);
    expect(rotulos).toEqual(['Prazos vencendo', 'Parcelas vencendo', 'Valor a receber', 'Processos ativos', 'Clientes']);
    expect([valorDo('Prazos vencendo'), sublinhaDo('Prazos vencendo')]).toEqual(['3', '1 vencido · 2 em 7 dias']);
    // A de ontem está em atraso, fora das vencendo; a de hoje e a de 20/01 entram.
    expect([valorDo('Parcelas vencendo'), sublinhaDo('Parcelas vencendo')]).toEqual(['2', 'Próximos 30 dias']);
    expect([valorDo('Valor a receber'), sublinhaDo('Valor a receber')])
      .toEqual(['R$\u00a05.250,50', 'R$\u00a03.150,00 em atraso']);
    expect([valorDo('Processos ativos'), sublinhaDo('Processos ativos')]).toEqual(['2', '3 no total']);
    expect([valorDo('Clientes'), sublinhaDo('Clientes')]).toEqual(['3', '1 novo em dezembro']);
  });

  it('lê os abertos da agenda e conta pelo hoje de São Paulo, não pelo dia em UTC', async () => {
    listar.mockResolvedValue(pagina([prazo('ontem', '2026-12-29'), prazo('hoje', '2026-12-30'), prazo('amanha', '2026-12-31')]));

    await montar();

    expect(listar).toHaveBeenCalledWith(1, 100, 'aberto');
    const tags = itensDePrazo().map(li => li.querySelector('.dashboard-tag')!.textContent);
    // Em UTC já seria dia 31: o de 30 estaria vencido e o de 31 venceria hoje.
    expect(tags).toEqual(['Vencido', 'Vence hoje', 'Vence amanhã']);
  });

  it('abaixo das estatísticas, os prazos vencendo à esquerda e a carga de prazos à direita', async () => {
    listar.mockResolvedValue(pagina([]));

    await montar();

    const colunas = [...container.querySelectorAll('.dashboard-grade')[0].querySelectorAll(':scope > .dashboard-coluna')];
    expect(colunas.map(c => c.querySelector('.dashboard-section-label')!.textContent)).toEqual(['Prazos vencendo em breve', 'Carga de prazos']);
    // Cada painel é uma seção com o título ligado.
    const secoes = [...container.querySelectorAll('section[aria-labelledby]')];
    expect(secoes.map(c => document.getElementById(c.getAttribute('aria-labelledby')!)?.textContent)).toEqual([
      'Prazos vencendo em breve', 'Carga de prazos', 'Recebíveis', 'Recebido nos últimos 6 meses', 'Agenda',
    ]);
    expect(colunas[0].classList.contains('dashboard-coluna-larga')).toBe(true);
    expect(container.textContent).toContain('Nenhum prazo vencido ou vencendo nos próximos 7 dias.');
  });

  it('a carga usa os mesmos abertos da agenda, com o hoje de São Paulo e o corte', async () => {
    // Hoje em São Paulo é quarta, 30/12: a semana atual começa na segunda, 28/12.
    // Em UTC já seria 31/12, na mesma semana; a de 04/01 é a seguinte.
    listar.mockResolvedValue(pagina([prazo('dez', '2026-12-28'), prazo('jan3', '2027-01-03'), prazo('jan4', '2027-01-04')], true));

    await montar();

    const semanas = [...container.querySelectorAll('ol[aria-label="Prazos abertos por semana"] > li')];
    expect(semanas.map(li => li.querySelector('.carga-data')!.textContent).slice(0, 2)).toEqual(['28/12', '04/01']);
    // A fronteira é 04/01: a semana dela e as seguintes podem ter mais.
    expect(semanas.map(li => li.querySelector('.carga-numero')!.textContent)).toEqual(['2', '1+', '0+', '0+', '0+', '0+']);
    // A de 28/12 é a maior carregada, mas as seguintes podem ter mais: não afirma o pico.
    expect(container.querySelector('.carga-titulo')!.textContent).toBe('2 prazos na semana de 28 de dezembro, a maior até onde a agenda mostra');
  });

  it('a semana atual é a do hoje de São Paulo mesmo quando em UTC já é outra semana', async () => {
    // Domingo, 03/01/2027, 23h30 em São Paulo; em UTC já é segunda, 04/01, 02h30.
    vi.setSystemTime(new Date('2027-01-04T02:30:00Z'));
    listar.mockResolvedValue(pagina([prazo('dom', '2027-01-03'), prazo('seg', '2027-01-04')]));

    await montar();

    const semanas = [...container.querySelectorAll('ol[aria-label="Prazos abertos por semana"] > li')];
    // Em UTC, a semana atual seria a de 04/01, e o prazo de domingo ficaria fora.
    expect(semanas[0].querySelector('.carga-data')!.textContent).toBe('28/12');
    expect(semanas[0].querySelector('.carga-anotacao-atual')).not.toBeNull();
    expect(semanas.slice(0, 2).map(li => li.querySelector('.carga-numero')!.textContent)).toEqual(['1', '1']);
  });

  it('erro na agenda fica no card e no painel de prazos; o resto segue, sem o resumo do dia', async () => {
    const erroDoConsole = vi.spyOn(console, 'error').mockImplementation(() => {});
    listar.mockRejectedValue(new Error('rede'));

    await montar();
    erroDoConsole.mockRestore();

    expect(valorDo('Prazos vencendo')).toBe('—');
    expect(container.querySelector('[role="alert"]')!.textContent).toContain('Não foi possível carregar os prazos.');
    expect(valorDo('Parcelas vencendo')).toBe('2');
    // Sem os prazos, a contagem de hoje mentiria: fica só a data.
    expect(subtitulo()).toBe('Quarta-feira, 30 de dezembro de 2026');

    listar.mockResolvedValue(pagina([prazo('hoje', '2026-12-30')]));
    await act(async () => { container.querySelector<HTMLButtonElement>('button.btn-repetir')!.click(); });

    expect(itensDePrazo()).toHaveLength(1);
    expect(subtitulo()).toBe('Quarta-feira, 30 de dezembro de 2026 · 1 prazo, 1 audiência e 1 parcela hoje.');
  });

  it('recebíveis: abaixo, na coluna larga, as faixas somam o valor a receber do card', async () => {
    listar.mockResolvedValue(pagina([]));

    await montar();

    const grades = [...container.querySelectorAll('.dashboard-grade')];
    const coluna = grades[1].querySelector('.dashboard-coluna')!;
    expect(coluna.classList.contains('dashboard-coluna-larga')).toBe(true);
    expect(coluna.querySelector('.dashboard-section-label')!.textContent).toBe('Recebíveis');

    // Hoje é 30/12 em São Paulo: 29/12 em atraso, 30/12 (hoje) e 20/01 até 30 dias.
    const faixas = [...container.querySelectorAll('ul[aria-label="Recebíveis por vencimento"] > li')]
      .map(li => li.querySelector('.recebiveis-centavos')!.textContent!.replace(/\u00a0/g, ' '));
    expect(faixas).toEqual(['R$ 3.150,00', 'R$ 2.100,50', 'R$ 0,00', 'R$ 0,00']);
    expect(valorDo('Valor a receber')).toMatch(/^R\$\s5\.250,50$/);

    const tags = [...container.querySelectorAll('section[aria-labelledby="titulo-recebiveis"] .dashboard-list-item .dashboard-tag')].map(t => t.textContent);
    expect(tags).toEqual(['Em atraso', 'Vence hoje', 'Vence em 21d']);
  });

  it('dado velho com data inválida não derruba o dashboard: parcela, prazo e compromisso', async () => {
    getFinanceiros.mockResolvedValue([{
      ...financeiros[0],
      parcelas: [...financeiros[0].parcelas!, { ...financeiros[0].parcelas![0], id: 9, valor_parcela: 100, data_vencimento: '20266-01-10' }],
    }]);
    listar.mockResolvedValue(pagina([prazo('hoje', '2026-12-30'), prazo('ruim', '0202-01-10 BC')]));
    listarCompromissos.mockResolvedValue([compromisso('a', 'audiencia'), compromisso('ruim', 'reuniao', '-infinity')]);

    await montar();

    // A parcela segue no total e na lista, com a etiqueta neutra.
    expect(valorDo('Valor a receber')).toMatch(/^R\$\s5\.350,50$/);
    expect([...container.querySelectorAll('section[aria-labelledby="titulo-recebiveis"] .dashboard-list-item .dashboard-tag')].map(t => t.textContent)).toContain('Data inválida');
    // Prazo e compromisso sem dia ficam fora da agenda.
    expect([...container.querySelectorAll('.agenda-hoje-item .dashboard-list-title')].map(t => t.textContent))
      .toEqual(['Prazo do processo processo-hoje', 'a']);
  });

  it('agenda: à direita dos recebíveis, com o mês e os itens de hoje pelo dia de São Paulo', async () => {
    // 23h30 de 30/12 em São Paulo; em UTC já é 31/12. A audiência de 31/12 é amanhã.
    listarCompromissos.mockResolvedValue([
      compromisso('a', 'audiencia'), compromisso('r', 'reuniao'), compromisso('amanha', 'audiencia', '2026-12-31'),
    ]);
    listar.mockResolvedValue(pagina([prazo('hoje', '2026-12-30')]));

    await montar();

    const coluna = container.querySelectorAll('.dashboard-grade')[1].querySelectorAll(':scope > .dashboard-coluna')[1];
    expect(coluna.querySelector('.dashboard-section-label')!.textContent).toBe('Agenda');
    const diaMarcado = (dia: number) => coluna.querySelectorAll('.mini-cal-dia')[dia - 1].querySelectorAll('.mini-cal-marca').length;
    expect([diaMarcado(30), diaMarcado(31), diaMarcado(29)]).toEqual([2, 1, 0]);
    expect(coluna.querySelector('[aria-current="date"]')!.getAttribute('href')).toBe('/agenda?dia=2026-12-30');
    expect([...coluna.querySelectorAll('.agenda-hoje-item .dashboard-list-title')].map(t => t.textContent))
      .toEqual(['Prazo do processo processo-hoje', 'a', 'r']);
    // O resumo do dia também conta só a audiência de hoje.
    expect(subtitulo()).toBe('Quarta-feira, 30 de dezembro de 2026 · 1 prazo, 1 audiência e 1 parcela hoje.');
  });

  it('agenda: prazos cortados com a fronteira depois de hoje, o dia está completo e o mês não', async () => {
    // Hoje é 30/12; o último prazo entregue vence em 31/12: em 31/12 pode haver mais.
    listar.mockResolvedValue(pagina([prazo('hoje', '2026-12-30'), prazo('fim', '2026-12-31')], true));

    await montar();

    const painel = container.querySelectorAll('.dashboard-grade')[1].querySelectorAll(':scope > .dashboard-coluna')[1];
    const ressalvas = [...painel.querySelectorAll('.mini-cal-ressalva')].map(p => p.closest('.mini-cal') !== null);
    // Só a do mês: hoje está antes da fronteira.
    expect(ressalvas).toEqual([true]);
    const dia31 = painel.querySelectorAll('.mini-cal-dia')[30];
    expect(dia31.getAttribute('aria-label')).toContain('pode haver prazos além dos que a agenda mostra');
  });

  it('agenda: erro nas duas fontes vira um aviso só no painel, e o tentar de novo refaz as duas', async () => {
    const erroDoConsole = vi.spyOn(console, 'error').mockImplementation(() => {});
    listar.mockRejectedValue(new Error('rede'));
    listarCompromissos.mockRejectedValue(new Error('rede'));

    await montar();

    const painel = container.querySelectorAll('.dashboard-grade')[1].querySelectorAll(':scope > .dashboard-coluna')[1];
    expect([...painel.querySelectorAll('[role="alert"]')].map(a => a.firstChild!.textContent))
      .toEqual(['Não foi possível carregar os prazos nem os compromissos.']);

    listar.mockResolvedValue(pagina([]));
    listarCompromissos.mockResolvedValue([]);
    await act(async () => { painel.querySelector<HTMLButtonElement>('button.btn-repetir')!.click(); });
    erroDoConsole.mockRestore();

    expect(painel.querySelector('[role="alert"]')).toBeNull();
    expect(painel.querySelector('.agenda-hoje-item')).toBeNull();
    expect([...painel.querySelectorAll('.dashboard-panel-empty')].map(p => p.textContent))
      .toEqual(['Nenhum prazo aberto ou compromisso em dezembro.', 'Nada para hoje.']);
  });

  it('recebido nos últimos 6 meses: linha inteira abaixo, pelo mês de pagamento até o de hoje em São Paulo', async () => {
    listar.mockResolvedValue(pagina([]));
    const paga = (id: number, valor: number, data_pagamento: string) => ({
      id, financeiro_id: 2, valor_parcela: valor, data_vencimento: '2026-06-10', data_pagamento, pago: true, user_id: 'u',
    });
    getFinanceiros.mockResolvedValue([...financeiros, {
      id: 2, processo_id: 1, tipo: 'receita', valor_total: 0, descricao: 'Honorários', status: 'pendente', user_id: 'u',
      // 30/12 é o hoje de São Paulo; junho já saiu da janela de julho a dezembro.
      parcelas: [paga(10, 1200, '2026-12-30'), paga(11, 800.25, '2026-09-02'), paga(12, 5000, '2026-06-30')],
    }]);

    await montar();

    // Na coluna do dinheiro, logo abaixo dos recebíveis; a agenda fica na outra.
    const secao = container.querySelector('section[aria-labelledby="titulo-recebidos"]')!;
    const coluna = secao.parentElement!;
    expect(coluna.classList.contains('dashboard-coluna-larga')).toBe(true);
    expect([...coluna.children].map(c => c.getAttribute('aria-labelledby'))).toEqual(['titulo-recebiveis', 'titulo-recebidos']);
    expect(coluna.parentElement!.classList.contains('dashboard-grade-natural')).toBe(true);
    expect(coluna.nextElementSibling!.getAttribute('aria-labelledby')).toBe('titulo-agenda');
    expect(secao.querySelector('.dashboard-section-label')!.textContent).toBe('Recebido nos últimos 6 meses');
    expect(secao.querySelector('.recebiveis-titulo')!.textContent!.replace(/\u00a0/g, ' ')).toBe('R$ 2.000,25 recebidos');
    expect(secao.querySelectorAll('.historico-ponto')).toHaveLength(6);
  });

  it('erro no financeiro: os dois cards dele mostram o aviso', async () => {
    const erroDoConsole = vi.spyOn(console, 'error').mockImplementation(() => {});
    getFinanceiros.mockRejectedValue(new Error('rede'));
    listar.mockResolvedValue(pagina([]));

    await montar();
    erroDoConsole.mockRestore();

    expect([valorDo('Parcelas vencendo'), sublinhaDo('Parcelas vencendo')]).toEqual(['—', 'Não foi possível carregar o financeiro.']);
    expect(valorDo('Valor a receber')).toBe('—');
    expect(valorDo('Clientes')).toBe('3');
    // Os painéis de recebíveis e do histórico avisam cada um, e deixam tentar de novo.
    expect(container.querySelector('ul[aria-label="Recebíveis por vencimento"]')).toBeNull();
    expect(container.querySelector('section[aria-labelledby="titulo-recebidos"] [role="alert"]')!.textContent).toContain('Não foi possível carregar o financeiro.');
    getFinanceiros.mockResolvedValue(financeiros);
    await act(async () => { container.querySelectorAll('.dashboard-grade')[1].querySelector<HTMLButtonElement>('button.btn-repetir')!.click(); });
    expect(container.querySelectorAll('ul[aria-label="Recebíveis por vencimento"] > li')).toHaveLength(4);
    // O mesmo refresh: o histórico volta junto.
    expect(container.querySelector('section[aria-labelledby="titulo-recebidos"] [role="alert"]')).toBeNull();
  });
});

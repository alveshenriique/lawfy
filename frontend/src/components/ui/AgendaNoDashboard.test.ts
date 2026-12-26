import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import type { Compromisso } from '../../types/compromisso';
import type { PrazoDaAgenda } from '../../types/intimacao';
import { casasDoMes, itensDeHoje } from '../../utils/agendaNoDashboard';
import { itensDaAgenda } from '../../utils/calendario';
import { PainelDaAgenda } from './AgendaNoDashboard';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const HOJE = '2026-12-16';
const MES = '2026-12';

function prazo(id: string, dataFim: string, descricao: string | null = null): PrazoDaAgenda {
  return {
    id, intimacao_id: `int-${id}`, criado_em: '2026-12-01T12:00:00Z', descricao, dias: 5, tipo_contagem: 'uteis',
    data_inicio: '2026-12-01', data_fim: dataFim, status: 'aberto', responsavel: null, calendario_confirmado: false,
    intimacao: {
      id: `int-${id}`, numero_processo: null, numero_processo_mascara: `processo-${id}`, sigla_tribunal: 'TJMG',
      nome_orgao: null, tipo_comunicacao: 'Intimação', data_disponibilizacao: '2026-12-01',
      processos: { id: 1, numero_processo: null, clientes: { id: 1, nome: 'Maria Souza' } },
    } as PrazoDaAgenda['intimacao'],
  };
}

function compromisso(id: string, data: string, titulo: string, extra: Partial<Compromisso> = {}): Compromisso {
  return {
    id, tipo: 'audiencia', titulo, data, horaInicio: null, horaFim: null, local: null, descricao: null,
    processoId: null, clienteId: null, lembreteDias: null, criadoEm: null, ...extra,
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

function pronto(prazos: PrazoDaAgenda[], compromissos: Compromisso[], completo = true) {
  const itens = itensDaAgenda(prazos, compromissos, HOJE);
  return {
    mes: MES, hoje: HOJE, casas: casasDoMes(MES, itens, HOJE, false, null), deHoje: itensDeHoje(itens, HOJE),
    mesCompleto: completo, hojeCompleto: completo, loading: false, error: null, onTentarDeNovo: vi.fn(),
  };
}
const dia = (n: number) => container.querySelectorAll<HTMLAnchorElement>('.mini-cal-dia')[n - 1];
const itensDeHojeNaTela = () => [...container.querySelectorAll('.agenda-hoje-item')];

describe('PainelDaAgenda', () => {
  it('o mês com os dias marcados, hoje destacado, feriado discreto, e cada dia leva à Agenda nele', async () => {
    await montar(createElement(PainelDaAgenda, pronto(
      [prazo('v', '2026-12-05'), prazo('f', '2026-12-21')],
      [compromisso('c', '2026-12-21', 'Audiência')],
    )));

    expect(container.querySelector('.mini-cal-titulo')!.textContent).toBe('Dezembro de 2026');
    expect(container.querySelectorAll('.mini-cal-dia')).toHaveLength(31);
    expect(dia(5).querySelectorAll('.mini-cal-marca-prazo-urgente')).toHaveLength(1);
    expect([...dia(21).querySelectorAll('.mini-cal-marca')].map(m => m.className)).toEqual([
      'mini-cal-marca mini-cal-marca-prazo', 'mini-cal-marca mini-cal-marca-compromisso',
    ]);
    expect(dia(20).querySelector('.mini-cal-marca')).toBeNull();
    expect(dia(16).getAttribute('aria-current')).toBe('date');
    expect(container.querySelectorAll('[aria-current="date"]')).toHaveLength(1);
    expect(dia(25).querySelector('.mini-cal-feriado-feriado')).not.toBeNull();
    expect(dia(25).getAttribute('aria-label')).toBe('sexta-feira, 25 de dezembro, feriado: Natal, sem itens');
    expect(dia(21).getAttribute('href')).toBe('/agenda?dia=2026-12-21');
  });

  it('a legenda só fala dos feriados e pontos facultativos que o mês tem', async () => {
    const legenda = () => [...container.querySelectorAll('.mini-cal-legenda > span')].map(e => e.textContent!.trim());
    const noMes = (mes: string) => ({ ...pronto([], []), mes, casas: casasDoMes(mes, [], HOJE, false, null) });
    const PRAZO_E_COMPROMISSO = ['Prazo (vencido ou de hoje em vermelho)', 'Compromisso'];
    // Um mês por montagem, desmontando a anterior.
    const remontar = async (mes: string) => {
      const anterior = root!;
      act(() => anterior.unmount());
      container.remove();
      await montar(createElement(PainelDaAgenda, noMes(mes)));
    };

    await montar(createElement(PainelDaAgenda, pronto([], [])));
    expect(legenda()).toEqual([...PRAZO_E_COMPROMISSO, 'Feriado']);

    // Fevereiro de 2027: o Carnaval, ponto facultativo, sem feriado.
    await remontar('2027-02');
    expect(legenda()).toEqual([...PRAZO_E_COMPROMISSO, 'Ponto facultativo']);
    expect(container.querySelector('.mini-cal-legenda .mini-cal-feriado-facultativo')).not.toBeNull();

    // Agosto de 2027: nenhum dos dois.
    await remontar('2027-08');
    expect(legenda()).toEqual(PRAZO_E_COMPROMISSO);
  });

  it('hoje: prazo e compromissos na ordem da agenda, com a hora quando há', async () => {
    await montar(createElement(PainelDaAgenda, pronto(
      [prazo('p', HOJE, 'Réplica')],
      [
        compromisso('tarde', HOJE, 'Audiência de instrução', { horaInicio: '14:00', horaFim: '15:30', local: 'Fórum' }),
        compromisso('sem-hora', HOJE, 'Reunião', { tipo: 'reuniao' }),
        compromisso('amanha', '2026-12-17', 'Amanhã', { horaInicio: '08:00' }),
      ],
    )));

    expect(itensDeHojeNaTela().map(li => [
      li.querySelector('.agenda-hoje-hora')!.textContent,
      li.querySelector('.dashboard-list-title')!.textContent,
      li.querySelector('.dashboard-list-sub')!.textContent,
      li.querySelector('.dashboard-tag')?.textContent ?? null,
    ])).toEqual([
      ['', 'Réplica', 'Prazo · Maria Souza', null],
      ['', 'Reunião', 'Reunião', null],
      ['14:00', 'Audiência de instrução', 'Audiência · até 15:30 · Fórum', null],
    ]);
    expect(itensDeHojeNaTela().map(a => a.getAttribute('href'))).toEqual([
      '/intimacoes?intimacao=int-p', '/agenda?dia=2026-12-16', '/agenda?dia=2026-12-16',
    ]);
    expect(container.querySelector('.dashboard-mais')).toBeNull();
  });

  it('mais de 6 hoje: mostra 6 e "e mais N"', async () => {
    const muitos = Array.from({ length: 8 }, (_, i) => compromisso(`c${i}`, HOJE, `C${i}`, { horaInicio: `0${i}:00` }));
    await montar(createElement(PainelDaAgenda, pronto([], muitos)));

    expect(itensDeHojeNaTela()).toHaveLength(6);
    expect(container.querySelector('.dashboard-mais')!.textContent).toBe('e mais 2 itens hoje');
    expect(container.querySelector('.dashboard-mais a')!.getAttribute('href')).toBe('/agenda?dia=2026-12-16');
  });

  it('nada no mês nem hoje: os dois vazios', async () => {
    await montar(createElement(PainelDaAgenda, pronto([], [compromisso('nov', '2026-11-30', 'Fora')])));

    expect([...container.querySelectorAll('.dashboard-panel-empty')].map(p => p.textContent))
      .toEqual(['Nenhum prazo aberto ou compromisso em dezembro.', 'Nada para hoje.']);
  });

  it('prazos cortados: os vazios não afirmam que não há prazo', async () => {
    await montar(createElement(PainelDaAgenda, pronto([], [], false)));

    expect([...container.querySelectorAll('.dashboard-panel-empty')].map(p => p.textContent)).toEqual([
      'Nenhum compromisso em dezembro, e pode haver prazos além dos que a agenda mostra.',
      'Nenhum compromisso hoje, e pode haver prazos além dos que a agenda mostra.',
    ]);
  });

  it('prazos cortados com itens na tela: a ressalva aparece junto, sem vazio', async () => {
    await montar(createElement(PainelDaAgenda, pronto([prazo('p', HOJE)], [], false)));

    expect(container.querySelectorAll('.dashboard-panel-empty')).toHaveLength(0);
    expect([...container.querySelectorAll('.mini-cal-ressalva')].map(p => p.textContent))
      .toEqual(['Pode haver prazos além dos que a agenda mostra.', 'Pode haver prazos além dos que a agenda mostra.']);
  });

  it('carregando: esqueleto, sem calendário', async () => {
    await montar(createElement(PainelDaAgenda, { ...pronto([], []), casas: null, deHoje: null, loading: true }));

    expect(container.querySelector('[role="status"]')!.textContent).toBe('Carregando a agenda');
    expect(container.querySelector('.mini-cal')).toBeNull();
  });

  it('erro: um aviso só, com tentar de novo', async () => {
    const onTentarDeNovo = vi.fn();
    await montar(createElement(PainelDaAgenda, { ...pronto([], []), casas: null, deHoje: null, error: 'Falhou.', onTentarDeNovo }));

    expect(container.querySelectorAll('[role="alert"]')).toHaveLength(1);
    await act(async () => container.querySelector<HTMLButtonElement>('button.btn-repetir')!.click());
    expect(onTentarDeNovo).toHaveBeenCalledOnce();
  });
});

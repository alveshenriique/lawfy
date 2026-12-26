import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement, Fragment, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import type { Compromisso } from '../types/compromisso';
import type { PaginaDePrazos, PrazoDaAgenda, StatusPrazo } from '../types/intimacao';

const { listarPrazos, listarCompromissos } = vi.hoisted(() => ({ listarPrazos: vi.fn(), listarCompromissos: vi.fn() }));
vi.mock('../services/prazos', () => ({ prazosService: { listar: listarPrazos } }));
vi.mock('../services/compromissos', () => ({ compromissosService: { listar: listarCompromissos } }));
// A moldura (menu, barra do topo) não entra aqui; o teste é da agenda.
vi.mock('../components/layout/Layout', () => ({ Layout: ({ children }: { children: ReactNode }) => children }));
vi.mock('../utils/formatters', async (original) => ({
  ...(await original<typeof import('../utils/formatters')>()),
  hojeEmSaoPaulo: () => '2026-12-23',
}));

import { Agenda } from './Agenda';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function prazo(id: string, dataFim: string, comIntimacao = true, status: StatusPrazo = 'aberto'): PrazoDaAgenda {
  return {
    id, intimacao_id: `int-${id}`, criado_em: '2026-12-01T12:00:00Z', descricao: `Prazo ${id}`, dias: 5,
    tipo_contagem: 'uteis', data_inicio: '2026-12-01', data_fim: dataFim, status, responsavel: null, calendario_confirmado: false,
    intimacao: comIntimacao
      ? {
        id: `int-${id}`, numero_processo: null, numero_processo_mascara: null, sigla_tribunal: 'TJMG',
        nome_orgao: null, tipo_comunicacao: 'Intimação', data_disponibilizacao: '2026-12-01', processos: null,
      }
      : null,
  };
}
const pagina = (dados: PrazoDaAgenda[], temMais = false): PaginaDePrazos => ({ dados, pagina: 1, porPagina: 100, temMais });
// Como o GET /prazos: devolve só os prazos do status pedido.
const comoABusca = (banco: PrazoDaAgenda[]) => (_pagina: number, _porPagina: number, status: StatusPrazo) =>
  Promise.resolve(pagina(banco.filter(p => p.status === status)));

function compromisso(id: string, data: string, horaInicio: string | null = null, extra: Partial<Compromisso> = {}): Compromisso {
  return {
    id, tipo: 'audiencia', titulo: `Compromisso ${id}`, data, horaInicio, horaFim: null, local: null, descricao: null,
    processoId: null, clienteId: null, lembreteDias: null, criadoEm: '2026-12-20T13:00:00Z', ...extra,
  };
}

let container: HTMLDivElement;
let root: Root | null = null;

function Endereco() {
  const local = useLocation();
  return createElement('output', { 'data-testid': 'endereco' }, `${local.pathname}${local.search}`);
}

// A página com o endereço à vista e um link como o Agenda do menu, que leva a
// /agenda sem remontá-la.
function AgendaComMenu() {
  return createElement(Fragment, null,
    createElement(Link, { to: '/agenda', className: 'menu-agenda' }, 'Agenda'),
    createElement(Agenda),
    createElement(Endereco));
}

async function montar(entrada = '/agenda', comMenu = false) {
  container = document.createElement('div');
  document.body.append(container);
  const montado = createRoot(container);
  root = montado;
  await act(async () => montado.render(
    createElement(MemoryRouter, { initialEntries: [entrada] },
      createElement(Routes, null,
        createElement(Route, { path: '/agenda', element: createElement(comMenu ? AgendaComMenu : Agenda) }),
        createElement(Route, { path: '/intimacoes', element: createElement(Endereco) }),
        createElement(Route, { path: '/prazos', element: createElement(Endereco) }),
      )),
  ));
}

const texto = (seletor: string) => container.querySelector(seletor)?.textContent ?? null;
const botao = (nome: string) => {
  const b = [...container.querySelectorAll('button')].find(x => x.textContent === nome || x.getAttribute('aria-label') === nome);
  if (!b) throw new Error(`botão ${nome} não está na tela`);
  return b;
};
const casa = (rotulo: string) => {
  const b = [...container.querySelectorAll<HTMLButtonElement>('.agenda-dia')].find(x => x.getAttribute('aria-label')?.startsWith(rotulo));
  if (!b) throw new Error(`casa ${rotulo} não está na grade`);
  return b;
};
const clicar = (alvo: HTMLElement) => act(async () => { alvo.click(); });
const abrirDia = (rotulo: string) => clicar(casa(rotulo));
const HOJE_NA_GRADE = 'quarta-feira, 23 de dezembro';
const peek = () => container.querySelector('section[id]');
const tecla = (alvo: Element, key: string) => act(async () => { alvo.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })); });
// Títulos dos itens do painel do dia ou da lista, na ordem da tela.
const titulos = (dentro: ParentNode = container) => [...dentro.querySelectorAll('.agenda-item-titulo')].map(t => t.textContent);
const painelDoDia = () => container.querySelector('section[id]')!;
const vazioDoMes = () => texto('.agenda-grupos > .agenda-grupo-vazio');
const vazioDoDia = () => texto('section[id] .agenda-grupo-vazio');
const blocoDeVencidos = () => container.querySelector('.agenda-grupo-vencidos');
const PODE_HAVER = 'pode haver prazos além dos que a agenda mostra';

describe('página Agenda', () => {
  beforeEach(() => {
    listarPrazos.mockReset();
    listarCompromissos.mockReset();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    container.remove();
    vi.restoreAllMocks();
  });

  it('abre no mês atual, pede os compromissos do mês e mostra o dia de hoje, em ordem', async () => {
    listarPrazos.mockResolvedValue(pagina([prazo('1', '2026-12-23')]));
    listarCompromissos.mockResolvedValue([
      compromisso('tarde', '2026-12-23', '15:00'), compromisso('manha', '2026-12-23', '09:00'), compromisso('outro-dia', '2026-12-28'),
    ]);
    await montar();

    expect(listarCompromissos).toHaveBeenCalledWith('2026-12-01', '2026-12-31');
    expect(listarPrazos).toHaveBeenCalledWith(1, 100, 'aberto');
    expect(texto('.agenda-mes-titulo')).toBe('dezembro de 2026');
    const hoje = casa(HOJE_NA_GRADE);
    expect(hoje.getAttribute('aria-current')).toBe('date');
    expect(hoje.getAttribute('aria-label')).toBe('quarta-feira, 23 de dezembro, 1 prazo e 2 compromissos');
    // O peek começa fechado.
    expect(hoje.getAttribute('aria-expanded')).toBe('false');
    expect(peek()).toBeNull();

    await abrirDia(HOJE_NA_GRADE);
    expect(hoje.getAttribute('aria-expanded')).toBe('true');
    expect(hoje.getAttribute('aria-controls')).toBe(peek()!.id);
    expect(texto('.agenda-dia-titulo')).toBe('quarta-feira, 23 de dezembro');
    // O foco entra no peek, pelo título com a data.
    expect(document.activeElement).toBe(container.querySelector('h3.agenda-dia-titulo'));
    expect(titulos(painelDoDia())).toEqual(['Prazo 1', 'Compromisso manha', 'Compromisso tarde']);
  });

  it('escolher outro dia mostra os itens dele; dia sem item tem mensagem própria', async () => {
    listarPrazos.mockResolvedValue(pagina([]));
    listarCompromissos.mockResolvedValue([compromisso('a', '2026-12-28', '10:00'), compromisso('b', '2026-12-28')]);
    await montar();

    await abrirDia(HOJE_NA_GRADE);
    expect(texto('section[id] .agenda-grupo-vazio')).toBe('Nenhum prazo aberto ou compromisso neste dia.');
    // Um peek por vez: abrir outro dia troca o aberto.
    await abrirDia('segunda-feira, 28 de dezembro');
    expect(casa('segunda-feira, 28 de dezembro').getAttribute('aria-expanded')).toBe('true');
    expect(casa(HOJE_NA_GRADE).getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelectorAll('section[id]')).toHaveLength(1);
    expect(titulos(painelDoDia())).toEqual(['Compromisso b', 'Compromisso a']);
  });

  it('Esc e o fechar fecham o peek e devolvem o foco à casa; o dia aberto, clicado de novo, fecha', async () => {
    listarPrazos.mockResolvedValue(pagina([]));
    listarCompromissos.mockResolvedValue([compromisso('a', '2026-12-28')]);
    await montar();

    await abrirDia('segunda-feira, 28 de dezembro');
    await tecla(document.activeElement!, 'Escape');
    expect(peek()).toBeNull();
    expect(document.activeElement).toBe(casa('segunda-feira, 28 de dezembro'));

    await abrirDia('segunda-feira, 28 de dezembro');
    await clicar(botao('Fechar o dia'));
    expect(peek()).toBeNull();
    expect(document.activeElement).toBe(casa('segunda-feira, 28 de dezembro'));

    await abrirDia('segunda-feira, 28 de dezembro');
    await abrirDia('segunda-feira, 28 de dezembro');
    expect(peek()).toBeNull();
    expect(casa('segunda-feira, 28 de dezembro').getAttribute('aria-expanded')).toBe('false');
  });

  it('trocar de visão fecha o peek: voltar ao mês não o traz aberto', async () => {
    listarPrazos.mockResolvedValue(pagina([]));
    listarCompromissos.mockResolvedValue([]);
    await montar();
    await abrirDia(HOJE_NA_GRADE);
    await clicar(botao('Próximos 30 dias'));
    await clicar(botao('Mês'));
    expect(peek()).toBeNull();
  });

  it('?dia= (vindo do dashboard) abre no mês do dia, com ele aberto, sem roubar o foco', async () => {
    listarPrazos.mockResolvedValue(pagina([]));
    listarCompromissos.mockResolvedValue([compromisso('a', '2027-01-15', '10:00')]);
    await montar('/agenda?dia=2027-01-15');

    expect(listarCompromissos).toHaveBeenCalledWith('2027-01-01', '2027-01-31');
    expect(texto('.agenda-mes-titulo')).toBe('janeiro de 2027');
    expect(casa('sexta-feira, 15 de janeiro').getAttribute('aria-expanded')).toBe('true');
    expect(titulos(painelDoDia())).toEqual(['Compromisso a']);
    expect(container.contains(document.activeElement)).toBe(false);
  });

  it('?dia= inválido é ignorado: mês atual, nada aberto', async () => {
    listarPrazos.mockResolvedValue(pagina([]));
    listarCompromissos.mockResolvedValue([]);
    await montar('/agenda?dia=2027-02-30');

    expect(texto('.agenda-mes-titulo')).toBe('dezembro de 2026');
    expect(peek()).toBeNull();
  });

  it('?dia= vale só na chegada: trocar de mês e voltar não o reabre', async () => {
    listarPrazos.mockResolvedValue(pagina([]));
    listarCompromissos.mockResolvedValue([]);
    await montar('/agenda?dia=2026-12-28', true);
    expect(peek()).not.toBeNull();

    await clicar(botao('Próximo mês'));
    expect(texto('[data-testid="endereco"]')).toBe('/agenda');
    await clicar(botao('Mês anterior'));
    expect(texto('.agenda-mes-titulo')).toBe('dezembro de 2026');
    expect(peek()).toBeNull();
  });

  it('?dia= vale só na chegada: trocar de visão e voltar ao mês não o reabre', async () => {
    listarPrazos.mockResolvedValue(pagina([]));
    listarCompromissos.mockResolvedValue([]);
    await montar('/agenda?dia=2026-12-28', true);
    expect(peek()).not.toBeNull();

    await clicar(botao('Próximos 30 dias'));
    expect(texto('[data-testid="endereco"]')).toBe('/agenda');
    await clicar(botao('Mês'));
    expect(peek()).toBeNull();
  });

  it('?dia= e o Agenda do menu: volta ao mês de hoje, fechada', async () => {
    listarPrazos.mockResolvedValue(pagina([]));
    listarCompromissos.mockResolvedValue([]);
    await montar('/agenda?dia=2027-01-15', true);
    expect(texto('.agenda-mes-titulo')).toBe('janeiro de 2027');

    await clicar(container.querySelector<HTMLAnchorElement>('.menu-agenda')!);
    expect(texto('[data-testid="endereco"]')).toBe('/agenda');
    expect(texto('.agenda-mes-titulo')).toBe('dezembro de 2026');
    expect(peek()).toBeNull();
  });

  it('?dia= no mês de hoje e o Agenda do menu: o dia fecha', async () => {
    listarPrazos.mockResolvedValue(pagina([]));
    listarCompromissos.mockResolvedValue([]);
    await montar('/agenda?dia=2026-12-28', true);
    expect(peek()).not.toBeNull();

    await clicar(container.querySelector<HTMLAnchorElement>('.menu-agenda')!);
    expect(texto('.agenda-mes-titulo')).toBe('dezembro de 2026');
    expect(peek()).toBeNull();
  });

  it('casa com mais de três itens mostra três marcas e o "+N"', async () => {
    listarPrazos.mockResolvedValue(pagina([]));
    listarCompromissos.mockResolvedValue(['a', 'b', 'c', 'd', 'e'].map(id => compromisso(id, '2026-12-10')));
    await montar();
    const dia = casa('quinta-feira, 10 de dezembro');
    expect(dia.querySelectorAll('.agenda-marca')).toHaveLength(3);
    expect(dia.querySelector('.agenda-dia-resto')?.textContent).toBe('+2 mais');
    // O "+N mais" é parte da casa: abre o mesmo peek, com todos os itens.
    await clicar(dia.querySelector<HTMLElement>('.agenda-dia-resto')!);
    expect(titulos(painelDoDia())).toEqual(['a', 'b', 'c', 'd', 'e'].map(id => `Compromisso ${id}`));
  });

  it('o próximo mês pede o período dele; mês sem item tem mensagem própria, e o foco fica no botão', async () => {
    listarPrazos.mockResolvedValue(pagina([prazo('1', '2026-12-23')]));
    listarCompromissos.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    await montar();
    expect(container.querySelector('.agenda-grupos > .agenda-grupo-vazio')).toBeNull();
    await abrirDia(HOJE_NA_GRADE);

    const proximo = botao('Próximo mês');
    proximo.focus();
    await clicar(proximo);

    expect(listarCompromissos).toHaveBeenLastCalledWith('2027-01-01', '2027-01-31');
    expect(texto('.agenda-mes-titulo')).toBe('janeiro de 2027');
    expect(texto('.agenda-grupos > .agenda-grupo-vazio')).toBe('Nenhum prazo aberto ou compromisso em janeiro de 2027.');
    // Trocar de mês fecha o peek; o foco fica no botão.
    expect(peek()).toBeNull();
    expect(document.activeElement).toBe(proximo);
  });

  it('o mês anterior vira o ano para trás', async () => {
    listarPrazos.mockResolvedValue(pagina([]));
    listarCompromissos.mockResolvedValue([]);
    await montar();
    await clicar(botao('Mês anterior'));
    await clicar(botao('Mês anterior'));
    expect(texto('.agenda-mes-titulo')).toBe('outubro de 2026');
    expect(listarCompromissos).toHaveBeenLastCalledWith('2026-10-01', '2026-10-31');
  });

  it('o prazo leva à intimação dele; sem intimação visível, a Prazos', async () => {
    listarPrazos.mockResolvedValue(pagina([prazo('1', '2026-12-23'), prazo('2', '2026-12-23', false)]));
    listarCompromissos.mockResolvedValue([]);
    await montar();
    await abrirDia(HOJE_NA_GRADE);

    const links = [...painelDoDia().querySelectorAll('a')];
    expect(links.map(a => a.getAttribute('href'))).toEqual(['/intimacoes?intimacao=int-1', '/prazos']);
    await clicar(links[0]);
    expect(texto('[data-testid="endereco"]')).toBe('/intimacoes?intimacao=int-1');
  });

  it('o compromisso mostra os dados no lugar, sem sair da agenda', async () => {
    listarPrazos.mockResolvedValue(pagina([]));
    listarCompromissos.mockResolvedValue([compromisso('a', '2026-12-23', '09:30', {
      horaFim: '10:30', local: 'Fórum Lafayette', descricao: 'Levar documentos', lembreteDias: 2,
    })]);
    await montar();
    await abrirDia(HOJE_NA_GRADE);

    expect(texto('.agenda-item-hora')).toBe('09:30 às 10:30');
    expect(texto('.agenda-item-tipo')).toBe('Audiência');
    const ver = botao('Ver dados: Compromisso a');
    expect(ver.getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelector('.agenda-item-dados')).toBeNull();
    await clicar(ver);
    expect(ver.getAttribute('aria-expanded')).toBe('true');
    const dados = [...container.querySelectorAll('.agenda-item-dados > div')].map(d => d.textContent);
    // O vínculo pelo nome está em AgendaEditarCompromisso.test.ts.
    expect(dados).toEqual(['Data23/12/2026', 'LocalFórum Lafayette', 'Lembrete2 dias antes', 'VínculoSem vínculo', 'DescriçãoLevar documentos']);
    expect(container.querySelector('[data-testid="endereco"]')).toBeNull();
  });

  it('a lista pede de hoje aos próximos 30 dias e agrupa por dia, em ordem', async () => {
    listarPrazos.mockResolvedValue(pagina([prazo('vencido', '2026-12-20'), prazo('1', '2026-12-24'), prazo('longe', '2027-02-10')]));
    listarCompromissos.mockResolvedValue([]);
    await montar();
    listarCompromissos.mockResolvedValue([compromisso('b', '2026-12-24', '08:00'), compromisso('a', '2026-12-23', '14:00')]);
    await clicar(botao('Próximos 30 dias'));

    expect(listarCompromissos).toHaveBeenLastCalledWith('2026-12-23', '2027-01-22');
    expect([...container.querySelectorAll('.agenda-dia-titulo')].map(h => h.textContent))
      .toEqual(['Hoje, quarta-feira, 23 de dezembro', 'quinta-feira, 24 de dezembro']);
    // O vencido vai para o bloco do topo; o de fevereiro, depois do fim, não entra.
    expect(titulos()).toEqual(['Prazo vencido', 'Compromisso a', 'Prazo 1', 'Compromisso b']);
  });

  it('dado velho com data inválida não derruba a lista nem o mês: fica de fora', async () => {
    listarPrazos.mockResolvedValue(pagina([prazo('1', '2026-12-24'), prazo('bc', '0202-01-10 BC'), prazo('fora', '2026-12-32')]));
    listarCompromissos.mockResolvedValue([compromisso('a', '2026-12-23'), compromisso('ruim', '20266-01-10'), compromisso('fora', '2026-12-32')]);
    await montar();
    expect(container.querySelectorAll('.agenda-dia')).toHaveLength(31);

    await clicar(botao('Próximos 30 dias'));
    expect([...container.querySelectorAll('.agenda-dia-titulo')].map(h => h.textContent))
      .toEqual(['Hoje, quarta-feira, 23 de dezembro', 'quinta-feira, 24 de dezembro']);
    expect(titulos()).toEqual(['Compromisso a', 'Prazo 1']);
  });

  it('vencido em aberto aparece no topo da lista; vencido e cumprido não', async () => {
    // O cumprido existe, mas a busca da agenda pede só os abertos.
    listarPrazos.mockImplementation(comoABusca([
      prazo('antigo', '2026-11-30'), prazo('cumprido', '2026-12-21', true, 'cumprido'), prazo('ontem', '2026-12-22'),
      prazo('hoje', '2026-12-23'),
    ]));
    listarCompromissos.mockResolvedValue([]);
    await montar();
    await clicar(botao('Próximos 30 dias'));

    const bloco = blocoDeVencidos()!;
    expect(bloco).not.toBeNull();
    expect(bloco.querySelector('h3')?.textContent).toBe('Vencidos em aberto2, 2 prazos');
    expect(titulos(bloco)).toEqual(['Prazo antigo', 'Prazo ontem']);
    expect([...bloco.querySelectorAll('.tag-vencimento-vencido')].map(t => t.textContent)).toEqual(['Vencido', 'Vencido']);
    // O bloco vem antes dos dias, e o de hoje fica no dia dele.
    expect(container.querySelector('.agenda-grupos')!.firstElementChild).toBe(bloco);
    expect(titulos()).toEqual(['Prazo antigo', 'Prazo ontem', 'Prazo hoje']);
    expect(titulos()).not.toContain('Prazo cumprido');
    expect(listarPrazos).toHaveBeenCalledWith(1, 100, 'aberto');
    // Sem corte: a contagem é exata e não há ressalva.
    expect(bloco.querySelector('.agenda-grupo-contagem')?.textContent).toBe('2');
    expect(bloco.querySelector('.prazo-aviso')).toBeNull();
  });

  it('com a lista cortada antes de hoje, o bloco mostra "N+" e a ressalva, e o leitor de tela ouve o mesmo', async () => {
    listarPrazos.mockResolvedValue(pagina([prazo('antigo', '2026-11-30'), prazo('ontem', '2026-12-22')], true));
    listarCompromissos.mockResolvedValue([]);
    await montar();
    await clicar(botao('Próximos 30 dias'));

    const bloco = blocoDeVencidos()!;
    expect(bloco.querySelector('.agenda-grupo-contagem')?.textContent).toBe('2+');
    expect(bloco.querySelector('h3 .sr-only')?.textContent).toBe(', 2 prazos na agenda, pode haver mais');
    expect(bloco.querySelector('.prazo-aviso')?.textContent).toBe('Pode haver mais prazos vencidos em aberto além dos que a agenda mostra.');
  });

  it('com a lista cortada depois de hoje, os vencidos estão todos ali: contagem exata, sem ressalva', async () => {
    listarPrazos.mockResolvedValue(pagina([prazo('ontem', '2026-12-22'), prazo('depois', '2027-03-01')], true));
    listarCompromissos.mockResolvedValue([]);
    await montar();
    await clicar(botao('Próximos 30 dias'));

    const bloco = blocoDeVencidos()!;
    expect(bloco.querySelector('.agenda-grupo-contagem')?.textContent).toBe('1');
    expect(bloco.querySelector('h3 .sr-only')?.textContent).toBe(', 1 prazo');
    expect(bloco.querySelector('.prazo-aviso')).toBeNull();
  });

  it('vencidos em aberto ficam mesmo sem nada nos próximos 30 dias', async () => {
    listarPrazos.mockResolvedValue(pagina([prazo('ontem', '2026-12-22')]));
    listarCompromissos.mockResolvedValue([]);
    await montar();
    await clicar(botao('Próximos 30 dias'));
    expect(titulos(blocoDeVencidos()!)).toEqual(['Prazo ontem']);
    expect(texto('.empty-state-title')).toBe('Nada nos próximos 30 dias');
  });

  it('sem vencidos em aberto, o bloco some', async () => {
    // O único vencido está cumprido: a busca dos abertos não o traz.
    listarPrazos.mockImplementation(comoABusca([prazo('cumprido', '2026-12-20', true, 'cumprido'), prazo('1', '2026-12-24')]));
    listarCompromissos.mockResolvedValue([]);
    await montar();
    await clicar(botao('Próximos 30 dias'));
    expect(blocoDeVencidos()).toBeNull();
    expect(titulos()).toEqual(['Prazo 1']);
  });

  it('lista sem item tem mensagem própria', async () => {
    listarPrazos.mockResolvedValue(pagina([]));
    listarCompromissos.mockResolvedValue([]);
    await montar();
    await clicar(botao('Próximos 30 dias'));
    expect(texto('.empty-state-title')).toBe('Nada nos próximos 30 dias');
    expect(texto('.empty-state-description')).toBe('Nenhum prazo aberto ou compromisso de hoje até 22/01/2027.');
  });

  it('prazos cortados no limite: aviso, e o vazio do dia não afirma que não há prazo', async () => {
    listarPrazos.mockResolvedValue(pagina([prazo('1', '2026-12-10')], true));
    listarCompromissos.mockResolvedValue([]);
    await montar();

    expect(texto('.prazo-aviso')).toContain('com vencimento a partir de 10/12/2026');
    await abrirDia(HOJE_NA_GRADE);
    expect(vazioDoDia()).toBe(`Nenhum compromisso neste dia, e ${PODE_HAVER}.`);
    // Antes da fronteira, o dia está completo.
    await clicar(casa('quarta-feira, 9 de dezembro'));
    expect(vazioDoDia()).toBe('Nenhum prazo aberto ou compromisso neste dia.');
  });

  it('prazos cortados: o leitor de tela ouve a ressalva nos dias da fronteira em diante, não "sem itens"', async () => {
    listarPrazos.mockResolvedValue(pagina([prazo('1', '2026-12-10')], true));
    listarCompromissos.mockResolvedValue([]);
    await montar();
    expect(casa('quarta-feira, 9 de dezembro').getAttribute('aria-label')).toBe('quarta-feira, 9 de dezembro, sem itens');
    expect(casa('quinta-feira, 10 de dezembro').getAttribute('aria-label'))
      .toBe(`quinta-feira, 10 de dezembro, 1 prazo, e ${PODE_HAVER}`);
    expect(casa('sexta-feira, 11 de dezembro').getAttribute('aria-label'))
      .toBe(`sexta-feira, 11 de dezembro, nenhum compromisso, e ${PODE_HAVER}`);
  });

  it('prazos cortados: o mês além do último prazo não afirma vazio; o mês antes dele, sim, e sem aviso', async () => {
    listarPrazos.mockResolvedValue(pagina([prazo('1', '2026-11-20')], true));
    listarCompromissos.mockResolvedValue([]);
    await montar();
    expect(vazioDoMes()).toBe(`Nenhum compromisso em dezembro de 2026, e ${PODE_HAVER}.`);
    expect(container.querySelector('.prazo-aviso')).not.toBeNull();

    await clicar(botao('Mês anterior'));
    await clicar(botao('Mês anterior'));
    expect(texto('.agenda-mes-titulo')).toBe('outubro de 2026');
    expect(vazioDoMes()).toBe('Nenhum prazo aberto ou compromisso em outubro de 2026.');
    expect(container.querySelector('.prazo-aviso')).toBeNull();
  });

  it('prazos cortados: a lista além do último prazo não afirma vazio', async () => {
    listarPrazos.mockResolvedValue(pagina([prazo('1', '2026-12-20')], true));
    listarCompromissos.mockResolvedValue([]);
    await montar();
    await clicar(botao('Próximos 30 dias'));
    expect(texto('.empty-state-description')).toBe(`Nenhum compromisso de hoje até 22/01/2027, e ${PODE_HAVER}.`);
    expect(container.querySelector('.prazo-aviso')).not.toBeNull();
  });

  it('prazos cortados depois do fim do período: lista e mês completos, sem aviso', async () => {
    listarPrazos.mockResolvedValue(pagina([prazo('1', '2027-03-01')], true));
    listarCompromissos.mockResolvedValue([]);
    await montar();
    expect(vazioDoMes()).toBe('Nenhum prazo aberto ou compromisso em dezembro de 2026.');
    expect(casa('quinta-feira, 31 de dezembro').getAttribute('aria-label')).toBe('quinta-feira, 31 de dezembro, sem itens');
    expect(container.querySelector('.prazo-aviso')).toBeNull();

    await clicar(botao('Próximos 30 dias'));
    expect(texto('.empty-state-description')).toBe('Nenhum prazo aberto ou compromisso de hoje até 22/01/2027.');
    expect(container.querySelector('.prazo-aviso')).toBeNull();
  });

  it('enquanto carrega, nenhuma grade; com erro, o alerta repete só a fonte que falhou', async () => {
    let soltar: (v: Compromisso[]) => void = () => {};
    listarPrazos.mockResolvedValue(pagina([]));
    listarCompromissos.mockReturnValueOnce(new Promise<Compromisso[]>(r => { soltar = r; }));
    await montar();
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(container.querySelector('.agenda-mes')).toBeNull();
    await act(async () => soltar([]));
    expect(container.querySelector('.agenda-mes')).not.toBeNull();

    listarPrazos.mockReset().mockRejectedValue(new Error('rede'));
    listarCompromissos.mockReset().mockResolvedValue([]);
    act(() => root?.unmount());
    container.remove();
    await montar();
    expect(texto('[role="alert"] span')).toBe('Não foi possível carregar os prazos.');
    expect(container.querySelector('.agenda-mes')).toBeNull();

    listarPrazos.mockResolvedValue(pagina([]));
    const pedidosDeCompromissos = listarCompromissos.mock.calls.length;
    await clicar(botao('Tentar novamente'));
    expect(listarCompromissos.mock.calls.length).toBe(pedidosDeCompromissos);
    expect(container.querySelector('.agenda-mes')).not.toBeNull();
  });

  it('erro só nos compromissos: alerta no lugar da grade, nunca um "Nenhum compromisso"', async () => {
    listarPrazos.mockResolvedValue(pagina([prazo('1', '2026-12-23')]));
    listarCompromissos.mockRejectedValue(new Error('rede'));
    await montar();
    expect(texto('[role="alert"] span')).toBe('Não foi possível carregar os compromissos.');
    expect(container.querySelector('.agenda-mes')).toBeNull();
    expect(container.querySelector('.agenda-grupo-vazio')).toBeNull();
    expect(container.textContent).not.toContain('Nenhum compromisso');
  });

  it('erro nas duas fontes: uma mensagem só, para as duas', async () => {
    listarPrazos.mockRejectedValue(new Error('rede'));
    listarCompromissos.mockRejectedValue(new Error('rede'));
    await montar();
    expect(texto('[role="alert"] span')).toBe('Não foi possível carregar os prazos nem os compromissos.');
  });

  it('"Tentar novamente" refaz a busca dos compromissos que falhou, e não a dos prazos', async () => {
    listarPrazos.mockResolvedValue(pagina([]));
    listarCompromissos.mockRejectedValueOnce(new Error('rede')).mockResolvedValue([compromisso('a', '2026-12-23', '10:00')]);
    await montar();
    const pedidosDePrazos = listarPrazos.mock.calls.length;
    await clicar(botao('Tentar novamente'));
    expect(listarCompromissos).toHaveBeenCalledTimes(2);
    expect(listarCompromissos).toHaveBeenLastCalledWith('2026-12-01', '2026-12-31');
    expect(listarPrazos.mock.calls.length).toBe(pedidosDePrazos);
    await abrirDia(HOJE_NA_GRADE);
    expect(titulos(painelDoDia())).toEqual(['Compromisso a']);
  });

  it('erro nas duas fontes: "Tentar novamente" refaz as duas de uma vez', async () => {
    listarPrazos.mockRejectedValueOnce(new Error('rede')).mockResolvedValue(pagina([prazo('1', '2026-12-23')]));
    listarCompromissos.mockRejectedValueOnce(new Error('rede')).mockResolvedValue([compromisso('a', '2026-12-23', '10:00')]);
    await montar();
    expect(texto('[role="alert"] span')).toBe('Não foi possível carregar os prazos nem os compromissos.');

    await clicar(botao('Tentar novamente'));
    expect(listarPrazos).toHaveBeenCalledTimes(2);
    expect(listarCompromissos).toHaveBeenCalledTimes(2);
    expect(container.querySelector('[role="alert"]')).toBeNull();
    await abrirDia(HOJE_NA_GRADE);
    expect(titulos(painelDoDia())).toEqual(['Prazo 1', 'Compromisso a']);
  });

  it('feriado é atributo do dia: na casa e no peek, sem contar como item', async () => {
    listarPrazos.mockResolvedValue(pagina([]));
    // 25/12 com item, 8/12 sem feriado; o Natal fica só na marca.
    listarCompromissos.mockResolvedValue([compromisso('a', '2026-12-25', '10:00')]);
    await montar();

    const natal = casa('sexta-feira, 25 de dezembro');
    expect(natal.getAttribute('aria-label')).toBe('sexta-feira, 25 de dezembro, feriado: Natal, 1 compromisso');
    expect(natal.querySelector('.agenda-dia-feriado-marca')).not.toBeNull();
    expect(natal.querySelector('.agenda-dia-feriado')).toBeNull();
    expect(casa('terça-feira, 8 de dezembro').querySelector('.agenda-dia-feriado-marca')).toBeNull();

    await abrirDia('sexta-feira, 25 de dezembro');
    expect(texto('.agenda-peek-feriado')).toBe('Feriado: Natal');
    expect(titulos(painelDoDia())).toEqual(['Compromisso a']);
  });

  it('feriado no dia sem itens: o nome aparece na casa, e o vazio do peek segue o de sempre', async () => {
    listarPrazos.mockResolvedValue(pagina([]));
    listarCompromissos.mockResolvedValue([]);
    await montar();
    await clicar(botao('Mês anterior'));

    const finados = casa('segunda-feira, 2 de novembro');
    expect(finados.getAttribute('aria-label')).toBe('segunda-feira, 2 de novembro, feriado: Finados, sem itens');
    expect(finados.querySelector('.agenda-dia-feriado-tipo')?.textContent).toBe('Feriado');
    expect(finados.querySelector('.agenda-dia-feriado')?.textContent).toBe('FeriadoFinados');
    await abrirDia('segunda-feira, 2 de novembro');
    expect(texto('.agenda-peek-feriado')).toBe('Feriado: Finados');
    expect(vazioDoDia()).toBe('Nenhum prazo aberto ou compromisso neste dia.');
  });

  it('Carnaval é ponto facultativo, com rótulo distinto de feriado, na casa e no peek', async () => {
    listarPrazos.mockResolvedValue(pagina([]));
    listarCompromissos.mockResolvedValue([]);
    await montar();
    await clicar(botao('Próximo mês'));
    await clicar(botao('Próximo mês'));

    const carnaval = casa('terça-feira, 9 de fevereiro');
    expect(carnaval.getAttribute('aria-label')).toBe('terça-feira, 9 de fevereiro, ponto facultativo: Carnaval, sem itens');
    expect(carnaval.querySelector('.agenda-dia-feriado-tipo')?.textContent).toBe('Ponto facultativo');
    expect(carnaval.querySelector('.agenda-dia-feriado-marca-facultativo')).not.toBeNull();
    await abrirDia('terça-feira, 9 de fevereiro');
    expect(texto('.agenda-peek-feriado')).toBe('Ponto facultativo: Carnaval');
  });

  it('"Ver todos os prazos" leva a Prazos, que no celular não está na barra de baixo', async () => {
    listarPrazos.mockResolvedValue(pagina([]));
    listarCompromissos.mockResolvedValue([]);
    await montar();
    const link = [...container.querySelectorAll('a')].find(a => a.textContent === 'Ver todos os prazos')!;
    expect(link.getAttribute('href')).toBe('/prazos');
    await clicar(link);
    expect(texto('[data-testid="endereco"]')).toBe('/prazos');
  });
});

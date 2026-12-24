import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import type { PaginaDePrazos, PrazoDaAgenda } from '../types/intimacao';

const { listar, atualizarStatus, editar, remover } = vi.hoisted(() => ({
  listar: vi.fn(), atualizarStatus: vi.fn(), editar: vi.fn(), remover: vi.fn(),
}));
vi.mock('../services/prazos', () => ({ prazosService: { listar, atualizarStatus, editar, remover } }));
// A moldura (menu, barra do topo) não entra aqui; o teste é da agenda.
vi.mock('../components/layout/Layout', () => ({ Layout: ({ children }: { children: ReactNode }) => children }));
vi.mock('../utils/formatters', async (original) => ({
  ...(await original<typeof import('../utils/formatters')>()),
  hojeEmSaoPaulo: () => '2026-12-23',
}));

import { Prazos } from './Prazos';
import { VAZIO_INCOMPLETO } from '../utils/agenda';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function prazo(id: string, dataFim: string): PrazoDaAgenda {
  return {
    id, intimacao_id: `int-${id}`, criado_em: '2026-12-01T12:00:00Z', descricao: `Prazo ${id}`, dias: 5,
    tipo_contagem: 'uteis', data_inicio: '2026-12-01', data_fim: dataFim, status: 'aberto', responsavel: null, calendario_confirmado: false,
    intimacao: {
      id: `int-${id}`, numero_processo: null, numero_processo_mascara: `000${id}-00.2026.8.13.0024`, sigla_tribunal: 'TJMG',
      nome_orgao: null, tipo_comunicacao: 'Intimação', data_disponibilizacao: '2026-12-01', processos: null,
    },
  };
}
const pagina = (dados: PrazoDaAgenda[], temMais = false): PaginaDePrazos => ({ dados, pagina: 1, porPagina: 100, temMais });

let container: HTMLDivElement;
let root: Root | null = null;

function Endereco() {
  const local = useLocation();
  return createElement('output', { 'data-testid': 'endereco' }, `${local.pathname}${local.search}`);
}

async function montar() {
  container = document.createElement('div');
  document.body.append(container);
  const montado = createRoot(container);
  root = montado;
  await act(async () => montado.render(
    createElement(MemoryRouter, { initialEntries: ['/prazos'] },
      createElement(Routes, null,
        createElement(Route, { path: '/prazos', element: createElement(Prazos) }),
        createElement(Route, { path: '/intimacoes', element: createElement(Endereco) }),
      )),
  ));
}

const grupo = (urgencia: string) => container.querySelector(`.agenda-grupo-${urgencia}`)!;
const contagem = (urgencia: string) => grupo(urgencia).querySelector('.agenda-grupo-contagem')!.textContent;
const clicar = (alvo: Element, nome: string) => act(async () => {
  const b = [...alvo.querySelectorAll('button')].find(x => x.textContent === nome);
  if (!b) throw new Error(`botão ${nome} não está na tela`);
  b.click();
});

describe('página Prazos, filtro Abertos', () => {
  beforeEach(() => {
    listar.mockReset();
    atualizarStatus.mockReset();
    editar.mockReset();
    remover.mockReset();
  });
  afterEach(() => {
    const montado = root;
    root = null;
    if (montado) act(() => montado.unmount());
    container.remove();
  });

  it('pede os abertos numa chamada só, com o máximo da rota, e não tem rodapé de paginação', async () => {
    listar.mockResolvedValue(pagina([prazo('a', '2026-12-23')]));
    await montar();
    expect(listar).toHaveBeenCalledWith(1, 100, 'aberto');
    expect(listar).toHaveBeenCalledTimes(1);
    expect(container.querySelector('.intimacoes-rodape')).toBeNull();
    expect(container.textContent).not.toContain('Carregar mais');
    expect(container.textContent).not.toContain('A agenda mostra os 100');
  });

  it('mais de 100 abertos: aviso, sem "Carregar mais", e nenhum grupo além do corte diz "Nenhum"', async () => {
    // 100 vencidos carregados; o 101º, que vence hoje, ficou além do corte.
    const vencidos = Array.from({ length: 100 }, (_, i) => prazo(`v${i}`, `2026-11-${String(1 + (i % 28)).padStart(2, '0')}`));
    listar.mockResolvedValue(pagina(vencidos, true));
    await montar();
    expect(container.textContent).toContain('A agenda mostra os 100 prazos abertos que vencem primeiro.');
    expect(container.querySelector('.intimacoes-rodape')).toBeNull();
    expect(container.textContent).not.toContain('Carregar mais');
    expect(contagem('vencidos')).toBe('100+');
    expect(contagem('hoje')).toBe('0+');
    for (const u of ['hoje', 'semana', 'depois']) {
      expect(grupo(u).querySelector('.agenda-grupo-vazio')!.textContent).toBe(VAZIO_INCOMPLETO);
    }
    expect(container.textContent).not.toContain('Nenhum prazo vence hoje.');
    expect(grupo('hoje').querySelector('h3')!.textContent).toContain('0 prazos na agenda, pode haver mais');
  });

  it('marcar o único vencido: o grupo volta a 0 sem vermelho, o foco vai ao título e a mensagem sai no status', async () => {
    const vencido = prazo('a', '2026-12-20');
    listar.mockResolvedValue(pagina([vencido, prazo('b', '2026-12-23')]));
    atualizarStatus.mockResolvedValue({ ...vencido, intimacao: undefined, status: 'cumprido' });
    await montar();
    expect(grupo('vencidos').classList.contains('agenda-grupo-alerta')).toBe(true);
    expect(contagem('vencidos')).toBe('1');

    const item = grupo('vencidos').querySelector('li.agenda-item')!;
    await clicar(item, 'Marcar cumprido');
    await clicar(item, 'Sim, marcar cumprido');

    expect(atualizarStatus).toHaveBeenCalledWith('a', 'cumprido');
    expect(grupo('vencidos').classList.contains('agenda-grupo-alerta')).toBe(false);
    expect(contagem('vencidos')).toBe('0');
    expect(grupo('vencidos').querySelector('.agenda-grupo-vazio')!.textContent).toBe('Nenhum prazo vencido.');

    const status = container.querySelector('p[role="status"]')!;
    expect(status.textContent).toBe('Prazo de 20/12/2026 marcado como cumprido. Ele está agora em Cumpridos.');
    // O foco vai a um elemento, o status anuncia por outro: nunca os dois no mesmo.
    expect(document.activeElement).toBe(grupo('vencidos').querySelector('h3'));
    expect(document.activeElement).not.toBe(status);
    // Nenhum novo pedido da lista: a tela se atualiza com a resposta do PATCH.
    expect(listar).toHaveBeenCalledTimes(1);
  });

  it('excluir: o prazo sai do grupo, o foco vai ao título e a mensagem sai no status', async () => {
    listar.mockResolvedValue(pagina([prazo('a', '2026-12-20'), prazo('b', '2026-12-23')]));
    remover.mockResolvedValue(undefined);
    await montar();

    const item = grupo('hoje').querySelector('li.agenda-item')!;
    await clicar(item, 'Excluir');
    await clicar(item, 'Sim, excluir');

    expect(remover).toHaveBeenCalledWith('b');
    expect(contagem('hoje')).toBe('0');
    expect(container.querySelector('p[role="status"]')!.textContent).toBe('Prazo de 23/12/2026 excluído.');
    expect(document.activeElement).toBe(grupo('hoje').querySelector('h3'));
    expect(listar).toHaveBeenCalledTimes(1);
  });

  it('editar para um vencimento de outro grupo: o prazo muda de grupo, o foco vai ao título dele e a mensagem sai', async () => {
    const b = prazo('b', '2026-12-23');
    listar.mockResolvedValue(pagina([prazo('a', '2026-12-20'), b]));
    // Como o backend: a linha de prazo, sem a intimação.
    editar.mockResolvedValue({
      id: 'b', descricao: 'Prazo b', dias: 30, tipo_contagem: 'uteis', data_inicio: '2026-12-01',
      data_fim: '2027-02-01', status: 'aberto', responsavel: null, calendario_confirmado: true,
    });
    await montar();

    const item = grupo('hoje').querySelector('li.agenda-item')!;
    await clicar(item, 'Editar');
    await act(async () => { item.querySelector('form')!.requestSubmit(); });

    expect(editar).toHaveBeenCalledWith('b', { dias: 5, tipoContagem: 'uteis', descricao: 'Prazo b', responsavel: null });
    expect(contagem('hoje')).toBe('0');
    expect(contagem('depois')).toBe('1');
    // O contexto da intimação fica o que já estava: o PATCH devolve só o prazo.
    expect(grupo('depois').querySelector('.intimacao-numero')!.textContent).toBe('000b-00.2026.8.13.0024');
    expect(container.querySelector('p[role="status"]')!.textContent).toBe('Prazo atualizado: vence em 01/02/2027.');
    expect(document.activeElement).toBe(grupo('depois').querySelector('h3'));
  });

  it('"Ver intimação" leva à caixa com o id da intimação na URL', async () => {
    listar.mockResolvedValue(pagina([prazo('a', '2026-12-23')]));
    await montar();
    const link = container.querySelector('a')!;
    expect(link.getAttribute('href')).toBe('/intimacoes?intimacao=int-a');
    await act(async () => {
      link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    });
    expect(container.querySelector('[data-testid="endereco"]')!.textContent).toBe('/intimacoes?intimacao=int-a');
  });
});

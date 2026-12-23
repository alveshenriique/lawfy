import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { AxiosError, AxiosHeaders } from 'axios';
import type { PrazoDaAgenda, PrazoDaIntimacao } from '../../types/intimacao';

const { atualizarStatus } = vi.hoisted(() => ({ atualizarStatus: vi.fn() }));
vi.mock('../../services/prazos', () => ({ prazosService: { atualizarStatus } }));

import { PrazoDaAgendaItem, type Conclusao } from './PrazoDaAgendaItem';

// Marca o ambiente de teste para o act do React (sem ela, o React avisa).
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const prazo: PrazoDaAgenda = {
  id: 'p1', intimacao_id: 'i1', criado_em: '2026-12-01T12:00:00Z', descricao: 'Réplica', dias: 5,
  tipo_contagem: 'uteis', data_inicio: '2026-12-15', data_fim: '2026-12-22', status: 'aberto', responsavel: null, calendario_confirmado: false,
  intimacao: {
    id: 'i1', numero_processo: null, numero_processo_mascara: '1004567-89.2026.4.06.0000', sigla_tribunal: 'TRF6',
    nome_orgao: null, tipo_comunicacao: 'Intimação', data_disponibilizacao: '2026-12-15', processos: null,
  },
};

let container: HTMLDivElement;
let root: Root | null = null;
let onAtualizado: Mock<(prazo: PrazoDaIntimacao, conclusao: Conclusao) => void>;

async function montar(dados: PrazoDaAgenda = prazo) {
  container = document.createElement('div');
  document.body.append(container);
  const montado = createRoot(container);
  root = montado;
  onAtualizado = vi.fn<(prazo: PrazoDaIntimacao, conclusao: Conclusao) => void>();
  await act(async () => montado.render(
    createElement(MemoryRouter, null, createElement(PrazoDaAgendaItem, { prazo: dados, hoje: '2026-12-23', onAtualizado, onEditado: vi.fn(), onRemovido: vi.fn() })),
  ));
}

const botao = (nome: string | RegExp) => {
  const achado = [...container.querySelectorAll('button')].find(b => (typeof nome === 'string' ? b.textContent === nome : nome.test(b.textContent ?? '')));
  if (!achado) throw new Error(`botão ${nome} não está na tela`);
  return achado;
};
const clicar = (nome: string | RegExp) => act(async () => { botao(nome).click(); });
const confirmacao = () => container.querySelector('[role="group"]');

function erroHttp(status: number) {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError('falhou', 'ERR_BAD_RESPONSE', config, null, {
    status, statusText: '', data: { erro: 'detalhe interno do banco' }, headers: {}, config,
  });
}

describe('PrazoDaAgendaItem: marcar cumprido ou perdido', () => {
  beforeEach(() => {
    atualizarStatus.mockReset();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    const montado = root;
    root = null;
    if (montado) act(() => montado.unmount());
    container.remove();
    vi.restoreAllMocks();
  });

  it('abre a confirmação no lugar, rotulada pela pergunta, com o foco no Cancelar', async () => {
    await montar();
    await clicar('Marcar cumprido');
    const grupo = confirmacao();
    expect(grupo).not.toBeNull();
    const pergunta = document.getElementById(grupo!.getAttribute('aria-labelledby')!);
    expect(pergunta?.textContent).toBe('Marcar como cumprido o prazo que vence em 22/12/2026?');
    expect(document.activeElement?.textContent).toBe('Cancelar');
  });

  it('Esc cancela e devolve o foco ao botão que abriu', async () => {
    await montar();
    await clicar('Marcar perdido');
    await act(async () => {
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(confirmacao()).toBeNull();
    expect(document.activeElement?.textContent).toBe('Marcar perdido');
    expect(atualizarStatus).not.toHaveBeenCalled();
  });

  it('trava o clique duplo rápido, antes do re-render: um PATCH só', async () => {
    await montar();
    atualizarStatus.mockReturnValue(new Promise<PrazoDaIntimacao>(() => {}));
    await clicar('Marcar cumprido');
    const confirmar = botao('Sim, marcar cumprido');
    // Os dois cliques no mesmo act: o React não re-renderiza entre eles, então
    // só uma trava síncrona (a ref) segura o segundo; uma checagem pelo estado
    // `enviando` ainda veria false e mandaria outro PATCH.
    await act(async () => {
      confirmar.click();
      confirmar.click();
    });
    expect(atualizarStatus).toHaveBeenCalledTimes(1);
  });

  it('durante o envio, o botão fica aria-disabled e o Cancelar não fecha', async () => {
    await montar();
    let soltar!: (p: PrazoDaIntimacao) => void;
    atualizarStatus.mockReturnValue(new Promise<PrazoDaIntimacao>((r) => { soltar = r; }));
    await clicar('Marcar cumprido');
    await clicar('Sim, marcar cumprido');
    expect(botao(/Salvando/).getAttribute('aria-disabled')).toBe('true');

    await clicar(/Salvando/);
    await clicar('Cancelar');
    expect(atualizarStatus).toHaveBeenCalledTimes(1);
    expect(atualizarStatus).toHaveBeenCalledWith('p1', 'cumprido');
    expect(confirmacao()).not.toBeNull();

    const gravado = { ...prazo, status: 'cumprido' as const };
    await act(async () => { soltar(gravado); });
    expect(onAtualizado).toHaveBeenCalledTimes(1);
    expect(onAtualizado).toHaveBeenCalledWith(gravado, 'cumprido');
  });

  it('erro do servidor aparece no próprio prazo, sem o corpo cru, e a confirmação fica para tentar de novo', async () => {
    await montar();
    atualizarStatus.mockRejectedValueOnce(erroHttp(500));
    await clicar('Marcar perdido');
    await clicar('Sim, marcar perdido');

    const alerta = container.querySelector('[role="alert"]');
    expect(alerta?.textContent).toBe('Não foi possível confirmar a mudança agora. Tente de novo.');
    expect(container.textContent).not.toContain('detalhe interno');
    expect(confirmacao()).not.toBeNull();
    expect(onAtualizado).not.toHaveBeenCalled();

    // Tentar de novo limpa o alerta e grava.
    atualizarStatus.mockResolvedValueOnce({ ...prazo, status: 'perdido' });
    await clicar('Sim, marcar perdido');
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(onAtualizado).toHaveBeenCalledWith({ ...prazo, status: 'perdido' }, 'perdido');
  });

  it('sem a intimação visível, não mostra o link "Ver intimação"', async () => {
    await montar({ ...prazo, intimacao: null });
    expect(container.textContent).toContain('Intimação indisponível');
    expect(container.querySelector('a')).toBeNull();
  });

  it('com a intimação, o link leva à caixa com o id dela', async () => {
    await montar();
    expect(container.querySelector('a')?.getAttribute('href')).toBe('/intimacoes?intimacao=i1');
  });

  it('mostra o selo do calendário do prazo', async () => {
    await montar();
    expect(container.querySelector('.badge-calendario-preliminar')?.textContent).toBe('Prazo preliminar');
    act(() => root!.render(createElement(MemoryRouter, null,
      createElement(PrazoDaAgendaItem, {
        prazo: { ...prazo, calendario_confirmado: true }, hoje: '2026-12-23', onAtualizado, onEditado: vi.fn(), onRemovido: vi.fn(),
      }))));
    expect(container.querySelector('.badge-calendario-confirmado')?.textContent).toBe('Prazo confirmado');
    expect(container.querySelector('.badge-calendario-preliminar')).toBeNull();
  });

  it('prazo já concluído não tem ações de marcar, só editar e excluir', async () => {
    await montar({ ...prazo, status: 'cumprido' });
    expect([...container.querySelectorAll('button')].map(b => b.textContent)).toEqual(['Editar', 'Excluir']);
  });

  it('prazo aberto: marcar, editar e excluir na mesma linha; a confirmação de marcar esconde as outras', async () => {
    await montar();
    expect([...container.querySelectorAll('button')].map(b => b.textContent))
      .toEqual(['Marcar cumprido', 'Marcar perdido', 'Editar', 'Excluir']);
    await clicar('Marcar cumprido');
    expect([...container.querySelectorAll('button')].map(b => b.textContent)).toEqual(['Cancelar', 'Sim, marcar cumprido']);
  });
});

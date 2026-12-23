import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { Intimacao, PrazoDaIntimacao } from '../../types/intimacao';

const { editar, remover } = vi.hoisted(() => ({ editar: vi.fn(), remover: vi.fn() }));
vi.mock('../../services/prazos', () => ({ prazosService: { editar, remover } }));
vi.mock('../../services/intimacoes', () => ({ intimacoesService: { criarPrazo: vi.fn() } }));

import { PrazosDaIntimacao } from './PrazosDaIntimacao';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const prazo = (id: string, dataFim: string): PrazoDaIntimacao => ({
  id, descricao: null, dias: 5, tipo_contagem: 'uteis', data_inicio: '2026-06-02', data_fim: dataFim,
  status: 'aberto', responsavel: null, calendario_confirmado: true,
});
const intimacao: Intimacao = {
  id: 'i1', oab_id: 'oab', numero_processo: null, numero_processo_mascara: null, sigla_tribunal: 'TRF6',
  nome_orgao: null, tipo_comunicacao: null, tipo_documento: null, nome_classe: null,
  data_disponibilizacao: '2026-06-01', texto: null, link: null, processo_id: null, processos: null,
  prazos: [prazo('p1', '2026-06-11'), prazo('p2', '2026-06-20')],
};

let container: HTMLDivElement;
let root: Root | null = null;
let onPrazoEditado: Mock<(p: PrazoDaIntimacao) => void>;
let onPrazoRemovido: Mock<(p: PrazoDaIntimacao) => void>;

async function montar() {
  container = document.createElement('div');
  document.body.append(container);
  const montado = createRoot(container);
  root = montado;
  onPrazoEditado = vi.fn<(p: PrazoDaIntimacao) => void>();
  onPrazoRemovido = vi.fn<(p: PrazoDaIntimacao) => void>();
  await act(async () => montado.render(createElement(PrazosDaIntimacao, {
    intimacao, hoje: '2026-06-01', onPrazoCriado: () => {}, onPrazoEditado, onPrazoRemovido,
  })));
}

const clicar = (alvo: Element, nome: string) => act(async () => {
  const b = [...alvo.querySelectorAll('button')].find(x => x.textContent === nome);
  if (!b) throw new Error(`botão ${nome} não está na tela`);
  b.click();
});
const item = (n: number) => container.querySelectorAll('li.prazo-item')[n];
const aviso = () => container.querySelector('p[role="status"]')!.textContent;

describe('PrazosDaIntimacao: editar e excluir', () => {
  beforeEach(() => {
    editar.mockReset();
    remover.mockReset();
  });
  afterEach(() => {
    const montado = root;
    root = null;
    if (montado) act(() => montado.unmount());
    container.remove();
  });

  it('cada prazo tem Editar e Excluir', async () => {
    await montar();
    expect([...item(0).querySelectorAll('button')].map(b => b.textContent)).toEqual(['Editar', 'Excluir']);
  });

  it('excluir avisa quem lista, anuncia e põe o foco no título da seção', async () => {
    await montar();
    remover.mockResolvedValueOnce(undefined);
    await clicar(item(1), 'Excluir');
    await clicar(item(1), 'Sim, excluir');

    expect(remover).toHaveBeenCalledWith('p2');
    expect(onPrazoRemovido).toHaveBeenCalledWith(intimacao.prazos[1]);
    expect(aviso()).toBe('Prazo de 20/06/2026 excluído.');
    expect(document.activeElement).toBe(container.querySelector('h3'));
  });

  it('editar entrega o prazo recalculado e anuncia o novo vencimento', async () => {
    await montar();
    const recalculado = { ...intimacao.prazos[0], dias: 15, data_fim: '2026-06-24' };
    editar.mockResolvedValueOnce(recalculado);
    await clicar(item(0), 'Editar');
    await act(async () => { item(0).querySelector('form')!.requestSubmit(); });

    expect(onPrazoEditado).toHaveBeenCalledWith(recalculado);
    expect(aviso()).toBe('Prazo atualizado: vence em 24/06/2026.');
  });
});

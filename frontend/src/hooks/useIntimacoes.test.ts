import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { Intimacao, PaginaDeIntimacoes, PrazoDaIntimacao } from '../types/intimacao';

const { listar } = vi.hoisted(() => ({ listar: vi.fn() }));
vi.mock('../services/intimacoes', () => ({ intimacoesService: { listar } }));

import { useIntimacoes } from './useIntimacoes';

// Marca o ambiente de teste para o act do React (sem ela, o React avisa).
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function intimacao(id: string): Intimacao {
  return {
    id, oab_id: 'oab', numero_processo: null, numero_processo_mascara: null, sigla_tribunal: null,
    nome_orgao: null, tipo_comunicacao: null, tipo_documento: null, nome_classe: null,
    data_disponibilizacao: '2026-12-01', texto: null, link: null, processo_id: null, processos: null, prazos: [],
  };
}

const prazo: PrazoDaIntimacao = {
  id: 'p1', descricao: null, dias: 15, tipo_contagem: 'uteis',
  data_inicio: '2026-12-02', data_fim: '2026-12-22', status: 'aberto', responsavel: null, calendario_confirmado: false,
};

function pagina(ids: string[], numero: number, temMais: boolean): PaginaDeIntimacoes {
  return { dados: ids.map(intimacao), pagina: numero, porPagina: 20, temMais };
}

type RetornoDoHook = ReturnType<typeof useIntimacoes>;

// Componente-sonda: monta o hook e entrega o retorno de cada render ao teste.
function Sonda({ expor }: { expor: (retorno: RetornoDoHook) => void }) {
  const retorno = useIntimacoes();
  useEffect(() => expor(retorno));
  return null;
}

let hook: RetornoDoHook;
let root: Root | null = null;

async function montarComPrimeiraPagina(ids: string[]) {
  listar.mockResolvedValueOnce(pagina(ids, 1, true));
  const montado = createRoot(document.createElement('div'));
  root = montado;
  await act(async () => montado.render(createElement(Sonda, { expor: (r: RetornoDoHook) => { hook = r; } })));
  expect(hook.intimacoes.map(i => i.id)).toEqual(ids);
}

const ids = () => hook.intimacoes.map(i => i.id);

describe('useIntimacoes: carregarMais', () => {
  beforeEach(() => {
    listar.mockReset();
  });
  afterEach(() => {
    const montado = root;
    root = null;
    if (montado) act(() => montado.unmount());
  });

  it('acrescenta a página à lista atual sem apagar um prazo salvo com a busca no ar', async () => {
    await montarComPrimeiraPagina(['a', 'b']);
    let soltarPagina2!: (p: PaginaDeIntimacoes) => void;
    listar.mockReturnValueOnce(new Promise<PaginaDeIntimacoes>((r) => { soltarPagina2 = r; }));

    let busca!: Promise<void>;
    act(() => { busca = hook.carregarMais(); });
    // Com a página 2 ainda no ar, um prazo é salvo na intimação "a".
    act(() => hook.adicionarPrazo('a', prazo));
    expect(hook.intimacoes[0].prazos).toEqual([prazo]);

    await act(async () => { soltarPagina2(pagina(['c', 'd'], 2, false)); await busca; });

    expect(ids()).toEqual(['a', 'b', 'c', 'd']);
    expect(hook.intimacoes[0].prazos).toEqual([prazo]);
    expect(hook.temMais).toBe(false);
    expect(hook.ultimaCarga).toEqual({ novas: 2, primeiraNova: 'c' });
  });

  it('não repete a intimação que a página seguinte traz de novo', async () => {
    await montarComPrimeiraPagina(['a', 'b']);
    // Uma intimação nova no topo empurrou o "b" para a página 2.
    listar.mockResolvedValueOnce(pagina(['b', 'c'], 2, false));

    await act(async () => { await hook.carregarMais(); });

    expect(ids()).toEqual(['a', 'b', 'c']);
    expect(hook.ultimaCarga).toEqual({ novas: 1, primeiraNova: 'c' });
  });

  it('chamada dupla antes do re-render não duplica a página', async () => {
    await montarComPrimeiraPagina(['a', 'b']);
    listar.mockResolvedValue(pagina(['c', 'd'], 2, false));

    // As duas chamadas saem do mesmo render, antes de a trava virar estado.
    const carregarMais = hook.carregarMais;
    await act(async () => { await Promise.all([carregarMais(), carregarMais()]); });

    expect(listar).toHaveBeenCalledTimes(3);
    expect(ids()).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('useIntimacoes: prazo editado e removido', () => {
  beforeEach(() => {
    listar.mockReset();
  });
  afterEach(() => {
    const montado = root;
    root = null;
    if (montado) act(() => montado.unmount());
  });

  it('o editado entra no lugar do antigo, só na intimação dele', async () => {
    await montarComPrimeiraPagina(['a', 'b']);
    act(() => hook.adicionarPrazo('a', prazo));
    act(() => hook.adicionarPrazo('a', { ...prazo, id: 'p2' }));

    const editado = { ...prazo, dias: 30, data_fim: '2027-02-10', calendario_confirmado: true };
    act(() => hook.atualizarPrazo('a', editado));

    expect(hook.intimacoes[0].prazos).toEqual([editado, { ...prazo, id: 'p2' }]);
    expect(hook.intimacoes[1].prazos).toEqual([]);
  });

  it('o removido sai da intimação dele', async () => {
    await montarComPrimeiraPagina(['a', 'b']);
    act(() => hook.adicionarPrazo('a', prazo));
    act(() => hook.adicionarPrazo('a', { ...prazo, id: 'p2' }));

    act(() => hook.removerPrazo('a', 'p1'));

    expect(hook.intimacoes[0].prazos.map(p => p.id)).toEqual(['p2']);
  });
});

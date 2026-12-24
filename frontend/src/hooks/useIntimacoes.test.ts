import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { FiltrosDaCaixa, Intimacao, PaginaDeIntimacoes, PrazoDaIntimacao } from '../types/intimacao';
import { FILTROS_VAZIOS } from '../utils/intimacao';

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

describe('useIntimacoes: filtros', () => {
  const soTJMG: FiltrosDaCaixa = { ...FILTROS_VAZIOS, tribunal: 'TJMG' };
  const semPrazo: FiltrosDaCaixa = { ...FILTROS_VAZIOS, prazo: 'sem' };

  function SondaComFiltros({ filtros, expor }: { filtros: FiltrosDaCaixa; expor: (retorno: RetornoDoHook) => void }) {
    const retorno = useIntimacoes(filtros);
    useEffect(() => expor(retorno));
    return null;
  }

  const expor = (r: RetornoDoHook) => { hook = r; };
  const renderizar = (montado: Root, filtros: FiltrosDaCaixa) =>
    montado.render(createElement(SondaComFiltros, { filtros, expor }));

  beforeEach(() => {
    listar.mockReset();
    root = createRoot(document.createElement('div'));
  });
  afterEach(() => {
    const montado = root;
    root = null;
    if (montado) act(() => montado.unmount());
  });

  it('passa os filtros à API na primeira página e no carregar mais', async () => {
    listar.mockResolvedValueOnce(pagina(['a'], 1, true)).mockResolvedValueOnce(pagina(['b'], 2, false));
    await act(async () => renderizar(root!, soTJMG));

    await act(async () => { await hook.carregarMais(); });

    expect(listar.mock.calls).toEqual([[1, 20, soTJMG], [2, 20, soTJMG]]);
    expect(ids()).toEqual(['a', 'b']);
  });

  it('trocar o filtro recomeça da primeira página, com a lista e o temMais do filtro novo', async () => {
    listar.mockResolvedValueOnce(pagina(['a'], 1, true)).mockResolvedValueOnce(pagina(['b'], 2, true));
    await act(async () => renderizar(root!, FILTROS_VAZIOS));
    await act(async () => { await hook.carregarMais(); });
    expect(hook.pagina).toBe(2);

    listar.mockResolvedValueOnce(pagina(['x'], 1, false));
    await act(async () => renderizar(root!, semPrazo));

    expect(listar.mock.calls.at(-1)).toEqual([1, 20, semPrazo]);
    expect(ids()).toEqual(['x']);
    expect(hook.pagina).toBe(1);
    expect(hook.temMais).toBe(false);
    expect(hook.ultimaCarga).toBeNull();
  });

  it('a resposta atrasada do filtro anterior não regrava a lista do filtro novo', async () => {
    let soltarAntiga!: (p: PaginaDeIntimacoes) => void;
    listar.mockReturnValueOnce(new Promise<PaginaDeIntimacoes>((r) => { soltarAntiga = r; }));
    act(() => renderizar(root!, FILTROS_VAZIOS));

    listar.mockResolvedValueOnce(pagina(['so-tjmg'], 1, false));
    await act(async () => renderizar(root!, soTJMG));
    expect(ids()).toEqual(['so-tjmg']);

    await act(async () => { soltarAntiga(pagina(['de-todos'], 1, true)); });

    expect(ids()).toEqual(['so-tjmg']);
    expect(hook.temMais).toBe(false);
    expect(hook.loading).toBe(false);
  });

  it('o erro atrasado do filtro anterior não aparece sobre a lista nova', async () => {
    let falharAntiga!: (e: Error) => void;
    listar.mockReturnValueOnce(new Promise<PaginaDeIntimacoes>((_, rej) => { falharAntiga = rej; }));
    act(() => renderizar(root!, FILTROS_VAZIOS));
    listar.mockResolvedValueOnce(pagina(['so-tjmg'], 1, false));
    await act(async () => renderizar(root!, soTJMG));

    const erroDoConsole = vi.spyOn(console, 'error').mockImplementation(() => {});
    await act(async () => { falharAntiga(new Error('rede')); });
    erroDoConsole.mockRestore();

    expect(hook.error).toBeNull();
    expect(ids()).toEqual(['so-tjmg']);
  });

  it('o carregar mais no ar quando o filtro muda é descartado', async () => {
    listar.mockResolvedValueOnce(pagina(['a'], 1, true));
    await act(async () => renderizar(root!, FILTROS_VAZIOS));
    let soltarPagina2!: (p: PaginaDeIntimacoes) => void;
    listar.mockReturnValueOnce(new Promise<PaginaDeIntimacoes>((r) => { soltarPagina2 = r; }));
    let busca!: Promise<void>;
    act(() => { busca = hook.carregarMais(); });
    expect(hook.carregandoMais).toBe(true);

    listar.mockResolvedValueOnce(pagina(['x'], 1, true));
    await act(async () => renderizar(root!, semPrazo));
    expect(hook.carregandoMais).toBe(false);

    await act(async () => { soltarPagina2(pagina(['b'], 2, false)); await busca; });

    expect(ids()).toEqual(['x']);
    expect(hook.pagina).toBe(1);
    expect(hook.temMais).toBe(true);
    expect(hook.ultimaCarga).toBeNull();
  });
});

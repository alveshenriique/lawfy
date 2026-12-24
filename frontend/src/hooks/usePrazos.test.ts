import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StrictMode, act, createElement, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { PaginaDePrazos, PrazoDaAgenda, PrazoDaIntimacao, StatusPrazo } from '../types/intimacao';

const { listar } = vi.hoisted(() => ({ listar: vi.fn() }));
vi.mock('../services/prazos', () => ({ prazosService: { listar } }));

import { POR_PAGINA_ABERTOS, usePrazos } from './usePrazos';

// Marca o ambiente de teste para o act do React (sem ela, o React avisa).
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function prazo(n: number, status: StatusPrazo = 'aberto'): PrazoDaAgenda {
  return {
    id: `p${n}`, intimacao_id: `i${n}`, criado_em: '2026-12-01T12:00:00Z', descricao: null, dias: 15,
    tipo_contagem: 'uteis', data_inicio: '2026-12-01', data_fim: `2027-01-${String(n).padStart(2, '0')}`,
    status, responsavel: null, calendario_confirmado: false, intimacao: null,
  };
}

// O "servidor": a lista do filtro, ordenada e paginada como a API.
let noServidor: PrazoDaAgenda[];
function paginaDoServidor(pagina: number, porPagina: number): PaginaDePrazos {
  const de = (pagina - 1) * porPagina;
  const fatia = noServidor.slice(de, de + porPagina + 1);
  return { dados: fatia.slice(0, porPagina), pagina, porPagina, temMais: fatia.length > porPagina };
}

type RetornoDoHook = ReturnType<typeof usePrazos>;

function Sonda({ filtro, expor }: { filtro: StatusPrazo; expor: (retorno: RetornoDoHook) => void }) {
  const retorno = usePrazos(filtro);
  useEffect(() => expor(retorno));
  return null;
}

let hook: RetornoDoHook;
let root: Root | null = null;
const expor = (r: RetornoDoHook) => { hook = r; };

async function montar(filtro: StatusPrazo, estrito = false) {
  const montado = createRoot(document.createElement('div'));
  root = montado;
  const sonda = createElement(Sonda, { filtro, expor });
  await act(async () => montado.render(estrito ? createElement(StrictMode, null, sonda) : sonda));
}

describe('usePrazos', () => {
  beforeEach(() => {
    listar.mockReset();
    listar.mockImplementation(async (pagina: number, porPagina: number) => paginaDoServidor(pagina, porPagina));
    noServidor = Array.from({ length: 30 }, (_, i) => prazo(i + 1));
  });
  afterEach(() => {
    const montado = root;
    root = null;
    if (montado) act(() => montado.unmount());
  });

  it('abertos vêm numa página só, no limite da rota', async () => {
    await montar('aberto');
    expect(listar).toHaveBeenCalledTimes(1);
    expect(listar).toHaveBeenCalledWith(1, POR_PAGINA_ABERTOS, 'aberto');
    expect(POR_PAGINA_ABERTOS).toBe(100);
    expect(hook.prazos).toHaveLength(30);
    expect(hook.temMais).toBe(false);
  });

  it('marcar um aberto só troca o status dele na lista, sem pedir nada ao servidor', async () => {
    await montar('aberto');
    act(() => hook.atualizarPrazo({ ...prazo(3), status: 'cumprido' }));
    expect(hook.prazos).toHaveLength(30);
    expect(hook.prazos.find(p => p.id === 'p3')?.status).toBe('cumprido');
    expect(listar).toHaveBeenCalledTimes(1);
  });

  it('editar troca o prazo e volta a lista à ordem da API; a fronteira continua a do que a API entregou', async () => {
    await montar('aberto');
    expect(hook.fronteira).toBe('2027-01-30');
    // p3 passa a vencer depois de todos e depois da fronteira.
    act(() => hook.atualizarPrazo({ ...prazo(3), dias: 40, data_fim: '2027-03-01' }));
    expect(hook.prazos.map(p => p.id).slice(-2)).toEqual(['p30', 'p3']);
    expect(hook.prazos.find(p => p.id === 'p3')).toMatchObject({ dias: 40, data_fim: '2027-03-01' });
    expect(hook.fronteira).toBe('2027-01-30');
    expect(listar).toHaveBeenCalledTimes(1);
  });

  it('excluir tira o prazo da lista sem pedir nada ao servidor', async () => {
    await montar('aberto');
    act(() => hook.removerPrazo('p30'));
    expect(hook.prazos).toHaveLength(29);
    expect(hook.prazos.some(p => p.id === 'p30')).toBe(false);
    expect(hook.fronteira).toBe('2027-01-30');
    expect(listar).toHaveBeenCalledTimes(1);
  });

  it('concluídos paginam de 20 em 20, sem repetir', async () => {
    noServidor = Array.from({ length: 25 }, (_, i) => prazo(i + 1, 'cumprido'));
    await montar('cumprido');
    expect(listar).toHaveBeenLastCalledWith(1, 20, 'cumprido');
    expect(hook.prazos).toHaveLength(20);
    expect(hook.temMais).toBe(true);

    // Um cumprido novo entra no começo: a página 2 repete o p20, que não entra de novo.
    noServidor = [prazo(0, 'cumprido'), ...noServidor];
    await act(async () => { await hook.carregarMais(); });

    expect(listar).toHaveBeenLastCalledWith(2, 20, 'cumprido');
    const ids = hook.prazos.map(p => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(25);
    expect(hook.temMais).toBe(false);
    expect(hook.ultimaCarga).toEqual({ novos: 5, primeiroNovo: 'p21' });
  });

  it('o PATCH devolve só o prazo: o contexto da intimação continua o que estava', async () => {
    noServidor[0] = { ...prazo(1), intimacao: {
      id: 'i1', numero_processo: null, numero_processo_mascara: '5001234-56', sigla_tribunal: 'TJMG',
      nome_orgao: null, tipo_comunicacao: null, data_disponibilizacao: '2026-12-01', processos: null,
    } };
    await montar('aberto');
    const linha: PrazoDaIntimacao = {
      id: 'p1', descricao: null, dias: 15, tipo_contagem: 'uteis',
      data_inicio: '2026-12-01', data_fim: '2027-01-01', status: 'perdido', responsavel: null, calendario_confirmado: false,
    };
    act(() => hook.atualizarPrazo(linha));
    expect(hook.prazos[0].status).toBe('perdido');
    expect(hook.prazos[0].intimacao?.numero_processo_mascara).toBe('5001234-56');
  });

  it('no StrictMode, a resposta atrasada da carga repetida não regrava um prazo já marcado', async () => {
    // O StrictMode pede a primeira página duas vezes. A primeira resposta chega
    // por último, com o retrato de antes da marcação.
    const retratoAntigo = paginaDoServidor(1, POR_PAGINA_ABERTOS);
    let soltarAntiga!: (p: PaginaDePrazos) => void;
    listar.mockReset();
    listar
      .mockReturnValueOnce(new Promise<PaginaDePrazos>((r) => { soltarAntiga = r; }))
      .mockImplementation(async (pagina: number, porPagina: number) => paginaDoServidor(pagina, porPagina));
    await montar('aberto', true);
    expect(listar).toHaveBeenCalledTimes(2);
    expect(hook.loading).toBe(false);

    act(() => hook.atualizarPrazo({ ...prazo(3), status: 'cumprido' }));
    await act(async () => { soltarAntiga(retratoAntigo); });

    expect(hook.prazos.find(p => p.id === 'p3')?.status).toBe('cumprido');
  });

  it('erro na primeira carga mostra o erro, e o repetir carrega', async () => {
    listar.mockRejectedValueOnce(new Error('rede'));
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    await montar('aberto');
    expect(hook.error).toBe('Não foi possível carregar os prazos.');
    expect(hook.loading).toBe(false);

    await act(async () => { await hook.refresh(); });
    expect(hook.error).toBeNull();
    expect(hook.prazos).toHaveLength(30);
  });
});

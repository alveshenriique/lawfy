import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StrictMode, act, createElement, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { AxiosError, AxiosHeaders } from 'axios';
import type { Compromisso, DadosDoCompromisso } from '../types/compromisso';
import type { ResultadoDaGravacao } from '../utils/compromisso';

const { listar, criar, atualizar, remover } = vi.hoisted(() => ({
  listar: vi.fn(), criar: vi.fn(), atualizar: vi.fn(), remover: vi.fn(),
}));
vi.mock('../services/compromissos', () => ({ compromissosService: { listar, criar, atualizar, remover } }));

import { useCompromissos } from './useCompromissos';

// Marca o ambiente de teste para o act do React (sem ela, o React avisa).
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function compromisso(id: string, data: string, horaInicio: string | null = null): Compromisso {
  return {
    id, tipo: 'reuniao', titulo: `C ${id}`, data, horaInicio, horaFim: null, local: null, descricao: null,
    processoId: null, clienteId: null, lembreteDias: null, criadoEm: '2026-12-20T13:00:00Z',
  };
}

const dados: DadosDoCompromisso = {
  tipo: 'reuniao', titulo: 'Novo', data: '2027-01-15', horaInicio: null, horaFim: null, local: null, descricao: null,
  processoId: null, clienteId: null, lembreteDias: null,
};

const JANEIRO = { inicio: '2027-01-01', fim: '2027-01-31' };
const FEVEREIRO = { inicio: '2027-02-01', fim: '2027-02-28' };

// O "servidor": os compromissos de cada período, pela data de início do período.
let doServidor: Record<string, Compromisso[]>;

// Uma resposta que só chega quando o teste solta.
function adiada<T>() {
  let soltar!: (valor: T) => void;
  let falhar!: (erro: unknown) => void;
  const promessa = new Promise<T>((r, f) => { soltar = r; falhar = f; });
  return { promessa, soltar, falhar };
}

function erroHttp(status: number, data: unknown) {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError('falhou', 'ERR_BAD_RESPONSE', config, null, { status, statusText: '', data, headers: {}, config });
}
const semResposta = () => new AxiosError('Network Error', 'ERR_NETWORK', { headers: new AxiosHeaders() });

type RetornoDoHook = ReturnType<typeof useCompromissos>;

function Sonda({ inicio, fim, expor }: { inicio: string; fim: string; expor: (r: RetornoDoHook) => void }) {
  const retorno = useCompromissos(inicio, fim);
  useEffect(() => expor(retorno));
  return null;
}

let hook: RetornoDoHook;
let root: Root | null = null;
const expor = (r: RetornoDoHook) => { hook = r; };

async function montar(periodo: { inicio: string; fim: string }, estrito = false) {
  const montado = root ?? createRoot(document.createElement('div'));
  root = montado;
  const sonda = createElement(Sonda, { ...periodo, expor });
  await act(async () => montado.render(estrito ? createElement(StrictMode, null, sonda) : sonda));
}

const ids = () => hook.compromissos.map(c => c.id);

// Registra CADA renderização, não só a última: o que o hook devolveu em cada uma,
// com o período que foi pedido nela.
interface Retrato { inicio: string; ids: string[]; loading: boolean; error: string | null }
let retratos: Retrato[] = [];
function Registro({ inicio, fim }: { inicio: string; fim: string }) {
  const r = useCompromissos(inicio, fim);
  retratos.push({ inicio, ids: r.compromissos.map(c => c.id), loading: r.loading, error: r.error });
  return null;
}
async function montarRegistro(periodo: { inicio: string; fim: string }) {
  const montado = root ?? createRoot(document.createElement('div'));
  root = montado;
  await act(async () => montado.render(createElement(Registro, periodo)));
}
const DE_JANEIRO = ['a', 'b'];
const doPeriodoErrado = (r: Retrato) => r.inicio === FEVEREIRO.inicio && r.ids.some(id => DE_JANEIRO.includes(id));
// Deixa a sincronização disparada pela gravação terminar.
const assentar = () => act(async () => {});

describe('useCompromissos', () => {
  beforeEach(() => {
    doServidor = {
      '2027-01-01': [compromisso('a', '2027-01-05', '09:00'), compromisso('b', '2027-01-20')],
      '2027-02-01': [compromisso('f', '2027-02-10', '10:00')],
    };
    listar.mockReset().mockImplementation(async (inicio: string) => [...(doServidor[inicio] ?? [])]);
    criar.mockReset();
    atualizar.mockReset();
    remover.mockReset();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    const montado = root;
    root = null;
    if (montado) act(() => montado.unmount());
    vi.restoreAllMocks();
  });

  describe('carga do período', () => {
    it('carrega ao montar, com o loading até a resposta', async () => {
      const resposta = adiada<Compromisso[]>();
      listar.mockReturnValueOnce(resposta.promessa);
      await montar(JANEIRO);
      expect(hook.loading).toBe(true);
      expect(listar).toHaveBeenCalledWith('2027-01-01', '2027-01-31');

      await act(async () => { resposta.soltar(doServidor['2027-01-01']); });
      expect(hook.loading).toBe(false);
      expect(hook.error).toBeNull();
      expect(ids()).toEqual(['a', 'b']);
    });

    it('trocar o período esvazia a lista na hora: o mês anterior não fica sob o título novo', async () => {
      await montar(JANEIRO);
      const fevereiro = adiada<Compromisso[]>();
      listar.mockReturnValueOnce(fevereiro.promessa);
      await montar(FEVEREIRO);
      expect(hook.loading).toBe(true);
      expect(hook.compromissos).toEqual([]);

      await act(async () => { fevereiro.soltar(doServidor['2027-02-01']); });
      expect(ids()).toEqual(['f']);
    });

    it('trocar o período e a carga falhar: erro com a lista vazia, nunca a do mês anterior', async () => {
      await montar(JANEIRO);
      listar.mockRejectedValueOnce(new Error('rede'));
      await montar(FEVEREIRO);
      expect(hook.error).toBe('Não foi possível carregar os compromissos.');
      expect(hook.loading).toBe(false);
      expect(hook.compromissos).toEqual([]);
    });

    it('nenhuma renderização devolve o mês anterior sob o período novo, nem sem loading antes dos dados dele', async () => {
      retratos = [];
      await montarRegistro(JANEIRO);
      expect(retratos.at(-1)).toMatchObject({ inicio: JANEIRO.inicio, ids: DE_JANEIRO, loading: false });

      const fevereiro = adiada<Compromisso[]>();
      listar.mockReturnValueOnce(fevereiro.promessa);
      const antesDaTroca = retratos.length;
      await montarRegistro(FEVEREIRO);
      const daTroca = retratos.slice(antesDaTroca);
      // A primeira renderização com o período novo já sai vazia e carregando.
      expect(daTroca[0]).toEqual({ inicio: FEVEREIRO.inicio, ids: [], loading: true, error: null });
      expect(daTroca.every(r => r.ids.length === 0 && r.loading)).toBe(true);

      await act(async () => { fevereiro.soltar(doServidor['2027-02-01']); });
      expect(retratos.some(doPeriodoErrado)).toBe(false);
      expect(retratos.at(-1)).toMatchObject({ inicio: FEVEREIRO.inicio, ids: ['f'], loading: false });
    });

    it('o erro do período anterior também não aparece sob o novo', async () => {
      retratos = [];
      listar.mockRejectedValueOnce(new Error('rede'));
      await montarRegistro(JANEIRO);
      expect(retratos.at(-1)?.error).toBe('Não foi possível carregar os compromissos.');

      const fevereiro = adiada<Compromisso[]>();
      listar.mockReturnValueOnce(fevereiro.promessa);
      const antesDaTroca = retratos.length;
      await montarRegistro(FEVEREIRO);
      expect(retratos.slice(antesDaTroca).every(r => r.error === null && r.loading)).toBe(true);
    });

    // A guarda da resposta superada é provada no teste seguinte (janeiro chega depois de fevereiro); aqui a derivação do período também barra.
    it('janeiro respondendo depois da troca, com fevereiro no ar: não desliga o loading nem mostra "nenhum"', async () => {
      retratos = [];
      const janeiro = adiada<Compromisso[]>();
      const fevereiro = adiada<Compromisso[]>();
      listar.mockReturnValueOnce(janeiro.promessa).mockReturnValueOnce(fevereiro.promessa);
      await montarRegistro(JANEIRO);
      await montarRegistro(FEVEREIRO);

      const antesDeJaneiro = retratos.length;
      await act(async () => { janeiro.soltar(doServidor['2027-01-01']); });
      // Fevereiro segue carregando: nenhuma renderização com loading desligado e lista vazia.
      expect(retratos.slice(antesDeJaneiro).every(r => r.loading && r.ids.length === 0)).toBe(true);
      expect(retratos.at(-1)).toMatchObject({ inicio: FEVEREIRO.inicio, ids: [], loading: true });

      await act(async () => { fevereiro.soltar(doServidor['2027-02-01']); });
      expect(retratos.some(doPeriodoErrado)).toBe(false);
      expect(retratos.at(-1)).toMatchObject({ ids: ['f'], loading: false });
    });

    it('a resposta atrasada do período anterior é ignorada', async () => {
      const janeiro = adiada<Compromisso[]>();
      listar.mockReturnValueOnce(janeiro.promessa);
      await montar(JANEIRO);
      await montar(FEVEREIRO);
      await act(async () => { janeiro.soltar(doServidor['2027-01-01']); });
      expect(ids()).toEqual(['f']);
      expect(hook.loading).toBe(false);
    });

    it('a falha atrasada do período anterior também é ignorada', async () => {
      const janeiro = adiada<Compromisso[]>();
      listar.mockReturnValueOnce(janeiro.promessa);
      await montar(JANEIRO);
      await montar(FEVEREIRO);
      await act(async () => { janeiro.falhar(new Error('rede')); });
      expect(hook.error).toBeNull();
      expect(ids()).toEqual(['f']);
    });

    it('no StrictMode, a carga repetida deixa a lista e o loading certos', async () => {
      await montar(JANEIRO, true);
      expect(hook.loading).toBe(false);
      expect(ids()).toEqual(['a', 'b']);
    });

    it('erro na carga mostra o erro, e o repetir carrega com o loading', async () => {
      listar.mockRejectedValueOnce(new Error('rede'));
      await montar(JANEIRO);
      expect(hook.error).toBe('Não foi possível carregar os compromissos.');
      expect(hook.compromissos).toEqual([]);

      const repetida = adiada<Compromisso[]>();
      listar.mockReturnValueOnce(repetida.promessa);
      act(() => { void hook.refresh(); });
      expect(hook.loading).toBe(true);
      expect(hook.error).toBeNull();
      await act(async () => { repetida.soltar(doServidor['2027-01-01']); });
      expect(hook.loading).toBe(false);
      expect(ids()).toEqual(['a', 'b']);
    });
  });

  describe('depois de cada gravação, a lista vem de novo do servidor', () => {
    it('criar: devolve o criado e pede o período atual de novo, sem loading nem lista vazia no meio', async () => {
      await montar(JANEIRO);
      const novo = compromisso('n', '2027-01-05', '08:00');
      criar.mockImplementationOnce(async () => {
        doServidor['2027-01-01'] = [novo, ...doServidor['2027-01-01']];
        return novo;
      });
      const recarga = adiada<Compromisso[]>();
      listar.mockReturnValueOnce(recarga.promessa);

      let resultado: ResultadoDaGravacao | undefined;
      await act(async () => { resultado = await hook.criar(dados); });
      expect(criar).toHaveBeenCalledWith(dados);
      expect(resultado).toEqual({ ok: true, compromisso: novo });
      expect(listar).toHaveBeenCalledTimes(2);
      expect(listar).toHaveBeenLastCalledWith('2027-01-01', '2027-01-31');
      // Enquanto a recarga não volta, a lista de antes segue na tela.
      expect(hook.loading).toBe(false);
      expect(ids()).toEqual(['a', 'b']);

      await act(async () => { recarga.soltar([...doServidor['2027-01-01']]); });
      expect(ids()).toEqual(['n', 'a', 'b']);
    });

    it('criar fora do período: a recarga do período atual não o traz', async () => {
      await montar(JANEIRO);
      criar.mockImplementationOnce(async () => {
        const fora = compromisso('n', '2027-02-03');
        doServidor['2027-02-01'] = [...doServidor['2027-02-01'], fora];
        return fora;
      });
      await act(async () => { await hook.criar(dados); });
      await assentar();
      expect(ids()).toEqual(['a', 'b']);
    });

    it('atualizar: remarcado para outro mês, sai da lista pela recarga', async () => {
      await montar(JANEIRO);
      atualizar.mockImplementationOnce(async () => {
        const remarcado = compromisso('a', '2027-02-02');
        doServidor['2027-01-01'] = doServidor['2027-01-01'].filter(c => c.id !== 'a');
        return remarcado;
      });
      let resultado: ResultadoDaGravacao | undefined;
      await act(async () => { resultado = await hook.atualizar('a', { data: '2027-02-02' }); });
      await assentar();
      expect(atualizar).toHaveBeenCalledWith('a', { data: '2027-02-02' });
      expect(resultado).toMatchObject({ ok: true, compromisso: { id: 'a', data: '2027-02-02' } });
      expect(ids()).toEqual(['b']);
    });

    it('remover: apaga e a recarga o tira da lista', async () => {
      await montar(JANEIRO);
      remover.mockImplementationOnce(async () => {
        doServidor['2027-01-01'] = doServidor['2027-01-01'].filter(c => c.id !== 'a');
      });
      let resultado: unknown;
      await act(async () => { resultado = await hook.remover('a'); });
      await assentar();
      expect(remover).toHaveBeenCalledWith('a');
      expect(resultado).toEqual({ ok: true });
      expect(ids()).toEqual(['b']);
    });

    it('criado durante a carga do período não some quando o retrato antigo chega depois', async () => {
      const antiga = adiada<Compromisso[]>();
      listar.mockReturnValueOnce(antiga.promessa);
      await montar(JANEIRO);
      const novo = compromisso('n', '2027-01-15');
      criar.mockImplementationOnce(async () => {
        doServidor['2027-01-01'] = [...doServidor['2027-01-01'], novo];
        return novo;
      });

      await act(async () => { await hook.criar(dados); });
      await assentar();
      // O retrato de antes da gravação chega por último e é ignorado.
      await act(async () => { antiga.soltar([compromisso('a', '2027-01-05', '09:00')]); });
      expect(ids()).toEqual(['a', 'b', 'n']);
      expect(hook.loading).toBe(false);
    });

    it('removido durante a carga do período não volta quando o retrato antigo chega depois', async () => {
      const antiga = adiada<Compromisso[]>();
      listar.mockReturnValueOnce(antiga.promessa);
      await montar(JANEIRO);
      remover.mockImplementationOnce(async () => {
        doServidor['2027-01-01'] = doServidor['2027-01-01'].filter(c => c.id !== 'a');
      });

      await act(async () => { await hook.remover('a'); });
      await assentar();
      await act(async () => { antiga.soltar([compromisso('a', '2027-01-05', '09:00'), compromisso('b', '2027-01-20')]); });
      expect(ids()).toEqual(['b']);
    });

    it('gravação que volta depois de trocar o período recarrega o período novo, não o antigo', async () => {
      await montar(JANEIRO);
      const gravacao = adiada<Compromisso>();
      criar.mockReturnValueOnce(gravacao.promessa);
      let pedido!: Promise<ResultadoDaGravacao>;
      act(() => { pedido = hook.criar(dados); });
      await montar(FEVEREIRO);
      listar.mockClear();

      await act(async () => { gravacao.soltar(compromisso('n', '2027-01-15')); await pedido; });
      await assentar();
      expect(listar).toHaveBeenCalledWith('2027-02-01', '2027-02-28');
      expect(listar).not.toHaveBeenCalledWith('2027-01-01', '2027-01-31');
      expect(ids()).toEqual(['f']);
    });

    it('recarga que falha depois de gravar: a lista fica, e o erro é o da recarga, não o da carga', async () => {
      await montar(JANEIRO);
      criar.mockResolvedValueOnce(compromisso('n', '2027-01-15'));
      listar.mockRejectedValueOnce(new Error('rede'));
      let resultado: ResultadoDaGravacao | undefined;
      await act(async () => { resultado = await hook.criar(dados); });
      await assentar();
      expect(resultado?.ok).toBe(true);
      expect(hook.error).toBeNull();
      expect(hook.loading).toBe(false);
      expect(hook.erroAoRecarregar).toBe('Não foi possível atualizar os compromissos. A agenda pode estar desatualizada.');
      expect(ids()).toEqual(['a', 'b']);
    });

    it('recarregar depois da recarga que falhou: sem loading, e o sucesso traz a lista e limpa o erro', async () => {
      await montar(JANEIRO);
      criar.mockResolvedValueOnce(compromisso('n', '2027-01-15'));
      listar.mockRejectedValueOnce(new Error('rede'));
      await act(async () => { await hook.criar(dados); });
      await assentar();

      const resposta = adiada<Compromisso[]>();
      listar.mockReturnValueOnce(resposta.promessa);
      await act(async () => { void hook.recarregar(); });
      // A lista segue na tela enquanto tenta.
      expect(hook.loading).toBe(false);
      expect(ids()).toEqual(['a', 'b']);
      await act(async () => { resposta.soltar([compromisso('a', '2027-01-10'), compromisso('n', '2027-01-15')]); });
      expect(hook.erroAoRecarregar).toBeNull();
      expect(hook.error).toBeNull();
      expect(ids()).toEqual(['a', 'n']);
    });

    it('recarregar que falha de novo: segue sem bloquear a lista', async () => {
      await montar(JANEIRO);
      criar.mockResolvedValueOnce(compromisso('n', '2027-01-15'));
      listar.mockRejectedValueOnce(new Error('rede')).mockRejectedValueOnce(new Error('rede'));
      await act(async () => { await hook.criar(dados); });
      await assentar();
      await act(async () => { await hook.recarregar(); });
      expect(hook.error).toBeNull();
      expect(hook.erroAoRecarregar).not.toBeNull();
      expect(ids()).toEqual(['a', 'b']);
    });

    it('sem lista carregada (a primeira carga falhou), a recarga que falha segue como erro da carga', async () => {
      listar.mockReset().mockRejectedValueOnce(new Error('rede')).mockRejectedValueOnce(new Error('rede'));
      await montar(JANEIRO);
      expect(hook.error).toBe('Não foi possível carregar os compromissos.');
      criar.mockResolvedValueOnce(compromisso('n', '2027-01-15'));
      await act(async () => { await hook.criar(dados); });
      await assentar();
      expect(hook.error).toBe('Não foi possível carregar os compromissos.');
      expect(hook.erroAoRecarregar).toBeNull();
    });

    it('sincronização que supera a primeira carga e falha: erro da carga, não uma lista vazia como se estivesse em dia', async () => {
      const primeira = adiada<Compromisso[]>();
      listar.mockReset().mockReturnValueOnce(primeira.promessa).mockRejectedValueOnce(new Error('rede'));
      await montar(JANEIRO);
      criar.mockResolvedValueOnce(compromisso('n', '2027-01-15'));
      await act(async () => { await hook.criar(dados); });
      await assentar();
      expect(hook.loading).toBe(false);
      expect(hook.error).toBe('Não foi possível carregar os compromissos.');
      expect(hook.erroAoRecarregar).toBeNull();
    });

    it('recarregar diz como terminou: ok, falhou ou superada por uma carga mais nova', async () => {
      await montar(JANEIRO);
      let fim: string | undefined;
      await act(async () => { fim = await hook.recarregar(); });
      expect(fim).toBe('ok');

      listar.mockRejectedValueOnce(new Error('rede'));
      await act(async () => { fim = await hook.recarregar(); });
      expect(fim).toBe('falhou');

      const antiga = adiada<Compromisso[]>();
      listar.mockReturnValueOnce(antiga.promessa);
      let pendente: Promise<string> | undefined;
      await act(async () => { pendente = hook.recarregar(); });
      await montar(FEVEREIRO);
      await act(async () => { antiga.soltar([compromisso('x', '2027-01-02')]); });
      expect(await pendente).toBe('superada');
    });

    it('trocar de período limpa o erro da recarga', async () => {
      await montar(JANEIRO);
      criar.mockResolvedValueOnce(compromisso('n', '2027-01-15'));
      listar.mockRejectedValueOnce(new Error('rede'));
      await act(async () => { await hook.criar(dados); });
      await assentar();
      expect(hook.erroAoRecarregar).not.toBeNull();
      await montar(FEVEREIRO);
      expect(hook.erroAoRecarregar).toBeNull();
    });
  });

  describe('erro da gravação, já traduzido para o form', () => {
    it('criar sem resposta: avisa que pode ter gravado, e a recarga mostra o que o servidor tem', async () => {
      await montar(JANEIRO);
      const talvez = compromisso('n', '2027-01-15');
      criar.mockImplementationOnce(async () => {
        // Gravou, mas a resposta se perdeu.
        doServidor['2027-01-01'] = [...doServidor['2027-01-01'], talvez];
        throw semResposta();
      });
      let resultado: ResultadoDaGravacao | undefined;
      await act(async () => { resultado = await hook.criar(dados); });
      await assentar();
      expect(resultado).toEqual({ ok: false, erro: {
        mensagem: 'Sem resposta do servidor, e o compromisso pode ter sido salvo mesmo assim. Confira a agenda antes de tentar de novo, para não duplicar o compromisso.',
        campos: {},
      } });
      expect(ids()).toEqual(['a', 'b', 'n']);
    });

    it('400 com o campo apontado: o campo vem marcado', async () => {
      await montar(JANEIRO);
      criar.mockRejectedValueOnce(erroHttp(400, { error: 'Erro de validação', details: [{ campo: 'horaFim', mensagem: 'x' }] }));
      let resultado: ResultadoDaGravacao | undefined;
      await act(async () => { resultado = await hook.criar(dados); });
      expect(resultado).toEqual({ ok: false, erro: {
        mensagem: 'O compromisso não foi salvo. Confira os campos destacados.',
        campos: { horaFim: 'Hora inválida, use HH:MM' },
      } });
    });

    it('criar com o processo recusado (403): aponta o processo enviado', async () => {
      await montar(JANEIRO);
      criar.mockRejectedValueOnce(erroHttp(403, { erro: 'Processo ou cliente não encontrado, ou sem permissão' }));
      let resultado: ResultadoDaGravacao | undefined;
      await act(async () => { resultado = await hook.criar({ ...dados, processoId: 7 }); });
      expect(resultado).toEqual({ ok: false, erro: {
        mensagem: 'O compromisso não foi salvo: o processo ou o cliente vinculado não está mais disponível para você. Troque o vínculo para "Nenhum" ou escolha outro, e salve de novo.',
        campos: { processoId: 'Este processo não está mais disponível para você; troque o vínculo para "Nenhum" ou escolha outro' },
      } });
    });

    it('atualizar sem resposta que gravou: a recarga traz o que o servidor tem', async () => {
      await montar(JANEIRO);
      atualizar.mockImplementationOnce(async () => {
        // Remarcou para fevereiro, mas a resposta se perdeu.
        doServidor['2027-01-01'] = doServidor['2027-01-01'].filter(c => c.id !== 'a');
        throw semResposta();
      });
      let resultado: ResultadoDaGravacao | undefined;
      await act(async () => { resultado = await hook.atualizar('a', { data: '2027-02-02' }); });
      await assentar();
      expect(resultado).toEqual({ ok: false, erro: { mensagem: 'Não foi possível confirmar a edição agora. Tente de novo.', campos: {} } });
      expect(listar).toHaveBeenCalledTimes(2);
      expect(ids()).toEqual(['b']);
    });

    it('atualizar com o vínculo recusado (403): aponta o vínculo enviado', async () => {
      await montar(JANEIRO);
      atualizar.mockRejectedValueOnce(erroHttp(403, { erro: 'Processo ou cliente não encontrado, ou sem permissão' }));
      let resultado: ResultadoDaGravacao | undefined;
      await act(async () => { resultado = await hook.atualizar('a', { ...dados, clienteId: 99 }); });
      expect(resultado).toMatchObject({ ok: false, erro: { campos: { clienteId: expect.stringContaining('"Nenhum"') } } });
      expect(ids()).toEqual(['a', 'b']);
    });

    it('remover que falha: devolve o erro traduzido, sem rejeitar, e a lista vem de novo do servidor', async () => {
      await montar(JANEIRO);
      remover.mockRejectedValueOnce(erroHttp(404, { erro: 'Compromisso não encontrado' }));
      let resultado: unknown;
      await act(async () => { resultado = await hook.remover('a'); });
      await assentar();
      expect(resultado).toEqual({ ok: false, erro: 'Este compromisso já não existe. Recarregue a agenda.' });
      expect(listar).toHaveBeenCalledTimes(2);
      expect(ids()).toEqual(['a', 'b']);
    });

    it('remover sem resposta: avisa que pode não ter sido excluído, e recarrega para conferir', async () => {
      await montar(JANEIRO);
      remover.mockRejectedValueOnce(semResposta());
      let resultado: unknown;
      await act(async () => { resultado = await hook.remover('a'); });
      await assentar();
      expect(resultado).toEqual({
        ok: false,
        erro: 'Sem resposta do servidor, e o compromisso pode não ter sido excluído. Confira a agenda antes de tentar de novo.',
      });
      expect(listar).toHaveBeenCalledTimes(2);
    });
  });
});

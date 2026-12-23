import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AxiosError, type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios';

const { toastError } = vi.hoisted(() => ({ toastError: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: { error: toastError } }));

import { api } from './api';

// Adapter falso: a requisição não sai, e a resposta vem com o status pedido
// (ou sem resposta, para simular queda de rede). Assim o interceptor real roda.
function falhaCom(status: number | null): AxiosAdapter {
  return async (config: InternalAxiosRequestConfig) => {
    const resposta = status === null ? undefined : {
      status, statusText: '', data: {}, headers: {}, config,
    };
    throw new AxiosError('falhou', status === null ? 'ERR_NETWORK' : 'ERR_BAD_RESPONSE', config, null, resposta);
  };
}

describe('interceptor de resposta', () => {
  // O toast de queda de rede tem trava de 5 s no módulo; relógio falso e
  // timers esgotados ao fim de cada teste deixam a trava solta para o próximo.
  beforeEach(() => {
    vi.useFakeTimers();
    toastError.mockClear();
    localStorage.clear();
  });
  afterEach(() => {
    vi.runAllTimers();
    vi.useRealTimers();
  });

  it.each([500, 404, null])('sem a flag, falha %s dispara o toast global', async (status) => {
    await expect(api.post('/qualquer', {}, { adapter: falhaCom(status) })).rejects.toBeInstanceOf(AxiosError);
    expect(toastError).toHaveBeenCalledTimes(1);
  });

  it.each([500, 404, 503, 502, null])('com semToastDeErro, falha %s não dispara toast e o erro chega a quem chamou', async (status) => {
    const erro = await api.post('/intimacoes/x/prazo', {}, { adapter: falhaCom(status), semToastDeErro: true })
      .catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(AxiosError);
    expect((erro as AxiosError).response?.status).toBe(status ?? undefined);
    expect(toastError).not.toHaveBeenCalled();
  });

  it('com semToastDeErro, o 401 ainda limpa a sessão, só sem o toast', async () => {
    localStorage.setItem('@Lawfy:token', 't');
    localStorage.setItem('@Lawfy:user', 'u');
    await expect(api.post('/intimacoes/x/prazo', {}, { adapter: falhaCom(401), semToastDeErro: true })).rejects.toBeInstanceOf(AxiosError);
    expect(localStorage.getItem('@Lawfy:token')).toBeNull();
    expect(localStorage.getItem('@Lawfy:user')).toBeNull();
    expect(toastError).not.toHaveBeenCalled();
  });

  it('a flag não vaza: a requisição seguinte, sem ela, volta a ter toast', async () => {
    await expect(api.post('/a', {}, { adapter: falhaCom(500), semToastDeErro: true })).rejects.toBeDefined();
    await expect(api.get('/b', { adapter: falhaCom(500) })).rejects.toBeDefined();
    expect(toastError).toHaveBeenCalledTimes(1);
  });
});

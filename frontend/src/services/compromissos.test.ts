import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DadosDoCompromisso, LinhaDeCompromisso } from '../types/compromisso';

const { get, post, patch, del } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), del: vi.fn() }));
vi.mock('./api', () => ({ api: { get, post, patch, delete: del } }));

import { compromissosService, deLinha } from './compromissos';

// A linha como a API devolve: snake_case, com o user_id que o front não usa.
const linha: LinhaDeCompromisso = {
  id: 'c1', user_id: 'u1', tipo: 'audiencia', titulo: 'Audiência de instrução', data: '2027-01-10',
  hora_inicio: '14:00', hora_fim: '15:30', local: 'Fórum Lafayette, sala 3', descricao: 'Levar testemunhas',
  processo_id: 7, cliente_id: null, lembrete_dias: 2, criado_em: '2026-12-20T13:00:00+00:00',
};

const convertido = {
  id: 'c1', tipo: 'audiencia', titulo: 'Audiência de instrução', data: '2027-01-10',
  horaInicio: '14:00', horaFim: '15:30', local: 'Fórum Lafayette, sala 3', descricao: 'Levar testemunhas',
  processoId: 7, clienteId: null, lembreteDias: 2, criadoEm: '2026-12-20T13:00:00+00:00',
};

const dados: DadosDoCompromisso = {
  tipo: 'reuniao', titulo: 'Reunião com o cliente', data: '2027-01-11', horaInicio: null, horaFim: null,
  local: null, descricao: null, processoId: null, clienteId: 3, lembreteDias: null,
};

// O interceptor real com a flag está em api.test.ts; aqui, que as gravações a passam.
describe('compromissosService', () => {
  beforeEach(() => {
    get.mockReset().mockResolvedValue({ data: [linha] });
    post.mockReset().mockResolvedValue({ data: linha });
    patch.mockReset().mockResolvedValue({ data: linha });
    del.mockReset().mockResolvedValue({ data: '' });
  });

  it('deLinha passa cada coluna para o campo em camelCase e deixa o user_id de fora', () => {
    expect(deLinha(linha)).toEqual(convertido);
  });

  it('deLinha mantém os nulos como nulos', () => {
    const vazia = { ...linha, hora_inicio: null, hora_fim: null, local: null, descricao: null, processo_id: null, lembrete_dias: null };
    expect(deLinha(vazia)).toMatchObject({
      horaInicio: null, horaFim: null, local: null, descricao: null, processoId: null, clienteId: null, lembreteDias: null,
    });
  });

  it('a listagem manda o período em inicio e fim e devolve os compromissos convertidos', async () => {
    const lista = await compromissosService.listar('2027-01-01', '2027-01-31');
    expect(get).toHaveBeenCalledWith('/compromissos', { params: { inicio: '2027-01-01', fim: '2027-01-31' } });
    expect(lista).toEqual([convertido]);
  });

  it('a listagem deixa o erro na tela pelo toast global, como as outras listagens', async () => {
    await compromissosService.listar('2027-01-01', '2027-01-31');
    expect(get.mock.calls[0]).toHaveLength(2);
    expect(get.mock.calls[0][1]).not.toHaveProperty('semToastDeErro');
  });

  it('criar faz o POST com o corpo em camelCase, sem o toast global, e devolve o criado convertido', async () => {
    const criado = await compromissosService.criar(dados);
    expect(post).toHaveBeenCalledWith('/compromissos', dados, { semToastDeErro: true });
    expect(criado).toEqual(convertido);
  });

  it('atualizar faz o PATCH só com os campos enviados, sem o toast global', async () => {
    const atualizado = await compromissosService.atualizar('c1', { data: '2027-01-12', horaInicio: null });
    expect(patch).toHaveBeenCalledWith('/compromissos/c1', { data: '2027-01-12', horaInicio: null }, { semToastDeErro: true });
    expect(atualizado).toEqual(convertido);
  });

  it('remover faz o DELETE, sem o toast global, e não devolve nada', async () => {
    await expect(compromissosService.remover('c1')).resolves.toBeUndefined();
    expect(del).toHaveBeenCalledWith('/compromissos/c1', { semToastDeErro: true });
  });

  it('o erro da API sobe para quem chamou', async () => {
    post.mockRejectedValueOnce(new Error('rede'));
    await expect(compromissosService.criar(dados)).rejects.toThrow('rede');
  });
});

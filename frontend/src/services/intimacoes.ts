import { api } from './api';
import type { NovoPrazo, PaginaDeIntimacoes, PrazoDaIntimacao } from '../types/intimacao';

export const intimacoesService = {
  listar: (pagina: number, porPagina: number) =>
    api.get<PaginaDeIntimacoes>('/intimacoes', { params: { pagina, porPagina } }).then(r => r.data),
  criarPrazo: (intimacaoId: string, prazo: NovoPrazo) =>
    // O form de prazo mostra o erro inline, sem o toast global.
    api.post<PrazoDaIntimacao>(`/intimacoes/${intimacaoId}/prazo`, prazo, { semToastDeErro: true }).then(r => r.data),
};

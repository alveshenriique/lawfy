import { api } from './api';
import type { FiltrosDaCaixa, NovoPrazo, PaginaDeIntimacoes, PrazoDaIntimacao } from '../types/intimacao';
import { FILTROS_VAZIOS, paramsDosFiltros } from '../utils/intimacao';

export const intimacoesService = {
  // Os filtros vão para a API, que os aplica antes de paginar.
  listar: (pagina: number, porPagina: number, filtros: FiltrosDaCaixa = FILTROS_VAZIOS) =>
    api.get<PaginaDeIntimacoes>('/intimacoes', { params: { pagina, porPagina, ...paramsDosFiltros(filtros) } })
      .then(r => r.data),
  criarPrazo: (intimacaoId: string, prazo: NovoPrazo) =>
    // O form de prazo mostra o erro inline, sem o toast global.
    api.post<PrazoDaIntimacao>(`/intimacoes/${intimacaoId}/prazo`, prazo, { semToastDeErro: true }).then(r => r.data),
};

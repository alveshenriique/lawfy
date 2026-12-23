import { api } from './api';
import type { PaginaDeIntimacoes } from '../types/intimacao';

export const intimacoesService = {
  listar: (pagina: number, porPagina: number) =>
    api.get<PaginaDeIntimacoes>('/intimacoes', { params: { pagina, porPagina } }).then(r => r.data),
};

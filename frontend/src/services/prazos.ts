import { api } from './api';
import type { EdicaoDePrazo, PaginaDePrazos, PrazoDaIntimacao, StatusPrazo } from '../types/intimacao';

export const prazosService = {
  listar: (pagina: number, porPagina: number, status: StatusPrazo) =>
    api.get<PaginaDePrazos>('/prazos', { params: { pagina, porPagina, status } }).then(r => r.data),
  // A agenda mostra o erro inline, no próprio prazo, sem o toast global.
  atualizarStatus: (id: string, status: StatusPrazo) =>
    api.patch<PrazoDaIntimacao>(`/prazos/${id}`, { status }, { semToastDeErro: true }).then(r => r.data),
  // Editar e remover também mostram o erro inline, no próprio prazo.
  editar: (id: string, edicao: EdicaoDePrazo) =>
    api.patch<PrazoDaIntimacao>(`/prazos/${id}`, edicao, { semToastDeErro: true }).then(r => r.data),
  remover: (id: string) =>
    api.delete(`/prazos/${id}`, { semToastDeErro: true }).then(() => undefined),
};

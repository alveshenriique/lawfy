import { api } from './api';
import type { Devedor, CreateDevedorDTO, UpdateDevedorDTO } from '../types/devedor';

// O backend responde criação e edição com { message, data }; o devedor está em data.
interface RespostaDevedor {
  message: string;
  data: Devedor;
}

export const devedoresService = {
  getAll: () =>
    api.get<Devedor[]>('/devedores').then(r => r.data),

  create: (data: CreateDevedorDTO) =>
    api.post<RespostaDevedor>('/devedores', data).then(r => r.data.data),

  update: (id: number, data: UpdateDevedorDTO) =>
    api.put<RespostaDevedor>(`/devedores/${id}`, data).then(r => r.data.data),

  remove: (id: number) =>
    api.delete(`/devedores/${id}`),
};

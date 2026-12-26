import { api } from './api';

// Só o que o dashboard lê do GET /dashboard: a contagem de processos. Parcelas,
// valor a receber e clientes saem do GET /financeiro e do GET /clientes
// (utils/dashboard.ts). O endpoint ainda devolve os campos do dashboard antigo.
export interface DashboardResumo {
  processosAtivos: number;
  totalProcessos: number;
}

export const dashboardService = {
  getResumo: () =>
    api.get<DashboardResumo>('/dashboard').then(r => r.data),
};

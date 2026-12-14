import type { Devedor } from './devedor';

export type ProcessoTipo = 'judicial' | 'extrajudicial';
export type ProcessoStatus = 'ativo' | 'arquivado' | 'encerrado';

export interface Processo {
  id: number;
  numero_processo: string | null;
  // Campo legado, exibido como "Observações sobre as partes". Pode ser nulo.
  nome_partes: string | null;
  cliente_id: number;
  tipo: ProcessoTipo;
  status: ProcessoStatus;
  criado_em: string;
  user_id: string;
  clientes?: {
    nome: string;
  };
  // Devedores vinculados, embutidos pela listagem (GET /processos).
  devedores?: Devedor[];
}

export interface CreateProcessoDTO {
  numero_processo?: string | null;
  nome_partes?: string | null;
  cliente_id: number;
  tipo: ProcessoTipo;
  status: ProcessoStatus;
  // Ausente: os vínculos não são alterados. Lista vazia: remove todos.
  devedor_ids?: number[];
}

export type UpdateProcessoDTO = Partial<CreateProcessoDTO>;
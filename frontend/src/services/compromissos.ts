import { api } from './api';
import type { Compromisso, DadosDoCompromisso, LinhaDeCompromisso } from '../types/compromisso';

// A API devolve a linha do banco em snake_case, e o front usa camelCase. A
// conversão fica aqui, na borda: o resto do front só vê Compromisso. O corpo que
// vai já está em camelCase, que é o que a API recebe.
export function deLinha(linha: LinhaDeCompromisso): Compromisso {
  return {
    id: linha.id,
    tipo: linha.tipo,
    titulo: linha.titulo,
    data: linha.data,
    horaInicio: linha.hora_inicio,
    horaFim: linha.hora_fim,
    local: linha.local,
    descricao: linha.descricao,
    processoId: linha.processo_id,
    clienteId: linha.cliente_id,
    lembreteDias: linha.lembrete_dias,
    criadoEm: linha.criado_em,
  };
}

export const compromissosService = {
  // inicio e fim 'YYYY-MM-DD', as duas pontas incluídas. A API aceita até 92
  // dias (PERIODO_MAXIMO_DIAS do backend) e devolve na ordem da agenda.
  listar: (inicio: string, fim: string) =>
    api.get<LinhaDeCompromisso[]>('/compromissos', { params: { inicio, fim } }).then(r => r.data.map(deLinha)),
  // Criar, editar e remover mostram o erro inline, sem o toast global.
  criar: (dados: DadosDoCompromisso) =>
    api.post<LinhaDeCompromisso>('/compromissos', dados, { semToastDeErro: true }).then(r => deLinha(r.data)),
  // PATCH: só os campos enviados mudam; null apaga.
  atualizar: (id: string, mudancas: Partial<DadosDoCompromisso>) =>
    api.patch<LinhaDeCompromisso>(`/compromissos/${id}`, mudancas, { semToastDeErro: true }).then(r => deLinha(r.data)),
  remover: (id: string) =>
    api.delete(`/compromissos/${id}`, { semToastDeErro: true }).then(() => undefined),
};

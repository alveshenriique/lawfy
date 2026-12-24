// Compromissos da agenda: audiências, reuniões, perícias, sustentações e outros
// eventos que a usuária marca (backend/src/controllers/compromissoController.ts).

export type TipoDeCompromisso = 'audiencia' | 'reuniao' | 'pericia' | 'sustentacao' | 'outro';

// O compromisso no front, em camelCase. data é 'YYYY-MM-DD'; horas são 'HH:MM',
// sem fuso. No máximo um vínculo: processo ou cliente.
export interface Compromisso {
  id: string;
  tipo: TipoDeCompromisso;
  titulo: string;
  data: string;
  horaInicio: string | null;
  horaFim: string | null;
  local: string | null;
  descricao: string | null;
  processoId: number | null;
  clienteId: number | null;
  // Dias de antecedência do lembrete; nulo é sem lembrete.
  lembreteDias: number | null;
  // A coluna tem default now() e aceita nulo.
  criadoEm: string | null;
}

// A linha como a API devolve, em snake_case. O service converte na borda
// (services/compromissos.ts), e nada além dele a usa.
export interface LinhaDeCompromisso {
  id: string;
  user_id: string;
  tipo: TipoDeCompromisso;
  titulo: string;
  data: string;
  hora_inicio: string | null;
  hora_fim: string | null;
  local: string | null;
  descricao: string | null;
  processo_id: number | null;
  cliente_id: number | null;
  lembrete_dias: number | null;
  criado_em: string | null;
}

// Corpo de POST /compromissos e, inteiro, do PATCH da edição: null apaga.
export type DadosDoCompromisso = Omit<Compromisso, 'id' | 'criadoEm'>;

// Processo ou cliente que o form oferece para vincular.
export interface OpcaoDeVinculo {
  id: number;
  rotulo: string;
}

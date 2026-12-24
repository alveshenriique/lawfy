// Formato de GET /intimacoes (backend/src/controllers/intimacaoController.ts).

export type StatusPrazo = 'aberto' | 'cumprido' | 'perdido';
export type TipoContagem = 'uteis' | 'corridos';

export interface PrazoDaIntimacao {
  id: string;
  descricao: string | null;
  dias: number;
  tipo_contagem: TipoContagem;
  data_inicio: string;
  data_fim: string;
  status: StatusPrazo;
  responsavel: string | null;
  // Calendário oficial do tribunal em todos os anos do prazo, na criação (migration 008).
  calendario_confirmado: boolean;
}

export interface Intimacao {
  id: string;
  oab_id: string;
  numero_processo: string | null;
  numero_processo_mascara: string | null;
  sigla_tribunal: string | null;
  nome_orgao: string | null;
  tipo_comunicacao: string | null;
  tipo_documento: string | null;
  nome_classe: string | null;
  // 'YYYY-MM-DD', ou nulo quando o DJEN não informa.
  data_disponibilizacao: string | null;
  // HTML do DJEN: só vai para a tela depois de sanitizado (components/ui/TextoDjen.tsx).
  texto: string | null;
  link: string | null;
  processo_id: number | null;
  // Processo vinculado pelo job de sincronização, quando a dona o enxerga.
  processos: {
    id: number;
    numero_processo: string | null;
    clientes: { nome: string } | null;
  } | null;
  prazos: PrazoDaIntimacao[];
}

// Filtros da caixa (query de GET /intimacoes). Texto vazio é "todos": não vai
// para a API. inicio e fim são 'YYYY-MM-DD', como o input de data entrega.
export type TribunalDoFiltro = 'TJMG' | 'TRF6';
export type PrazoDoFiltro = 'com' | 'sem';

export interface FiltrosDaCaixa {
  tribunal: '' | TribunalDoFiltro;
  inicio: string;
  fim: string;
  prazo: '' | PrazoDoFiltro;
}

export interface PaginaDeIntimacoes {
  dados: Intimacao[];
  pagina: number;
  porPagina: number;
  temMais: boolean;
}

// Corpo de POST /intimacoes/:id/prazo. Descrição e responsável vazios não vão.
export interface NovoPrazo {
  dias: number;
  tipoContagem: TipoContagem;
  descricao?: string;
  responsavel?: string;
}

// Corpo de PATCH /prazos/:id na edição. Vai tudo: o backend só recalcula as
// datas se dias ou contagem mudarem. Texto vazio vai como null, para apagar.
export interface EdicaoDePrazo {
  dias: number;
  tipoContagem: TipoContagem;
  descricao: string | null;
  responsavel: string | null;
}

// Formato de GET /prazos (backend/src/controllers/prazoController.ts): o prazo
// com o contexto da intimação dele.
export interface IntimacaoDoPrazo {
  id: string;
  numero_processo: string | null;
  numero_processo_mascara: string | null;
  sigla_tribunal: string | null;
  nome_orgao: string | null;
  tipo_comunicacao: string | null;
  data_disponibilizacao: string | null;
  processos: {
    id: number;
    numero_processo: string | null;
    clientes: { nome: string } | null;
  } | null;
}

export interface PrazoDaAgenda extends PrazoDaIntimacao {
  intimacao_id: string;
  criado_em: string;
  // Nulo só se o RLS esconder a intimação; o prazo segue na agenda.
  intimacao: IntimacaoDoPrazo | null;
}

export interface PaginaDePrazos {
  dados: PrazoDaAgenda[];
  pagina: number;
  porPagina: number;
  temMais: boolean;
}

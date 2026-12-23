import { z } from 'zod';
import { somenteDigitos } from '../utils/intimacoes';

// Cliente da API pública de comunicações do DJEN (Diário de Justiça Eletrônico
// Nacional). Sem autenticação. Limite observado: 20 requisições por minuto.

export const URL_DJEN = 'https://comunicaapi.pje.jus.br/api/v1/comunicacao';
export const ITENS_POR_PAGINA = 100;

// O count do DJEN para em 10000, ou seja 100 páginas de 100. Passar disso é
// sinal de que a paginação não está andando: para em vez de girar para sempre.
const LIMITE_DE_PAGINAS = 100;
const TEMPO_LIMITE_MS = 30_000;

export class ErroDjen extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = 'ErroDjen';
  }
}

export type ConsultaDjen = {
  numeroOab: string;
  ufOab: string;
  inicio: string; // 'YYYY-MM-DD'
  fim: string; // 'YYYY-MM-DD'
};

/** Uma comunicação no formato da tabela intimacao, sem oab_id, que é do job. */
export type IntimacaoDjen = {
  hash: string;
  numero_comunicacao: string | null;
  numero_processo: string | null;
  numero_processo_mascara: string | null;
  sigla_tribunal: string | null;
  nome_orgao: string | null;
  tipo_comunicacao: string | null;
  tipo_documento: string | null;
  data_disponibilizacao: string | null;
  texto: string | null;
  link: string | null;
  meio: string | null;
  status: string | null;
  nome_classe: string | null;
  raw: unknown;
};

const respostaSchema = z.object({
  status: z.string(),
  message: z.string().nullish(),
  items: z.array(z.unknown()).nullish(),
});

const texto = z.string().nullish();

// Só os campos que viram coluna. O item inteiro, com o que não está aqui
// (destinatários, advogados), vai para raw.
const itemSchema = z.object({
  hash: z.string().min(1),
  numeroComunicacao: z.union([z.number(), z.string()]).nullish(),
  numero_processo: texto,
  numeroprocessocommascara: texto,
  siglaTribunal: texto,
  nomeOrgao: texto,
  tipoComunicacao: texto,
  tipoDocumento: texto,
  data_disponibilizacao: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  texto: texto,
  link: texto,
  meio: texto,
  status: texto,
  nomeClasse: texto,
});

/** Converte um item cru do DJEN para o formato da tabela intimacao. */
export function mapearComunicacao(item: unknown): IntimacaoDjen {
  const lido = itemSchema.safeParse(item);
  if (!lido.success) {
    const problema = lido.error.issues[0];
    throw new ErroDjen(
      `item do DJEN fora do formato esperado: ${problema?.path.join('.')} ${problema?.message}`,
    );
  }
  const i = lido.data;
  return {
    hash: i.hash,
    numero_comunicacao: i.numeroComunicacao == null ? null : String(i.numeroComunicacao),
    numero_processo: somenteDigitos(i.numero_processo) || null,
    numero_processo_mascara: i.numeroprocessocommascara ?? null,
    sigla_tribunal: i.siglaTribunal ?? null,
    nome_orgao: i.nomeOrgao ?? null,
    tipo_comunicacao: i.tipoComunicacao ?? null,
    tipo_documento: i.tipoDocumento ?? null,
    data_disponibilizacao: i.data_disponibilizacao ?? null,
    texto: i.texto ?? null,
    link: i.link ?? null,
    meio: i.meio ?? null,
    status: i.status ?? null,
    nome_classe: i.nomeClasse ?? null,
    raw: item,
  };
}

/**
 * Todas as comunicações de uma OAB na janela, página por página até esgotar.
 * Qualquer falha (rede, HTTP diferente de 2xx, status diferente de success,
 * item malformado) lança ErroDjen e nada da consulta é devolvido.
 *
 * `fetchFn` é injetável para os testes.
 */
export async function buscarComunicacoes(
  consulta: ConsultaDjen,
  fetchFn: typeof fetch = fetch,
): Promise<IntimacaoDjen[]> {
  const todas: IntimacaoDjen[] = [];
  for (let pagina = 1; ; pagina++) {
    if (pagina > LIMITE_DE_PAGINAS) {
      throw new ErroDjen(`passou de ${LIMITE_DE_PAGINAS} páginas para a OAB ${consulta.numeroOab}/${consulta.ufOab}`);
    }
    const itens = await buscarPagina(consulta, pagina, fetchFn);
    todas.push(...itens.map(mapearComunicacao));
    if (itens.length < ITENS_POR_PAGINA) return todas;
  }
}

async function buscarPagina(consulta: ConsultaDjen, pagina: number, fetchFn: typeof fetch): Promise<unknown[]> {
  // ufOab sempre junto do numeroOab: o mesmo número existe em vários estados.
  const url = new URL(URL_DJEN);
  url.search = new URLSearchParams({
    numeroOab: consulta.numeroOab,
    ufOab: consulta.ufOab,
    dataDisponibilizacaoInicio: consulta.inicio,
    dataDisponibilizacaoFim: consulta.fim,
    pagina: String(pagina),
    itensPorPagina: String(ITENS_POR_PAGINA),
  }).toString();

  let resposta: Response;
  try {
    resposta = await fetchFn(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(TEMPO_LIMITE_MS),
    });
  } catch (erro) {
    throw new ErroDjen(`falha de rede ao consultar o DJEN: ${erro instanceof Error ? erro.message : String(erro)}`);
  }

  if (!resposta.ok) {
    throw new ErroDjen(`DJEN respondeu HTTP ${resposta.status} na página ${pagina}`);
  }

  let corpo: unknown;
  try {
    corpo = await resposta.json();
  } catch {
    throw new ErroDjen(`resposta do DJEN não é JSON na página ${pagina}`);
  }

  const lida = respostaSchema.safeParse(corpo);
  if (!lida.success) {
    throw new ErroDjen(`resposta do DJEN fora do formato esperado na página ${pagina}`);
  }
  if (lida.data.status !== 'success') {
    throw new ErroDjen(`DJEN respondeu status ${lida.data.status}: ${lida.data.message ?? 'sem mensagem'}`);
  }
  return lida.data.items ?? [];
}

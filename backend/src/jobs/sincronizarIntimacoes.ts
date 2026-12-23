import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '../config/supabase';
import { buscarComunicacoes } from '../services/djen';
import { hojeEmSaoPaulo } from '../utils/financeiro';
import {
  casarIntimacoes,
  indexarProcessosPorDigitos,
  janelaDeConsulta,
  type IntimacaoParaCasar,
  type ProcessoParaCasar,
} from '../utils/intimacoes';

// Job de sincronização de intimações. Standalone: entra, roda e sai, para o cron
// do Railway (npm run sincronizar:intimacoes, depois do build).
//
// Para cada OAB monitorada ativa: consulta o DJEN na janela dos últimos dias,
// grava as comunicações novas e liga cada intimação ainda sem processo ao
// processo da dona da OAB com o mesmo número.
//
// Roda com o cliente admin, tarefa administrativa: ignora o RLS. Por isso o
// casamento filtra na mão os processos que a dona vê, com a mesma regra da
// política acesso_via_cliente de processos. A leitura no app continua pelo
// cliente com o JWT da usuária.

// max rows padrão do PostgREST no Supabase: leituras maiores vêm cortadas.
const TAMANHO_DA_PAGINA = 1000;
// Ids por filtro IN, para a URL da requisição não crescer sem limite.
const IDS_POR_FILTRO = 200;
// Linhas por upsert, para o corpo da requisição não crescer sem limite.
const LINHAS_POR_GRAVACAO = 500;

type OabAtiva = { id: string; user_id: string; numero_oab: string; uf_oab: string };

export type ResultadoOab = { oabId: string; novas: number; casadas: number; erro?: string };
export type ResumoSincronizacao = { inicio: string; fim: string; oabs: ResultadoOab[] };

type Resultado<T> = { data: T[] | null; error: { message: string } | null };

/** Lê todas as linhas de uma consulta, página por página. A consulta precisa de order. */
async function lerTodas<T>(
  oQue: string,
  consulta: (de: number, ate: number) => PromiseLike<Resultado<T>>,
): Promise<T[]> {
  const linhas: T[] = [];
  for (let de = 0; ; de += TAMANHO_DA_PAGINA) {
    const { data, error } = await consulta(de, de + TAMANHO_DA_PAGINA - 1);
    if (error) throw new Error(`ler ${oQue}: ${error.message}`);
    linhas.push(...(data ?? []));
    if (!data || data.length < TAMANHO_DA_PAGINA) return linhas;
  }
}

function emLotes<T>(itens: T[], tamanho: number): T[][] {
  const lotes: T[][] = [];
  for (let i = 0; i < itens.length; i += tamanho) lotes.push(itens.slice(i, i + tamanho));
  return lotes;
}

/**
 * Processos com número que a dona vê: de clientes dela ou compartilhados com ela
 * em cliente_permissoes. Mesma regra da política acesso_via_cliente.
 */
async function processosQueADonaVe(admin: SupabaseClient, donaId: string): Promise<ProcessoParaCasar[]> {
  const proprios = await lerTodas<{ id: number }>('clientes da dona', (de, ate) =>
    admin.from('clientes').select('id').eq('user_id', donaId).order('id').range(de, ate));
  const compartilhados = await lerTodas<{ cliente_id: number }>('clientes compartilhados', (de, ate) =>
    admin.from('cliente_permissoes').select('cliente_id').eq('user_id', donaId).order('cliente_id').range(de, ate));

  const clienteIds = [...new Set([...proprios.map((c) => c.id), ...compartilhados.map((p) => p.cliente_id)])];

  const processos: ProcessoParaCasar[] = [];
  for (const lote of emLotes(clienteIds, IDS_POR_FILTRO)) {
    processos.push(...await lerTodas<ProcessoParaCasar>('processos da dona', (de, ate) =>
      admin.from('processos').select('id, numero_processo').in('cliente_id', lote)
        .not('numero_processo', 'is', null).order('id').range(de, ate)));
  }
  return processos;
}

/** Liga ao processo as intimações da OAB, na janela, que ainda estão sem processo. */
async function casarPendentes(admin: SupabaseClient, oab: OabAtiva, inicio: string): Promise<number> {
  const pendentes = await lerTodas<IntimacaoParaCasar>('intimações sem processo', (de, ate) =>
    admin.from('intimacao').select('id, numero_processo').eq('oab_id', oab.id)
      .is('processo_id', null).not('numero_processo', 'is', null)
      .gte('data_disponibilizacao', inicio).order('id').range(de, ate));
  if (pendentes.length === 0) return 0;

  const indice = indexarProcessosPorDigitos(await processosQueADonaVe(admin, oab.user_id));

  let casadas = 0;
  for (const [processoId, intimacaoIds] of casarIntimacoes(pendentes, indice)) {
    for (const lote of emLotes(intimacaoIds, IDS_POR_FILTRO)) {
      const { data, error } = await admin.from('intimacao').update({ processo_id: processoId })
        .in('id', lote).is('processo_id', null).select('id');
      if (error) throw new Error(`ligar intimações ao processo ${processoId}: ${error.message}`);
      casadas += data.length;
    }
  }
  return casadas;
}

async function sincronizarOab(
  admin: SupabaseClient,
  oab: OabAtiva,
  janela: { inicio: string; fim: string },
  fetchFn: typeof fetch,
): Promise<ResultadoOab> {
  const comunicacoes = await buscarComunicacoes(
    { numeroOab: oab.numero_oab, ufOab: oab.uf_oab, inicio: janela.inicio, fim: janela.fim },
    fetchFn,
  );

  // ON CONFLICT (oab_id, hash) DO NOTHING: só as linhas novas voltam no select.
  let novas = 0;
  for (const lote of emLotes(comunicacoes, LINHAS_POR_GRAVACAO)) {
    const { data, error } = await admin.from('intimacao')
      .upsert(lote.map((c) => ({ ...c, oab_id: oab.id })), { onConflict: 'oab_id,hash', ignoreDuplicates: true })
      .select('id');
    if (error) throw new Error(`gravar intimações: ${error.message}`);
    novas += data.length;
  }

  const casadas = await casarPendentes(admin, oab, janela.inicio);
  return { oabId: oab.id, novas, casadas };
}

/**
 * Sincroniza todas as OABs ativas, uma por vez, por causa do limite de
 * requisições do DJEN. A falha de uma OAB fica no resultado dela e não
 * interrompe as outras.
 */
export async function sincronizarIntimacoes(
  admin: SupabaseClient,
  opcoes: { hoje?: string; fetchFn?: typeof fetch } = {},
): Promise<ResumoSincronizacao> {
  const janela = janelaDeConsulta(opcoes.hoje ?? hojeEmSaoPaulo());
  const fetchFn = opcoes.fetchFn ?? fetch;

  const oabs = await lerTodas<OabAtiva>('OABs monitoradas', (de, ate) =>
    admin.from('oab_monitorada').select('id, user_id, numero_oab, uf_oab').eq('ativo', true)
      .order('id').range(de, ate));

  const resultados: ResultadoOab[] = [];
  for (const oab of oabs) {
    try {
      resultados.push(await sincronizarOab(admin, oab, janela, fetchFn));
    } catch (erro) {
      resultados.push({ oabId: oab.id, novas: 0, casadas: 0, erro: erro instanceof Error ? erro.message : String(erro) });
    }
  }
  return { ...janela, oabs: resultados };
}

async function main(): Promise<void> {
  const resumo = await sincronizarIntimacoes(supabase);
  console.log(`[intimacoes] janela ${resumo.inicio} a ${resumo.fim}, ${resumo.oabs.length} OAB(s) ativa(s)`);
  if (resumo.oabs.length === 0) {
    // Com a chave anon no lugar da service_role, o RLS esconde todas as OABs e o
    // job não teria nada a fazer, sem nenhum erro.
    console.warn(
      '[intimacoes] WARNING: nenhuma OAB ativa encontrada. Confira se o SUPABASE_KEY deste ' +
        'serviço é a chave service_role (com a anon o RLS esconde todas as OABs) e se há OABs ' +
        'cadastradas e ativas em oab_monitorada.',
    );
  }
  for (const r of resumo.oabs) {
    console.log(r.erro
      ? `[intimacoes] oab ${r.oabId}: ERRO ${r.erro}`
      : `[intimacoes] oab ${r.oabId}: ${r.novas} nova(s), ${r.casadas} casada(s)`);
  }
  const novas = resumo.oabs.reduce((soma, r) => soma + r.novas, 0);
  const casadas = resumo.oabs.reduce((soma, r) => soma + r.casadas, 0);
  const falhas = resumo.oabs.filter((r) => r.erro).length;
  console.log(`[intimacoes] total: ${novas} nova(s), ${casadas} casada(s), ${falhas} OAB(s) com falha`);
  // Código de saída 1 se alguma OAB falhou, para o Railway marcar a execução.
  if (falhas > 0) process.exitCode = 1;
}

if (require.main === module) {
  main().catch((erro) => {
    console.error('[intimacoes] falhou:', erro);
    process.exitCode = 1;
  });
}

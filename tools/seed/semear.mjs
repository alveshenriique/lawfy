// Seed de visualização do lawfy-test: dados fictícios para rodar o front local
// com a agenda, os prazos e as intimações cheios. Não é migração, não vai para a
// produção e não entra no deploy. Rodado à mão: veja o README.
//
// 1. A guarda confere a URL antes de criar o cliente: só o lawfy-test.
// 2. Garante a usuária de visualização pela admin API, com a senha do ambiente.
// 3. Apaga só os dados dela, pelo user_id, e reinsere. Nunca um delete global.
//
// Grava com a service_role, para preparar dados, como os testes de integração
// fazem. user_id vai explícito em toda linha que tem a coluna, porque o padrão
// auth.uid() é nulo com a service_role. Intimação, prazo e processo_devedores
// não têm user_id: ficam dela pela OAB e pelo processo que o seed acabou de criar.

import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { exigirLawfyTest } from './guarda.mjs';
import { hojeEmSaoPaulo } from './datas.mjs';
import { montarDados } from './dados.mjs';

export const EMAIL = 'visualizacao@lawfy.test';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const USUARIAS_POR_PAGINA = 1000;

// Só as tabelas com user_id que o seed grava, da que depende para a de que se
// depende. Apagar a OAB leva as intimações dela em cascata, e com elas os
// prazos; apagar o processo leva os vínculos com devedores. Financeiro e
// parcelas ficam de fora: o seed não os cria.
export const LIMPEZA = ['compromisso', 'oab_monitorada', 'processos', 'devedores', 'clientes'];

/** Lê e confere o ambiente. Lança antes de qualquer conexão. */
export function lerAmbiente(env) {
  const url = exigirLawfyTest(env.LAWFY_TEST_SUPABASE_URL);
  const chave = env.LAWFY_TEST_SUPABASE_KEY;
  if (!chave) throw new Error('[seed] LAWFY_TEST_SUPABASE_KEY não definida: a chave service_role do lawfy-test.');
  const senha = env.LAWFY_TEST_SEED_SENHA;
  if (!senha || senha.length < 8) {
    throw new Error('[seed] LAWFY_TEST_SEED_SENHA não definida ou com menos de 8 caracteres: a senha da usuária de visualização.');
  }
  return { url, chave, senha };
}

async function acharUsuaria(admin) {
  for (let page = 1; ; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: USUARIAS_POR_PAGINA });
    if (error) throw new Error(`[seed] listar usuárias: ${error.message}`);
    const achada = data.users.find((u) => u.email?.toLowerCase() === EMAIL);
    if (achada) return achada;
    if (data.users.length < USUARIAS_POR_PAGINA) return null;
  }
}

/** Cria a usuária de visualização ou realinha a senha dela. Devolve o id. */
export async function garantirUsuaria(admin, senha) {
  const existente = await acharUsuaria(admin);
  let id;
  if (existente) {
    const { error } = await admin.auth.admin.updateUserById(existente.id, { password: senha, email_confirm: true });
    if (error) throw new Error(`[seed] realinhar a senha de ${EMAIL}: ${error.message}`);
    id = existente.id;
  } else {
    const { data, error } = await admin.auth.admin.createUser({
      email: EMAIL,
      password: senha,
      email_confirm: true,
      user_metadata: { full_name: 'Visualização (seed)' },
    });
    if (error) throw new Error(`[seed] criar ${EMAIL}: ${error.message}`);
    id = data.user.id;
  }
  if (!UUID.test(id ?? '')) throw new Error(`[seed] id inesperado para ${EMAIL}: ${id}`);
  return id;
}

/** Apaga só os dados da usuária, tabela por tabela, pelo user_id dela. */
export async function limpar(admin, userId) {
  if (!UUID.test(userId ?? '')) throw new Error(`[seed] limpeza recusada: user_id inválido (${userId})`);
  for (const tabela of LIMPEZA) {
    const { error } = await admin.from(tabela).delete().eq('user_id', userId);
    if (error) throw new Error(`[seed] limpar ${tabela}: ${error.message}`);
  }
}

async function inserirUma(admin, tabela, linha) {
  const { data, error } = await admin.from(tabela).insert(linha).select('id').single();
  if (error) throw new Error(`[seed] gravar em ${tabela}: ${error.message}`);
  return data.id;
}

async function inserirVarias(admin, tabela, linhas) {
  if (linhas.length === 0) return;
  const { error } = await admin.from(tabela).insert(linhas);
  if (error) throw new Error(`[seed] gravar em ${tabela}: ${error.message}`);
}

/** Grava os dados sob a usuária. Devolve a contagem por tabela. */
export async function inserir(admin, userId, dados) {
  const ids = new Map();
  const id = (chave) => {
    if (!ids.has(chave)) throw new Error(`[seed] referência sem id: ${chave}`);
    return ids.get(chave);
  };
  const idOuNulo = (chave) => (chave ? id(chave) : null);
  const daUsuaria = (linha) => ({ ...linha, user_id: userId });

  for (const c of dados.clientes) ids.set(c.chave, await inserirUma(admin, 'clientes', daUsuaria(c.linha)));
  for (const d of dados.devedores) ids.set(d.chave, await inserirUma(admin, 'devedores', daUsuaria(d.linha)));
  for (const p of dados.processos) {
    ids.set(p.chave, await inserirUma(admin, 'processos', daUsuaria({ ...p.linha, cliente_id: id(p.cliente) })));
  }
  const vinculos = dados.processos.flatMap((p) => p.devedores.map((d) => ({ processo_id: id(p.chave), devedor_id: id(d) })));
  await inserirVarias(admin, 'processo_devedores', vinculos);

  const oabId = await inserirUma(admin, 'oab_monitorada', daUsuaria(dados.oab));
  for (const i of dados.intimacoes) {
    ids.set(i.chave, await inserirUma(admin, 'intimacao', { ...i.linha, oab_id: oabId, processo_id: idOuNulo(i.processo) }));
  }
  await inserirVarias(admin, 'prazo', dados.prazos.map((p) => ({ ...p.linha, intimacao_id: id(p.intimacao) })));
  await inserirVarias(admin, 'compromisso', dados.compromissos.map((c) => daUsuaria({
    ...c.linha, processo_id: idOuNulo(c.processo), cliente_id: idOuNulo(c.cliente),
  })));

  return {
    clientes: dados.clientes.length,
    devedores: dados.devedores.length,
    processos: dados.processos.length,
    intimacoes: dados.intimacoes.length,
    prazos: dados.prazos.length,
    compromissos: dados.compromissos.length,
  };
}

/** O seed inteiro. criarCliente e agora entram por parâmetro para os testes. */
export async function semear({ env, criarCliente, agora = new Date(), log = console.log }) {
  const { url, chave, senha } = lerAmbiente(env);
  const hoje = hojeEmSaoPaulo(agora);
  const admin = criarCliente(url, chave, { auth: { autoRefreshToken: false, persistSession: false } });

  const userId = await garantirUsuaria(admin, senha);
  await limpar(admin, userId);
  const contagem = await inserir(admin, userId, montarDados(hoje));

  log(`[seed] lawfy-test semeado, com hoje = ${hoje} (São Paulo):`);
  log(`  ${Object.entries(contagem).map(([tabela, n]) => `${n} ${tabela}`).join(', ')}`);
  log('');
  log(`  Email: ${EMAIL}`);
  log(`  Senha: ${senha}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  semear({ env: process.env, criarCliente: createClient }).catch((erro) => {
    console.error(erro instanceof Error ? erro.message : erro);
    process.exitCode = 1;
  });
}

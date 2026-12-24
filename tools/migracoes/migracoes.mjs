// Aplicação das migrações de database/ com o node-pg-migrate.
//
// A pasta database/ é a fonte única. Cada banco guarda as já aplicadas em
// migracoes.aplicadas (id, name, run_on), fora do schema public, que o
// PostgREST expõe. Só existe caminho para frente: aplicar as pendentes, em
// ordem, cada uma na sua transação; ou marcar como aplicadas, sem executar, as
// que já estavam no banco antes da ferramenta. Da 009 em diante, o registro
// entra na transação da migração. As 001 a 008 trazem o próprio BEGIN/COMMIT, e
// o registro delas fica fora (ver o README).
// Nada aqui desfaz ou apaga migração.
//
// A URL de conexão vem só do ambiente, por alvo, e nunca é impressa.

import { readFileSync, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { parse as parsearUrlDoPg } from 'pg-connection-string';
import { runner } from 'node-pg-migrate';

const AQUI = path.dirname(fileURLToPath(import.meta.url));

export const PASTA_MIGRACOES = path.resolve(AQUI, '../../database');
export const ESQUEMA_CONTROLE = 'migracoes';
export const TABELA_CONTROLE = 'aplicadas';
const CONTROLE = `${ESQUEMA_CONTROLE}.${TABELA_CONTROLE}`;

// Refs dos projetos Supabase. Não são segredo: aparecem na URL pública da API.
// A do lawfy-test é a mesma da guarda da integração (backend/test/integracao/guarda.ts).
export const REF_LAWFY_TEST = 'cwtwsbryigofqpfeixir';
export const REF_PRODUCAO = 'tdhialsvmhsaqyfsopdi';

// Variável de ambiente de cada alvo. Nomes distintos, para a URL de um banco
// nunca servir ao outro por engano.
export const ALVOS = {
  teste: 'LAWFY_TEST_DB_URL',
  producao: 'LAWFY_PROD_DB_URL',
  local: 'LAWFY_LOCAL_DB_URL',
};

// Certificado raiz do Supabase, público, baixado do painel. Opcional: sem ele,
// vale a cadeia de confiança do sistema. A verificação do TLS nunca é desligada.
export const CA_SUPABASE = path.join(AQUI, 'supabase-ca.crt');

// O mesmo lock de sessão que o runner do node-pg-migrate usa (PG_MIGRATE_LOCK_ID
// no código dele), para a marcação não cruzar com uma aplicação em andamento.
const LOCK_DO_RUNNER = '7241865325823964';

// 001_schema_inicial.sql: três dígitos, sublinhado, nome em minúsculas.
const PADRAO_ARQUIVO = /^(\d{3})_[a-z0-9_]+\.sql$/;

// As migrações até esta trazem o próprio BEGIN/COMMIT, de antes da ferramenta.
// Da seguinte em diante, a transação é da ferramenta, para aplicar e registrar
// juntos; controle de transação no arquivo quebraria isso.
const ULTIMA_COM_TRANSACAO_PROPRIA = 8;

const HOSTS_LOCAIS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

// Papel que todo projeto Supabase tem e um Postgres local não. Um localhost
// pode ser um túnel até um Supabase, inclusive a produção: no alvo local, toda
// conexão da ferramenta roda isto antes de ler ou gravar. O test:banco roda o
// mesmo SQL no começo da limpeza, no mesmo comando dos DROP.
export const SQL_RECUSA_SUPABASE = `
  DO $$ BEGIN
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'supabase_admin') THEN
      RAISE EXCEPTION 'Banco com o papel supabase_admin: parece um Supabase, não um Postgres local. Nada foi lido nem gravado.';
    END IF;
  END $$;`;
const PORTA_PADRAO = 5432;

/** Ref do projeto Supabase pelo host e pelo usuário efetivos; null se não for Supabase. */
function refDoSupabase(host, usuario) {
  const direta = /^db\.([a-z0-9]+)\.supabase\.co$/.exec(host);
  if (direta) return direta[1];
  if (host.endsWith('.pooler.supabase.com')) {
    const doUsuario = /^postgres\.([a-z0-9]+)$/.exec(usuario);
    return doUsuario ? doUsuario[1] : null;
  }
  return null;
}

/**
 * Confere a URL contra o alvo e devolve a configuração explícita do pg: host,
 * porta, usuário, senha e banco já resolvidos. Lança, sem citar a URL, se ela
 * não for do banco que o alvo promete.
 *
 * As guardas valem sobre o que o pg de fato usaria: a URL passa pelo parser do
 * próprio pg, e a conexão sai só dos campos conferidos, nunca da string. Assim
 * nem parâmetro de query (?host=, ?port=, ?user=, ?password=) nem variável
 * PGHOST/PGPORT do ambiente redirecionam a conexão.
 */
export function configurarConexao(alvo, urlBruta, { ambiente = process.env } = {}) {
  const variavel = ALVOS[alvo];
  if (!variavel) throw new Error(`Alvo desconhecido: ${alvo}. Use ${Object.keys(ALVOS).join(', ')}.`);
  if (alvo === 'producao' && ambiente.CI) throw new Error('Produção não roda no CI. Rode à mão, da sua máquina.');
  if (!urlBruta) throw new Error(`${variavel} não está definida no ambiente.`);

  let url;
  try {
    url = new URL(urlBruta);
  } catch {
    throw new Error(`${variavel} não é uma URL válida.`);
  }
  if (url.protocol !== 'postgres:' && url.protocol !== 'postgresql:') {
    throw new Error(`${variavel} precisa começar com postgresql://.`);
  }
  // As nossas URLs não têm parâmetro nenhum. host, user, port e password na
  // query redirecionariam a conexão; ssl* desligaria a verificação do TLS.
  const parametros = [...url.searchParams.keys()];
  if (parametros.length) {
    throw new Error(`Tire os parâmetros de ${variavel} (${parametros.join(', ')}): a URL não leva nenhum.`);
  }

  let efetiva;
  try {
    efetiva = parsearUrlDoPg(urlBruta);
  } catch {
    throw new Error(`${variavel} não é uma URL válida.`);
  }
  const host = String(efetiva.host ?? '').toLowerCase();
  const porta = efetiva.port ? Number(efetiva.port) : PORTA_PADRAO;
  const usuario = efetiva.user ?? '';
  const banco = efetiva.database ?? '';
  // Sem host, o pg cairia no PGHOST ou no socket local.
  if (!host || !usuario || !banco || !Number.isInteger(porta)) {
    throw new Error(`${variavel} precisa ter host, usuário e banco.`);
  }

  const local = HOSTS_LOCAIS.has(host);
  const ref = refDoSupabase(host, usuario);

  if (alvo === 'local' && !local) {
    throw new Error(`O alvo local só aceita localhost; ${variavel} aponta para outro host.`);
  }
  if (alvo === 'teste' && ref !== REF_LAWFY_TEST) {
    throw new Error(`${variavel} não é do lawfy-test (${REF_LAWFY_TEST}).`);
  }
  if (alvo === 'producao' && ref !== REF_PRODUCAO) {
    throw new Error(`${variavel} não é da produção (${REF_PRODUCAO}).`);
  }
  if (alvo !== 'local') {
    // O modo transação do pooler (6543) não mantém a sessão, e o lock e as
    // transações da ferramenta dependem dela.
    if (porta !== PORTA_PADRAO) {
      throw new Error(`${variavel} usa a porta ${porta}. Use o Session pooler ou a conexão direta, porta ${PORTA_PADRAO}.`);
    }
    if (banco !== 'postgres') throw new Error(`${variavel} precisa apontar para o banco postgres.`);
  }

  const ssl = local
    ? false
    : { rejectUnauthorized: true, ...(existsSync(CA_SUPABASE) ? { ca: readFileSync(CA_SUPABASE, 'utf8') } : {}) };
  return { host, port: porta, user: usuario, password: efetiva.password ?? '', database: banco, ssl };
}

/**
 * Os comandos de topo de um SQL, sem comentários, literais, identificadores
 * entre aspas e corpos entre $$, para enxergar o controle de transação sem
 * confundi-lo com BEGIN e END de bloco PL/pgSQL.
 */
export function comandosDeTopo(sql) {
  const comandos = [];
  let atual = '';
  let i = 0;
  while (i < sql.length) {
    const resto = sql.slice(i);
    if (resto.startsWith('--')) {
      const fim = sql.indexOf('\n', i);
      i = fim === -1 ? sql.length : fim;
      continue;
    }
    if (resto.startsWith('/*')) {
      let profundidade = 1;
      i += 2;
      while (i < sql.length && profundidade > 0) {
        if (sql.startsWith('/*', i)) { profundidade++; i += 2; } else if (sql.startsWith('*/', i)) { profundidade--; i += 2; } else i++;
      }
      atual += ' ';
      continue;
    }
    const cifrao = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(resto);
    if (cifrao) {
      const fim = sql.indexOf(cifrao[0], i + cifrao[0].length);
      i = fim === -1 ? sql.length : fim + cifrao[0].length;
      atual += ' $$ ';
      continue;
    }
    const aspa = sql[i];
    if (aspa === "'" || aspa === '"') {
      i++;
      while (i < sql.length) {
        if (sql[i] === aspa && sql[i + 1] === aspa) i += 2;
        else if (sql[i] === aspa) { i++; break; } else i++;
      }
      atual += ' x ';
      continue;
    }
    if (sql[i] === ';') {
      if (atual.trim()) comandos.push(atual.trim());
      atual = '';
      i++;
      continue;
    }
    atual += sql[i];
    i++;
  }
  if (atual.trim()) comandos.push(atual.trim());
  return comandos;
}

// BEGIN, START TRANSACTION, COMMIT, END, ROLLBACK e ABORT de topo, em qualquer
// forma (WORK, TRANSACTION, AND CHAIN, ISOLATION LEVEL...), com ou sem ponto e
// vírgula, sozinhos na linha ou depois de outro comando.
const CONTROLE_DE_TRANSACAO = /^(BEGIN|START\s+TRANSACTION|COMMIT|END|ROLLBACK|ABORT)\b/i;

// O node-pg-migrate corta o arquivo num comentário "-- up migration" ou
// "-- down migration": o que vem depois do down vira desfazer e não roda.
const MARCADOR_DO_RUNNER = /^\s*--[\s-]*(up|down)\s+migration/im;

export function temTransacaoPropria(sql) {
  return comandosDeTopo(sql).some((comando) => CONTROLE_DE_TRANSACAO.test(comando));
}

/**
 * Arquivos de migração da pasta, em ordem. Arquivo que começa com dígito e foge
 * do padrão, número repetido, comentário que o runner leria como marcador e
 * controle de transação depois da 008 abortam antes de conectar: nada é pulado
 * nem cortado em silêncio.
 */
export function listarMigracoes(pasta = PASTA_MIGRACOES) {
  const nomes = readdirSync(pasta).filter((nome) => /^\d/.test(nome)).sort();
  const vistos = new Set();
  for (const nome of nomes) {
    const casamento = PADRAO_ARQUIVO.exec(nome);
    if (!casamento) throw new Error(`Migração fora do padrão 000_nome.sql: ${nome}`);
    if (vistos.has(casamento[1])) throw new Error(`Número de migração repetido: ${casamento[1]}`);
    vistos.add(casamento[1]);
    const conteudo = readFileSync(path.join(pasta, nome), 'utf8');
    if (MARCADOR_DO_RUNNER.test(conteudo)) {
      throw new Error(`${nome} tem um comentário "up migration" ou "down migration", que cortaria o arquivo. Reescreva o comentário.`);
    }
    if (Number(casamento[1]) > ULTIMA_COM_TRANSACAO_PROPRIA && temTransacaoPropria(conteudo)) {
      throw new Error(`${nome} tem controle de transação próprio (BEGIN, COMMIT...). Migração nova é SQL puro: a transação é da ferramenta.`);
    }
  }
  return nomes.map((nome) => ({ nome: nome.replace(/\.sql$/, ''), caminho: path.join(pasta, nome) }));
}

async function comCliente(conexao, fn) {
  const cliente = new pg.Client(conexao);
  await cliente.connect();
  try {
    // Só os alvos locais têm host local: teste e produção exigem o host do Supabase.
    if (HOSTS_LOCAIS.has(conexao.host)) await cliente.query(SQL_RECUSA_SUPABASE);
    return await fn(cliente);
  } finally {
    await cliente.end();
  }
}

async function registrosDo(cliente) {
  const { rows: [{ existe }] } = await cliente.query('SELECT to_regclass($1) IS NOT NULL AS existe', [CONTROLE]);
  if (!existe) return null;
  const { rows } = await cliente.query(`SELECT name FROM ${CONTROLE} ORDER BY id`);
  return rows.map((r) => r.name);
}

/** Nomes já registrados no banco, em ordem; null se a tabela de controle não existe. */
export async function lerAplicadas(conexao) {
  return comCliente(conexao, registrosDo);
}

/** Aplicadas, pendentes e registradas sem arquivo. */
export async function situacao(conexao, pasta = PASTA_MIGRACOES) {
  const migracoes = listarMigracoes(pasta);
  const aplicadas = await lerAplicadas(conexao);
  const registradas = new Set(aplicadas ?? []);
  const nomes = new Set(migracoes.map((m) => m.nome));
  return {
    controleExiste: aplicadas !== null,
    aplicadas: aplicadas ?? [],
    pendentes: migracoes.filter((m) => !registradas.has(m.nome)).map((m) => m.nome),
    semArquivo: (aplicadas ?? []).filter((nome) => !nomes.has(nome)),
  };
}

// O runner anuncia cada migração antes de aplicá-la com esta linha.
const ANUNCIO_DA_MIGRACAO = /^### MIGRATION (.+) \(UP\) ###$/;

/** Linha do arquivo onde o Postgres apontou o erro, pela posição que ele devolve. */
function linhaDoErro(caminho, posicao) {
  if (!caminho || !posicao) return null;
  return readFileSync(caminho, 'utf8').slice(0, Number(posicao) - 1).split('\n').length;
}

/**
 * Aplica as pendentes, em ordem. Com exigirControle, recusa o banco sem nenhum
 * registro: sem reconciliação, a ferramenta rodaria tudo desde a 001 num banco
 * que já tem o schema. Tabela de controle vazia conta como não reconciliado.
 */
export async function aplicarPendentes(conexao, { pasta = PASTA_MIGRACOES, exigirControle = true, avisar = () => {} } = {}) {
  const migracoes = listarMigracoes(pasta);

  let emAndamento = null;
  const logger = {
    info: (mensagem) => {
      const anuncio = ANUNCIO_DA_MIGRACAO.exec(String(mensagem));
      if (anuncio) {
        emAndamento = anuncio[1];
        avisar(`Aplicando ${emAndamento}`);
      }
    },
    warn: (mensagem) => avisar(String(mensagem)),
    // O "Error executing" do runner traz o SQL inteiro; o erro sai abaixo, com o nome e a linha.
    error: () => {},
  };

  // Uma conexão só, a do comCliente: a recusa do supabase_admin no alvo local, a
  // leitura do controle e o runner dividem a mesma sessão. O runner recebe o
  // client já conectado, não abre conexão própria e não o fecha.
  return comCliente(conexao, async (cliente) => {
    const registradas = await registrosDo(cliente);
    if (exigirControle && (!registradas || registradas.length === 0)) {
      throw new Error(`Banco sem nenhum registro em ${CONTROLE}: reconcilie antes com marcar-ate, marcando as migrações que já estão nele.`);
    }
    try {
      const aplicadas = await runner({
        dbClient: cliente,
        // Os caminhos exatos da lista conferida acima, não um padrão de busca.
        dir: migracoes.map((m) => m.caminho),
        useGlob: true,
        migrationsSchema: ESQUEMA_CONTROLE,
        createMigrationsSchema: true,
        migrationsTable: TABELA_CONTROLE,
        direction: 'up',
        // Uma transação por migração, com o registro dela dentro, da 009 em diante;
        // nas 001 a 008, o COMMIT do próprio arquivo deixa o registro de fora.
        // Falha aborta ali: as anteriores ficam, a que falhou e as seguintes não entram.
        singleTransaction: false,
        // Pendente antes de uma já aplicada é erro, não aplicação fora de ordem.
        checkOrder: true,
        verbose: false,
        logger,
      });
      return aplicadas.map((m) => m.name);
    } catch (erro) {
      if (!emAndamento) throw erro;
      const caminho = migracoes.find((m) => m.nome === emAndamento)?.caminho;
      const linha = linhaDoErro(caminho, erro.position);
      throw new Error(`Falhou em ${emAndamento}${linha ? `, linha ${linha}` : ''}: ${erro.message}`, { cause: erro });
    }
  });
}

/**
 * Reconciliação: registra como aplicadas, SEM executar, as migrações até
 * `ultima`, inclusive, numa transação só: ou todas entram, ou nenhuma. Só no
 * banco ainda sem registro; depois disso, o caminho é aplicar.
 *
 * Não usa o modo fake do node-pg-migrate, que grava um registro por vez, fora
 * de transação. A tabela é criada com a mesma definição que o runner usa.
 */
export async function marcarAte(conexao, ultima, { pasta = PASTA_MIGRACOES } = {}) {
  const migracoes = listarMigracoes(pasta);
  const indice = migracoes.findIndex((m) => m.nome === ultima);
  if (indice === -1) throw new Error(`Migração não encontrada: ${ultima}`);
  const nomes = migracoes.slice(0, indice + 1).map((m) => m.nome);

  return comCliente(conexao, async (cliente) => {
    await cliente.query('BEGIN');
    try {
      const { rows: [{ obtido }] } = await cliente.query(`SELECT pg_try_advisory_xact_lock(${LOCK_DO_RUNNER}) AS obtido`);
      if (!obtido) throw new Error('Outra execução da ferramenta está em andamento neste banco.');
      await cliente.query(`CREATE SCHEMA IF NOT EXISTS ${ESQUEMA_CONTROLE}`);
      await cliente.query(`CREATE TABLE IF NOT EXISTS ${CONTROLE} (id SERIAL PRIMARY KEY, name varchar(255) NOT NULL, run_on timestamp NOT NULL)`);
      const { rows: [{ total }] } = await cliente.query(`SELECT count(*)::int AS total FROM ${CONTROLE}`);
      if (total > 0) {
        throw new Error(`O banco já tem ${total} migração(ões) registrada(s); a reconciliação é só para o primeiro registro.`);
      }
      for (const nome of nomes) {
        await cliente.query(`INSERT INTO ${CONTROLE} (name, run_on) VALUES ($1, NOW())`, [nome]);
      }
      await cliente.query('COMMIT');
      return nomes;
    } catch (erro) {
      await cliente.query('ROLLBACK');
      throw erro;
    }
  });
}

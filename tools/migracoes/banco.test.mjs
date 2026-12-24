import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  aplicarPendentes, configurarConexao, lerAplicadas, listarMigracoes, marcarAte, PASTA_MIGRACOES, situacao,
  SQL_RECUSA_SUPABASE,
} from './migracoes.mjs';

// Contra um Postgres descartável, nunca o Supabase: cada teste apaga os schemas
// public, migracoes e auth inteiros. A guarda do alvo local recusa qualquer
// host que não seja localhost, e o zerarBanco começa pela mesma recusa do
// supabase_admin que a ferramenta faz no alvo local, para o caso de um
// localhost que seja um túnel até um Supabase. Exemplo:
//   docker run --rm -d --name lawfy-migracoes -e POSTGRES_PASSWORD=teste -p 55432:5432 postgres:15-alpine
//   LAWFY_LOCAL_DB_URL=postgresql://postgres:teste@127.0.0.1:55432/postgres npm run test:banco
//
// O que o Supabase já traz e as migrações usam (auth.uid(), auth.users e os
// papéis anon, authenticated e service_role) é recriado num stub mínimo.

const conexao = configurarConexao('local', process.env.LAWFY_LOCAL_DB_URL);
// O mesmo banco descartável, pelo host dado: o túnel mais comum usa localhost.
function conexaoPeloHost(host) {
  const url = new URL(process.env.LAWFY_LOCAL_DB_URL);
  url.hostname = host;
  return configurarConexao('local', url.href);
}
const TODAS = listarMigracoes().map((m) => m.nome);

async function sql(texto) {
  const cliente = new pg.Client(conexao);
  await cliente.connect();
  try {
    return (await cliente.query(texto)).rows;
  } finally {
    await cliente.end();
  }
}

const tabelasPublic = async () =>
  (await sql("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY 1")).map((r) => r.table_name);

// Um texto só, num comando só: o Postgres roda tudo numa transação implícita, e a
// recusa do supabase_admin desfaz o resto antes de qualquer DROP valer.
async function zerarBanco() {
  await sql(`
    ${SQL_RECUSA_SUPABASE}
    DROP SCHEMA IF EXISTS migracoes CASCADE;
    DROP SCHEMA IF EXISTS public CASCADE;
    DROP SCHEMA IF EXISTS auth CASCADE;
    CREATE SCHEMA public;
    DO $$ BEGIN
      IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
      IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
      IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
    END $$;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users (id uuid PRIMARY KEY);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
      $f$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $f$;
  `);
}

// O CLI de verdade, num processo filho, contra o banco descartável.
const CLI = fileURLToPath(new URL('./migrar.mjs', import.meta.url));
const rodarCli = (...args) => spawnSync(process.execPath, [CLI, 'local', ...args], {
  env: { PATH: process.env.PATH, LAWFY_LOCAL_DB_URL: process.env.LAWFY_LOCAL_DB_URL }, encoding: 'utf8', timeout: 15_000,
});

// Simula um túnel até um Supabase: o papel existe só durante fn.
async function comSupabaseAdmin(fn) {
  await sql('CREATE ROLE supabase_admin NOLOGIN');
  try {
    await fn();
  } finally {
    await sql('DROP ROLE supabase_admin');
  }
}

const sentinelas = async () =>
  (await sql("SELECT table_schema FROM information_schema.tables WHERE table_name = 'sentinela' ORDER BY 1")).map((r) => r.table_schema);

// Como o SQL editor fazia: o arquivo inteiro, sem registro.
async function aplicarAMao(nomes) {
  for (const nome of nomes) await sql(readFileSync(path.join(PASTA_MIGRACOES, `${nome}.sql`), 'utf8'));
}

// As migrações reais numa pasta temporária, mais as extras do teste.
const pastasTemporarias = [];
function pastaCom(extras) {
  const pasta = mkdtempSync(path.join(tmpdir(), 'migracoes-'));
  pastasTemporarias.push(pasta);
  cpSync(PASTA_MIGRACOES, pasta, { recursive: true });
  for (const [nome, conteudo] of Object.entries(extras)) writeFileSync(path.join(pasta, nome), conteudo);
  return pasta;
}

// A tabela de controle com a mesma definição que o runner e o marcarAte usam.
const CRIAR_CONTROLE = `
  CREATE SCHEMA IF NOT EXISTS migracoes;
  CREATE TABLE IF NOT EXISTS migracoes.aplicadas (id SERIAL PRIMARY KEY, name varchar(255) NOT NULL, run_on timestamp NOT NULL);
`;

// Faz o INSERT do registro de uma migração falhar, depois de ela ter rodado.
const falharRegistroDe = (nome) => sql(`
  ${CRIAR_CONTROLE}
  CREATE FUNCTION migracoes.recusar_registro() RETURNS trigger LANGUAGE plpgsql AS $f$
  BEGIN
    IF NEW.name = '${nome}' THEN RAISE EXCEPTION 'registro recusado pelo teste: %', NEW.name; END IF;
    RETURN NEW;
  END $f$;
  CREATE TRIGGER recusar_registro BEFORE INSERT ON migracoes.aplicadas
    FOR EACH ROW EXECUTE FUNCTION migracoes.recusar_registro();
`);

describe('migrações num Postgres descartável', () => {
  beforeEach(zerarBanco);
  afterAll(() => pastasTemporarias.forEach((p) => rmSync(p, { recursive: true, force: true })));

  it('zerarBanco recusa o banco com o papel supabase_admin e não apaga nenhum dos três schemas', async () => {
    // Arrange: uma tabela que não pode sumir em cada schema que a limpeza apaga
    await sql(`
      CREATE TABLE public.sentinela (x int);
      CREATE TABLE auth.sentinela (x int);
      CREATE SCHEMA migracoes;
      CREATE TABLE migracoes.sentinela (x int);
    `);

    // Act / Assert
    await comSupabaseAdmin(async () => {
      await expect(zerarBanco()).rejects.toThrow('supabase_admin');
      expect(await sentinelas()).toEqual(['auth', 'migracoes', 'public']);
    });
  });

  it.each(['127.0.0.1', 'localhost'])('alvo local em %s com o papel supabase_admin: toda operação da ferramenta recusa antes de ler ou gravar', async (host) => {
    // Arrange
    const alvo = conexaoPeloHost(host);
    await sql('CREATE TABLE public.sentinela (x int)');

    await comSupabaseAdmin(async () => {
      // Act / Assert: inclusive o aplicar sem exigir controle, o caminho do alvo local
      for (const operacao of [
        () => lerAplicadas(alvo),
        () => situacao(alvo),
        () => aplicarPendentes(alvo, { exigirControle: false }),
        () => aplicarPendentes(alvo),
        () => marcarAte(alvo, '008_calendario_forense'),
      ]) {
        await expect(operacao()).rejects.toThrow('supabase_admin');
      }
      expect(await tabelasPublic()).toEqual(['sentinela']);
      expect(await sql("SELECT to_regnamespace('migracoes') IS NULL AS sem_controle")).toEqual([{ sem_controle: true }]);
    });
  });

  it('aplicar usa uma conexão só, a que passou pela recusa do supabase_admin: o runner não abre a dele', async () => {
    // Arrange
    const conectar = vi.spyOn(pg.Client.prototype, 'connect');
    try {
      // Act: do banco vazio, como no alvo local, e de novo, já com controle
      await aplicarPendentes(conexao, { exigirControle: false });
      const primeira = conectar.mock.calls.length;
      await aplicarPendentes(conexao);

      // Assert
      expect(primeira).toBe(1);
      expect(conectar).toHaveBeenCalledTimes(2);
    } finally {
      conectar.mockRestore();
    }
  });

  it.each([['status'], ['aplicar'], ['marcar-ate', '008_calendario_forense']])(
    'CLI local %s com o papel supabase_admin recusa e sai com 1 sem gravar',
    async (...args) => {
      await comSupabaseAdmin(async () => {
        // Act
        const r = rodarCli(...args);

        // Assert
        expect(r.status).toBe(1);
        expect(r.stderr).toContain('supabase_admin');
        expect(r.stdout).not.toContain('Aplicando');
        expect(await tabelasPublic()).toEqual([]);
        expect(await sql("SELECT to_regnamespace('migracoes') IS NULL AS sem_controle")).toEqual([{ sem_controle: true }]);
      });
    },
  );

  it('aplica da 001 à última a partir do banco vazio, em ordem, e registra cada uma', async () => {
    // Act
    const avisos = [];
    const aplicadas = await aplicarPendentes(conexao, { exigirControle: false, avisar: (m) => avisos.push(m) });

    // Assert
    expect(aplicadas).toEqual(TODAS);
    expect(avisos.filter((m) => m.startsWith('Aplicando '))).toEqual(TODAS.map((n) => `Aplicando ${n}`));
    expect(await lerAplicadas(conexao)).toEqual(TODAS);
    expect(await tabelasPublic()).toEqual(expect.arrayContaining(['clientes', 'processos', 'prazo', 'compromisso']));
    // O controle fica fora do public, que o PostgREST expõe.
    expect(await tabelasPublic()).not.toContain('aplicadas');
  });

  it('rodar de novo não reaplica nada nem mexe no registro', async () => {
    // Arrange
    await aplicarPendentes(conexao, { exigirControle: false });
    const registroAntes = await sql('SELECT id, name, run_on FROM migracoes.aplicadas ORDER BY id');

    // Act
    const segunda = await aplicarPendentes(conexao);

    // Assert
    expect(segunda).toEqual([]);
    expect(await sql('SELECT id, name, run_on FROM migracoes.aplicadas ORDER BY id')).toEqual(registroAntes);
    expect((await situacao(conexao)).pendentes).toEqual([]);
  });

  it('sem reconciliar, aplicar num banco que exige controle é recusado e nada roda', async () => {
    // Act / Assert
    await expect(aplicarPendentes(conexao)).rejects.toThrow('reconcilie antes');
    expect(await tabelasPublic()).toEqual([]);
    expect(await lerAplicadas(conexao)).toBeNull();
  });

  it('tabela de controle vazia conta como não reconciliado: aplicar recusa e nada roda', async () => {
    // Arrange: como depois de uma marcação interrompida
    await sql(CRIAR_CONTROLE);

    // Act / Assert
    await expect(aplicarPendentes(conexao)).rejects.toThrow('sem nenhum registro');
    expect(await tabelasPublic()).toEqual([]);
    expect(await lerAplicadas(conexao)).toEqual([]);
  });

  it('status avisa sobre a tabela de controle só quando ela não existe ou está vazia, um aviso de cada vez', async () => {
    const SEM_TABELA = 'Tabela de controle: ainda não existe (banco não reconciliado).';
    const VAZIA = 'Tabela de controle: existe, mas está vazia (banco não reconciliado).';
    const avisos = () => {
      const r = rodarCli('status');
      expect(r.status).toBe(0);
      return r.stdout.split('\n').filter((linha) => linha.startsWith('Tabela de controle:'));
    };

    // Sem a tabela
    expect(avisos()).toEqual([SEM_TABELA]);

    // Tabela vazia
    await sql(CRIAR_CONTROLE);
    expect(avisos()).toEqual([VAZIA]);

    // Reconciliado
    await marcarAte(conexao, '008_calendario_forense');
    expect(avisos()).toEqual([]);
  });

  it('a reconciliação marca sem executar: no banco vazio, nenhuma tabela aparece', async () => {
    // Act
    const marcadas = await marcarAte(conexao, '008_calendario_forense');

    // Assert
    expect(marcadas).toEqual(TODAS.slice(0, TODAS.indexOf('008_calendario_forense') + 1));
    expect(await lerAplicadas(conexao)).toEqual(marcadas);
    expect(await tabelasPublic()).toEqual([]);
  });

  it('banco como a produção, com 001 a 008 aplicadas à mão: marca até a 008 e aplica só a 009', async () => {
    // Arrange
    const ate008 = TODAS.slice(0, TODAS.indexOf('008_calendario_forense') + 1);
    await aplicarAMao(ate008);

    // Act
    await marcarAte(conexao, '008_calendario_forense');
    const pendentes = (await situacao(conexao)).pendentes;
    const aplicadas = await aplicarPendentes(conexao);

    // Assert
    expect(pendentes).toEqual(TODAS.slice(ate008.length));
    expect(aplicadas).toEqual(TODAS.slice(ate008.length));
    expect(aplicadas[0]).toBe('009_compromissos');
    expect(await tabelasPublic()).toContain('compromisso');
    expect(await lerAplicadas(conexao)).toEqual(TODAS);
  });

  it('banco como o lawfy-test, com tudo aplicado à mão: marca até a última e não sobra pendente', async () => {
    // Arrange
    await aplicarAMao(TODAS);

    // Act
    await marcarAte(conexao, TODAS.at(-1));

    // Assert
    expect(await aplicarPendentes(conexao)).toEqual([]);
    expect(await lerAplicadas(conexao)).toEqual(TODAS);
  });

  it('a reconciliação é tudo ou nada: se um registro falha, nenhum fica, e dá para repetir', async () => {
    // Arrange: o quinto registro falha
    await falharRegistroDe('005_compartilhamento_seguro');

    // Act
    const tentativa = marcarAte(conexao, '008_calendario_forense');

    // Assert: nem os quatro primeiros ficaram
    await expect(tentativa).rejects.toThrow('registro recusado pelo teste');
    expect(await lerAplicadas(conexao)).toEqual([]);

    // E, sem a falha, a mesma reconciliação passa
    await sql('DROP TRIGGER recusar_registro ON migracoes.aplicadas');
    expect(await marcarAte(conexao, '008_calendario_forense')).toHaveLength(8);
  });

  it('a reconciliação só vale para o primeiro registro e recusa nome desconhecido', async () => {
    // Arrange
    await marcarAte(conexao, '002_devedores');

    // Act / Assert
    await expect(marcarAte(conexao, '008_calendario_forense')).rejects.toThrow('primeiro registro');
    await expect(marcarAte(conexao, '099_nao_existe')).rejects.toThrow('não encontrada');
    expect(await lerAplicadas(conexao)).toEqual(['001_schema_inicial', '002_devedores']);
  });

  it('falha numa migração aborta: as seguintes não rodam nem são registradas, as anteriores ficam', async () => {
    // Arrange: as reais, mais uma que falha, e uma depois dela
    const pasta = pastaCom({
      '990_falha.sql': 'CREATE TABLE public.criada_pela_falha (x int);\nSELECT 1/0;\n',
      '991_depois.sql': 'CREATE TABLE public.depois_da_falha (x int);\n',
    });

    // Act
    const tentativa = aplicarPendentes(conexao, { pasta, exigirControle: false });

    // Assert: o erro diz a migração; nada da 990 nem da 991 ficou
    await expect(tentativa).rejects.toThrow('Falhou em 990_falha: division by zero');
    expect(await lerAplicadas(conexao)).toEqual(TODAS);
    const tabelas = await tabelasPublic();
    expect(tabelas).not.toContain('criada_pela_falha');
    expect(tabelas).not.toContain('depois_da_falha');
  });

  it('erro de sintaxe diz a migração e a linha do arquivo', async () => {
    // Arrange
    const pasta = pastaCom({ '990_sintaxe.sql': '-- comentário\nCREATE TABLE public.ok (x int);\nSELEC 1;\n' });

    // Act / Assert
    await expect(aplicarPendentes(conexao, { pasta, exigirControle: false }))
      .rejects.toThrow('Falhou em 990_sintaxe, linha 3: syntax error at or near "SELEC"');
    expect(await tabelasPublic()).not.toContain('ok');
  });

  it('aplicar e registrar são atômicos: se o registro falha depois da migração rodar, a migração é desfeita', async () => {
    // Arrange: tudo aplicado; a 990 roda sem erro, mas o registro dela é recusado
    await aplicarPendentes(conexao, { exigirControle: false });
    await falharRegistroDe('990_rodou');
    const pasta = pastaCom({ '990_rodou.sql': 'CREATE TABLE public.criada_pela_990 (x int);\n' });

    // Act
    const tentativa = aplicarPendentes(conexao, { pasta });

    // Assert: nem registro, nem a tabela que a migração criou
    await expect(tentativa).rejects.toThrow('Falhou em 990_rodou');
    expect(await lerAplicadas(conexao)).toEqual(TODAS);
    expect(await tabelasPublic()).not.toContain('criada_pela_990');
  });

  it('aplicar a 009 pela ferramenta também é atômico com o registro', async () => {
    // Arrange: como a produção, 001 a 008 marcadas; o registro da 009 é recusado
    await aplicarAMao(TODAS.slice(0, TODAS.indexOf('009_compromissos')));
    await marcarAte(conexao, '008_calendario_forense');
    await falharRegistroDe('009_compromissos');

    // Act / Assert: sem BEGIN/COMMIT próprio, a tabela da 009 é desfeita junto
    await expect(aplicarPendentes(conexao)).rejects.toThrow('Falhou em 009_compromissos');
    expect(await tabelasPublic()).not.toContain('compromisso');
    expect((await situacao(conexao)).pendentes[0]).toBe('009_compromissos');
  });

  it('migração registrada que sumiu do repo trava por ordem a que veio no lugar, sem aplicá-la', async () => {
    // Arrange: um PR abandonado aplicou e registrou a 990; outro PR traz uma 990 diferente
    await aplicarPendentes(conexao, { exigirControle: false });
    await sql("INSERT INTO migracoes.aplicadas (name, run_on) VALUES ('990_do_pr_abandonado', NOW())");
    const pasta = pastaCom({ '990_do_pr_novo.sql': 'CREATE TABLE public.do_pr_novo (x int);\n' });

    // Act / Assert
    await expect(aplicarPendentes(conexao, { pasta })).rejects.toThrow('preceding already run migration 990_do_pr_abandonado');
    expect(await tabelasPublic()).not.toContain('do_pr_novo');
  });
});

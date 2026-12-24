import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { afterEach, describe, expect, it } from 'vitest';
// Corta a rede deste processo de teste: uma tentativa de conexão falha o teste.
import './sem-rede.mjs';
import {
  comandosDeTopo, configurarConexao, listarMigracoes, REF_LAWFY_TEST, REF_PRODUCAO, temTransacaoPropria,
} from './migracoes.mjs';

// Offline: as guardas de alvo e de arquivo rodam antes de qualquer conexão. O
// host do pooler não existe e a rede está cortada, então nenhum teste chega a
// um banco, nem se um dia chamar uma função que conecta.

const SENHA = 'senha-que-nao-pode-vazar';
const POOLER = 'lawfy-teste-sem-rede.pooler.supabase.com';
const pooler = (ref, porta = 5432) => `postgresql://postgres.${ref}:${SENHA}@${POOLER}:${porta}/postgres`;
const direta = (ref) => `postgresql://postgres:${SENHA}@db.${ref}.supabase.co:5432/postgres`;
const LOCAL = `postgresql://postgres:${SENHA}@127.0.0.1:55432/postgres`;
const OUTRO_REF = 'abcdefghijklmnopqrst';
const semCi = { ambiente: {} };

// A mensagem de erro nunca cita a URL nem a senha.
function erroDe(alvo, url, opcoes = semCi) {
  try {
    configurarConexao(alvo, url, opcoes);
  } catch (erro) {
    expect(erro.message).not.toContain(SENHA);
    expect(erro.message).not.toContain('pooler.supabase.com');
    return erro.message;
  }
  throw new Error('esperava recusa');
}

it('controle: a rede está cortada neste arquivo e uma conexão falha o teste', async () => {
  // Arrange
  const conexao = configurarConexao('teste', pooler(REF_LAWFY_TEST), semCi);

  // Act / Assert: o vitest transforma o process.exit(97) do corte em erro
  await expect(new pg.Client(conexao).connect()).rejects.toThrow('process.exit unexpectedly called with "97"');
});

describe('configurarConexao: alvo efetivo', () => {
  it('teste aceita o Session pooler legítimo do lawfy-test e devolve só campos explícitos, sem a string', () => {
    // Act
    const conexao = configurarConexao('teste', pooler(REF_LAWFY_TEST), semCi);

    // Assert
    expect(conexao).toEqual({
      host: POOLER, port: 5432, user: `postgres.${REF_LAWFY_TEST}`, password: SENHA, database: 'postgres',
      ssl: expect.objectContaining({ rejectUnauthorized: true }),
    });
    expect(conexao).not.toHaveProperty('connectionString');
  });

  it('teste aceita a conexão direta do lawfy-test, e porta ausente vira 5432, não o PGPORT', () => {
    expect(configurarConexao('teste', direta(REF_LAWFY_TEST), semCi)).toMatchObject({ host: `db.${REF_LAWFY_TEST}.supabase.co`, port: 5432 });
    expect(configurarConexao('teste', `postgresql://postgres:${SENHA}@db.${REF_LAWFY_TEST}.supabase.co/postgres`, semCi).port).toBe(5432);
  });

  it('producao aceita só a ref da produção, pelo pooler e pela conexão direta', () => {
    expect(configurarConexao('producao', pooler(REF_PRODUCAO), semCi)).toMatchObject({ user: `postgres.${REF_PRODUCAO}`, port: 5432 });
    expect(configurarConexao('producao', direta(REF_PRODUCAO), semCi)).toMatchObject({ host: `db.${REF_PRODUCAO}.supabase.co` });
    expect(erroDe('producao', pooler(REF_LAWFY_TEST))).toContain('não é da produção');
    expect(erroDe('producao', pooler(OUTRO_REF))).toContain('não é da produção');
    expect(erroDe('producao', LOCAL)).toContain('não é da produção');
  });

  it('local só aceita localhost, sem TLS', () => {
    expect(configurarConexao('local', LOCAL, semCi)).toMatchObject({ host: '127.0.0.1', port: 55432, ssl: false });
    expect(configurarConexao('local', `postgresql://postgres:${SENHA}@localhost/postgres`, semCi).ssl).toBe(false);
    expect(erroDe('local', pooler(OUTRO_REF))).toContain('só aceita localhost');
  });

  it('teste recusa outro projeto, host que só contém a ref e host fora do Supabase', () => {
    expect(erroDe('teste', pooler(OUTRO_REF))).toContain('não é do lawfy-test');
    expect(erroDe('teste', pooler(REF_PRODUCAO))).toContain('não é do lawfy-test');
    expect(erroDe('teste', `postgresql://postgres:${SENHA}@db.${REF_LAWFY_TEST}.supabase.co.evil.com:5432/postgres`)).toContain('não é do lawfy-test');
    expect(erroDe('teste', `postgresql://postgres.${REF_LAWFY_TEST}:${SENHA}@example.com:5432/postgres`)).toContain('não é do lawfy-test');
  });
});

describe('configurarConexao: contornos pela query', () => {
  // Cada um destes o parser do pg honraria, redirecionando a conexão.
  it.each([
    ['local apontado para o pooler por ?host=', 'local', `${LOCAL}?host=${POOLER}&user=postgres.${REF_PRODUCAO}`],
    ['local apontado para a conexão direta por ?host=', 'local', `${LOCAL}?host=db.${REF_PRODUCAO}.supabase.co`],
    ['teste levado à produção por ?user=', 'teste', `${pooler(REF_LAWFY_TEST)}?user=postgres.${REF_PRODUCAO}`],
    ['teste levado a outro host por ?host=', 'teste', `${direta(REF_LAWFY_TEST)}?host=db.${REF_PRODUCAO}.supabase.co`],
    ['teste no modo transação por ?port=6543', 'teste', `${pooler(REF_LAWFY_TEST)}?port=6543`],
    ['produção levada ao localhost por ?host=', 'producao', `${pooler(REF_PRODUCAO)}?host=localhost`],
    ['senha trocada por ?password=', 'teste', `${pooler(REF_LAWFY_TEST)}?password=outra`],
    ['verificação do TLS desligada por ?sslmode=', 'teste', `${pooler(REF_LAWFY_TEST)}?sslmode=no-verify`],
    ['certificado trocado por ?sslrootcert=', 'producao', `${pooler(REF_PRODUCAO)}?sslrootcert=/tmp/x.crt`],
    ['semântica do libpq por ?uselibpqcompat=', 'producao', `${pooler(REF_PRODUCAO)}?uselibpqcompat=true&sslmode=require`],
    ['parâmetro com maiúscula, ?HOST=', 'local', `${LOCAL}?HOST=${POOLER}`],
  ])('recusa %s', (_, alvo, url) => {
    expect(erroDe(alvo, url)).toContain('Tire os parâmetros');
  });

  it('recusa porta diferente de 5432 nos remotos, inclusive o pooler em modo transação', () => {
    expect(erroDe('teste', pooler(REF_LAWFY_TEST, 6543))).toContain('porta 6543');
    expect(erroDe('producao', pooler(REF_PRODUCAO, 6543))).toContain('porta 6543');
    expect(erroDe('teste', `postgresql://postgres:${SENHA}@db.${REF_LAWFY_TEST}.supabase.co:5433/postgres`)).toContain('porta 5433');
  });

  it('recusa banco diferente de postgres nos remotos', () => {
    expect(erroDe('teste', `postgresql://postgres.${REF_LAWFY_TEST}:${SENHA}@${POOLER}:5432/outro`)).toContain('banco postgres');
  });

  it('recusa URL sem host, que cairia no PGHOST ou no socket local', () => {
    expect(erroDe('local', 'postgresql:///postgres')).toContain('host, usuário e banco');
    expect(erroDe('local', 'postgresql://127.0.0.1:55432/postgres')).toContain('host, usuário e banco');
    expect(erroDe('local', `postgresql://postgres:${SENHA}@/postgres`)).toContain('não é uma URL válida');
  });

  it('recusa variável ausente, URL inválida, protocolo errado e alvo desconhecido', () => {
    expect(erroDe('teste', undefined)).toBe('LAWFY_TEST_DB_URL não está definida no ambiente.');
    expect(erroDe('producao', '')).toBe('LAWFY_PROD_DB_URL não está definida no ambiente.');
    expect(erroDe('teste', 'não é url')).toBe('LAWFY_TEST_DB_URL não é uma URL válida.');
    expect(erroDe('teste', `mysql://u:${SENHA}@db.${REF_LAWFY_TEST}.supabase.co/x`)).toContain('postgresql://');
    expect(erroDe('homologacao', pooler(OUTRO_REF))).toContain('Alvo desconhecido');
  });

  it('producao recusa no CI antes de olhar a URL; os outros alvos rodam no CI', () => {
    expect(erroDe('producao', pooler(REF_PRODUCAO), { ambiente: { CI: 'true' } })).toContain('não roda no CI');
    expect(erroDe('producao', undefined, { ambiente: { CI: 'true' } })).toContain('não roda no CI');
    expect(configurarConexao('teste', pooler(REF_LAWFY_TEST), { ambiente: { CI: 'true' } }).user).toBe(`postgres.${REF_LAWFY_TEST}`);
  });
});

describe('controle de transação próprio', () => {
  it.each([
    'BEGIN;', 'begin ;', 'BEGIN TRANSACTION;', 'BEGIN WORK;', 'BEGIN ISOLATION LEVEL SERIALIZABLE;',
    'START TRANSACTION;', 'START TRANSACTION ISOLATION LEVEL SERIALIZABLE;',
    'COMMIT;', 'COMMIT WORK;', 'COMMIT AND CHAIN;', 'END;', 'END TRANSACTION;', 'END WORK;',
    'ROLLBACK;', 'ROLLBACK TO SAVEPOINT s;', 'ABORT;',
    'select 1; COMMIT;', 'CREATE TABLE t (x int); commit',
    'select 1;\nCOMMIT',
  ])('pega %j', (sql) => {
    expect(temTransacaoPropria(sql)).toBe(true);
  });

  it.each([
    ['bloco PL/pgSQL com BEGIN e END', 'CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql AS $$\nBEGIN\n  IF true THEN PERFORM 1; END IF;\nEND;\n$$;'],
    ['DO com tag no cifrão', "DO $corpo$ BEGIN RAISE NOTICE 'x'; END $corpo$;"],
    ['literal com COMMIT', "INSERT INTO t VALUES ('COMMIT; END;');"],
    ['literal com aspas dobradas', "SELECT 'it''s; BEGIN;';"],
    ['comentário de linha', '-- BEGIN;\n-- COMMIT;\nSELECT 1;'],
    ['comentário de bloco aninhado', '/* BEGIN; /* COMMIT; */ END; */ SELECT 1;'],
    ['identificador entre aspas', 'CREATE TABLE "begin" (x int);'],
    ['palavra no meio do comando', 'CREATE TABLE ending (began int); SELECT 1 AS commit_count;'],
  ])('não confunde: %s', (_, sql) => {
    expect(temTransacaoPropria(sql)).toBe(false);
  });

  it('comandosDeTopo separa por ponto e vírgula fora de literal e de corpo', () => {
    expect(comandosDeTopo("SELECT 'a;b'; DO $$ BEGIN END $$; SELECT 2")).toEqual(['SELECT  x', 'DO  $$', 'SELECT 2']);
  });
});

describe('listarMigracoes', () => {
  let pasta;
  const criar = (arquivos) => {
    pasta = mkdtempSync(path.join(tmpdir(), 'migracoes-'));
    for (const [nome, sql] of Object.entries(arquivos)) writeFileSync(path.join(pasta, nome), sql);
    return pasta;
  };
  afterEach(() => pasta && rmSync(pasta, { recursive: true, force: true }));

  it('as migrações reais do repo: 001 em diante, em ordem, sem functions.sql nem rls_policies.sql', () => {
    const nomes = listarMigracoes().map((m) => m.nome);
    expect(nomes[0]).toBe('001_schema_inicial');
    expect(nomes).toContain('009_compromissos');
    expect(nomes).toEqual([...nomes].sort());
    expect(nomes.every((n) => /^\d{3}_/.test(n))).toBe(true);
  });

  it('a 009 real já está sem controle de transação próprio', () => {
    const { caminho } = listarMigracoes().find((m) => m.nome === '009_compromissos');
    expect(temTransacaoPropria(readFileSync(caminho, 'utf8'))).toBe(false);
  });

  it('ignora arquivo que não começa com dígito', () => {
    expect(listarMigracoes(criar({ '001_a.sql': 'select 1;', 'functions.sql': 'x', 'README.md': 'x' })).map((m) => m.nome)).toEqual(['001_a']);
  });

  it.each(['010-hifen.sql', '10_dois_digitos.sql', '010_Maiuscula.sql', '010_sem_extensao', '0010_quatro.sql'])(
    'aborta com arquivo numerado fora do padrão: %s',
    (nome) => {
      expect(() => listarMigracoes(criar({ '001_a.sql': 'select 1;', [nome]: 'select 1;' }))).toThrow('fora do padrão');
    },
  );

  it('aborta com número repetido', () => {
    expect(() => listarMigracoes(criar({ '010_a.sql': 'select 1;', '010_b.sql': 'select 1;' }))).toThrow('repetido');
  });

  it('aceita controle de transação até a 008 e aborta da 009 em diante', () => {
    expect(listarMigracoes(criar({ '008_legado.sql': 'BEGIN;\nselect 1;\nCOMMIT;\n' }))).toHaveLength(1);
    expect(() => listarMigracoes(criar({ '009_nova.sql': 'BEGIN;\nselect 1;\nCOMMIT;\n' }))).toThrow('controle de transação');
    expect(() => listarMigracoes(criar({ '010_nova.sql': 'select 1; END TRANSACTION;\n' }))).toThrow('controle de transação');
  });

  it('não confunde bloco PL/pgSQL com transação própria', () => {
    const funcao = 'CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql AS $$\nBEGIN\n  PERFORM 1;\nEND;\n$$;\n';
    expect(listarMigracoes(criar({ '010_funcao.sql': funcao }))).toHaveLength(1);
  });

  it.each(['-- up migration', '-- Down Migration', '  -- - down migration: desfaz'])(
    'aborta com comentário que o runner leria como marcador: %j',
    (comentario) => {
      expect(() => listarMigracoes(criar({ '005_x.sql': `select 1;\n${comentario}\nselect 2;\n` }))).toThrow('cortaria o arquivo');
    },
  );
});

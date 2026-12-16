-- =============================================================================
-- Lawfy — Migration 001: schema inicial
-- =============================================================================
-- Schema base de produção, que até esta migration não estava versionado.
-- Convenção: cada migration é um arquivo SQL numerado em database/, aplicado
-- em ordem crescente no SQL Editor do Supabase.
--
-- Fonte de verdade: estrutura levantada do catálogo do Postgres de produção em
-- 30/11/2026, mais o conteúdo de database/rls_policies.sql e
-- database/functions.sql.
--
-- Idempotente: pode ser reaplicada sem erro e sem perder dados.
--   - Tabelas com CREATE TABLE IF NOT EXISTS. Se a tabela já existe, nada nela
--     é alterado: colunas, constraints e chaves estrangeiras ficam como estão.
--   - Função com CREATE OR REPLACE.
--   - RLS com ENABLE, que não falha se já estiver ligado.
--   - Cada política é removida com DROP POLICY IF EXISTS e recriada.
--
-- Roda numa transação: se qualquer comando falhar, nada é aplicado.
--
-- Fora do escopo desta migration:
--   - GRANTs para anon, authenticated e service_role. O Supabase os concede
--     por privilégio padrão às tabelas criadas pelo SQL Editor.
--   - A política "leitura_propria" que existe em produção como duplicata de
--     "select_own" (ver comentário na seção de RLS). Ela não é criada nem
--     removida aqui.
-- =============================================================================

BEGIN;

-- =============================================================================
-- TABELAS
-- =============================================================================
-- Criadas em ordem de dependência. ids com serial (sequência com nextval).
-- Chaves estrangeiras declaradas junto da tabela, todas com ON DELETE CASCADE:
-- excluir um cliente apaga em cadeia seus processos, os lançamentos desses
-- processos, as parcelas desses lançamentos e as permissões de compartilhamento.
--
-- Colunas user_id: só a de cliente_permissoes tem chave estrangeira, para
-- auth.users, com ON DELETE CASCADE, conforme o catálogo de produção de 30/11.
-- As de clientes, processos, financeiro e parcelas não têm chave estrangeira.

CREATE TABLE IF NOT EXISTS public.clientes (
  id           serial PRIMARY KEY,
  nome         varchar(255) NOT NULL,
  cpf_cnpj     varchar(20)  NOT NULL UNIQUE,
  criado_em    timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
  telefone     varchar(20),
  user_id      uuid DEFAULT auth.uid(),
  cep          varchar,
  logradouro   varchar,
  numero       varchar,
  complemento  varchar,
  bairro       varchar,
  cidade       varchar,
  estado       varchar(2)
);

-- tipo e status: defaults com inicial maiúscula, iguais à produção. O app sempre
-- envia os dois campos em minúsculo, então o default não é usado na prática.
-- numero_processo é UNIQUE mas anulável: vários processos sem número são aceitos.
CREATE TABLE IF NOT EXISTS public.processos (
  id               serial PRIMARY KEY,
  numero_processo  varchar(50) UNIQUE,
  nome_partes      text,
  cliente_id       integer
                   CONSTRAINT processos_cliente_id_fkey
                   REFERENCES public.clientes (id) ON DELETE CASCADE,
  criado_em        timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
  user_id          uuid DEFAULT auth.uid(),
  tipo             text DEFAULT 'Extrajudicial',
  status           text DEFAULT 'Ativo'
);

CREATE TABLE IF NOT EXISTS public.financeiro (
  id           serial PRIMARY KEY,
  processo_id  integer
               CONSTRAINT financeiro_processo_id_fkey
               REFERENCES public.processos (id) ON DELETE CASCADE,
  tipo         varchar(50),
  valor_total  numeric(10,2) NOT NULL,
  descricao    text,
  status       varchar(20) DEFAULT 'pendente',
  user_id      uuid DEFAULT auth.uid()
);

CREATE TABLE IF NOT EXISTS public.parcelas (
  id               serial PRIMARY KEY,
  financeiro_id    integer
                   CONSTRAINT parcelas_financeiro_id_fkey
                   REFERENCES public.financeiro (id) ON DELETE CASCADE,
  valor_parcela    numeric(10,2) NOT NULL,
  data_vencimento  date NOT NULL,
  data_pagamento   date,
  pago             boolean DEFAULT false,
  user_id          uuid DEFAULT auth.uid()
);

-- Chave primária composta; não tem coluna id.
CREATE TABLE IF NOT EXISTS public.cliente_permissoes (
  cliente_id  integer NOT NULL
              CONSTRAINT cliente_permissoes_cliente_id_fkey
              REFERENCES public.clientes (id) ON DELETE CASCADE,
  user_id     uuid    NOT NULL
              CONSTRAINT cliente_permissoes_user_id_fkey
              REFERENCES auth.users (id) ON DELETE CASCADE,
  PRIMARY KEY (cliente_id, user_id)
);

-- =============================================================================
-- FUNÇÕES (conteúdo de database/functions.sql)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- compartilhar_cliente
-- Substitui todas as permissões de um cliente atomicamente (DELETE + INSERT
-- numa única transação — se o INSERT falhar, o DELETE é revertido)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION compartilhar_cliente(p_cliente_id integer, p_user_ids uuid[])
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  DELETE FROM cliente_permissoes WHERE cliente_id = p_cliente_id;

  IF array_length(p_user_ids, 1) > 0 THEN
    INSERT INTO cliente_permissoes (cliente_id, user_id)
    SELECT p_cliente_id, unnest(p_user_ids);
  END IF;
END;
$$;

-- =============================================================================
-- RLS E POLÍTICAS (conteúdo de database/rls_policies.sql)
-- =============================================================================
-- Cada política é removida antes de ser criada, para a migration poder ser
-- reaplicada. Tudo dentro da mesma transação: não há janela sem política.

-- -----------------------------------------------------------------------------
-- CLIENTE_PERMISSOES
-- Tabela de compartilhamento: relaciona um cliente com usuários que têm acesso
-- Nota: leitura_propria e select_own são duplicatas — manter apenas select_own
-- -----------------------------------------------------------------------------

ALTER TABLE cliente_permissoes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own" ON cliente_permissoes;
CREATE POLICY "select_own" ON cliente_permissoes
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "insert_own" ON cliente_permissoes;
CREATE POLICY "insert_own" ON cliente_permissoes
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "update_own" ON cliente_permissoes;
CREATE POLICY "update_own" ON cliente_permissoes
  FOR UPDATE USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "delete_own" ON cliente_permissoes;
CREATE POLICY "delete_own" ON cliente_permissoes
  FOR DELETE USING (auth.uid() = user_id);

-- -----------------------------------------------------------------------------
-- CLIENTES
-- Usuário vê/edita seus próprios clientes + clientes compartilhados com ele
-- -----------------------------------------------------------------------------

ALTER TABLE clientes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "insert_proprio" ON clientes;
CREATE POLICY "insert_proprio" ON clientes
  FOR INSERT WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "select_proprio_ou_compartilhado" ON clientes;
CREATE POLICY "select_proprio_ou_compartilhado" ON clientes
  FOR SELECT USING (
    user_id = auth.uid()
    OR id IN (
      SELECT cliente_id FROM cliente_permissoes WHERE user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "update_proprio_ou_compartilhado" ON clientes;
CREATE POLICY "update_proprio_ou_compartilhado" ON clientes
  FOR UPDATE USING (
    user_id = auth.uid()
    OR id IN (
      SELECT cliente_id FROM cliente_permissoes WHERE user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "delete_proprio" ON clientes;
CREATE POLICY "delete_proprio" ON clientes
  FOR DELETE USING (user_id = auth.uid());

-- -----------------------------------------------------------------------------
-- PROCESSOS
-- Acesso via cliente: próprios ou compartilhados
-- -----------------------------------------------------------------------------

ALTER TABLE processos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "acesso_via_cliente" ON processos;
CREATE POLICY "acesso_via_cliente" ON processos
  FOR ALL
  USING (
    cliente_id IN (
      SELECT id FROM clientes WHERE user_id = auth.uid()
      UNION
      SELECT cliente_id FROM cliente_permissoes WHERE user_id = auth.uid()
    )
  )
  WITH CHECK (
    cliente_id IN (
      SELECT id FROM clientes WHERE user_id = auth.uid()
      UNION
      SELECT cliente_id FROM cliente_permissoes WHERE user_id = auth.uid()
    )
  );

-- -----------------------------------------------------------------------------
-- FINANCEIRO
-- Acesso via processo → cliente: próprios ou compartilhados
-- -----------------------------------------------------------------------------

ALTER TABLE financeiro ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "acesso_via_processo" ON financeiro;
CREATE POLICY "acesso_via_processo" ON financeiro
  FOR ALL
  USING (
    processo_id IN (
      SELECT p.id FROM processos p
      WHERE p.cliente_id IN (
        SELECT id FROM clientes WHERE user_id = auth.uid()
        UNION
        SELECT cliente_id FROM cliente_permissoes WHERE user_id = auth.uid()
      )
    )
  )
  WITH CHECK (
    processo_id IN (
      SELECT p.id FROM processos p
      WHERE p.cliente_id IN (
        SELECT id FROM clientes WHERE user_id = auth.uid()
        UNION
        SELECT cliente_id FROM cliente_permissoes WHERE user_id = auth.uid()
      )
    )
  );

-- -----------------------------------------------------------------------------
-- PARCELAS
-- Acesso via financeiro → processo → cliente: próprios ou compartilhados
-- -----------------------------------------------------------------------------

ALTER TABLE parcelas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "acesso_via_financeiro" ON parcelas;
CREATE POLICY "acesso_via_financeiro" ON parcelas
  FOR ALL
  USING (
    financeiro_id IN (
      SELECT f.id FROM financeiro f
      WHERE f.processo_id IN (
        SELECT p.id FROM processos p
        WHERE p.cliente_id IN (
          SELECT id FROM clientes WHERE user_id = auth.uid()
          UNION
          SELECT cliente_id FROM cliente_permissoes WHERE user_id = auth.uid()
        )
      )
    )
  )
  WITH CHECK (
    financeiro_id IN (
      SELECT f.id FROM financeiro f
      WHERE f.processo_id IN (
        SELECT p.id FROM processos p
        WHERE p.cliente_id IN (
          SELECT id FROM clientes WHERE user_id = auth.uid()
          UNION
          SELECT cliente_id FROM cliente_permissoes WHERE user_id = auth.uid()
        )
      )
    )
  );

COMMIT;

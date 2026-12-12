-- =============================================================================
-- Lawfy — Migration 002: devedores
-- =============================================================================
-- Cria o cadastro de devedores (a parte contrária de um processo, quem está
-- sendo cobrado) e a ligação muitos-para-muitos entre processos e devedores.
-- Depende da migration 001.
--
-- - devedores: espelha a estrutura de clientes. cpf_cnpj NÃO é único: o mesmo
--   devedor pode ser cadastrado e cobrado em vários processos e clientes.
-- - processo_devedores: um processo pode ter vários devedores e um devedor pode
--   estar em vários processos.
-- - processos.nome_partes não é alterado; continua como campo legado.
--
-- Idempotente: pode ser reaplicada sem erro e sem perder dados.
--   - Tabelas e índice com IF NOT EXISTS. Se já existem, nada nelas é alterado.
--   - RLS com ENABLE, que não falha se já estiver ligado.
--   - Cada política é removida com DROP POLICY IF EXISTS e recriada.
--
-- Roda numa transação: se qualquer comando falhar, nada é aplicado.
--
-- Compartilhamento de devedores entre advogadas: a leitura deriva dos processos.
--   Um devedor não pertence a um cliente; ele se liga a processos. Por isso a
--   usuária vê um devedor se for a dona ou se ele estiver vinculado a algum
--   processo que ela vê (cliente próprio ou compartilhado). Editar e excluir
--   continuam restritos à dona. Efeito: compartilhar um cliente revela os dados
--   dos devedores ligados aos processos dele, mas não outros processos desses
--   devedores.
-- =============================================================================

BEGIN;

-- =============================================================================
-- TABELAS
-- =============================================================================

-- Mesma estrutura de clientes, sem UNIQUE em cpf_cnpj.
-- user_id sem chave estrangeira, como em clientes.
CREATE TABLE IF NOT EXISTS public.devedores (
  id           serial PRIMARY KEY,
  nome         varchar(255) NOT NULL,
  cpf_cnpj     varchar(20)  NOT NULL,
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

-- Ligação muitos-para-muitos. A chave primária composta impede vincular o
-- mesmo devedor duas vezes ao mesmo processo.
-- Excluir um processo apaga os vínculos dele (o devedor continua existindo).
-- Excluir um devedor apaga os vínculos dele (o processo continua existindo).
CREATE TABLE IF NOT EXISTS public.processo_devedores (
  processo_id  integer NOT NULL
               CONSTRAINT processo_devedores_processo_id_fkey
               REFERENCES public.processos (id) ON DELETE CASCADE,
  devedor_id   integer NOT NULL
               CONSTRAINT processo_devedores_devedor_id_fkey
               REFERENCES public.devedores (id) ON DELETE CASCADE,
  PRIMARY KEY (processo_id, devedor_id)
);

-- A chave primária já atende buscas por processo (primeira coluna). Este índice
-- atende o caminho inverso, "em quais processos este devedor está", e acelera
-- o ON DELETE CASCADE ao excluir um devedor.
CREATE INDEX IF NOT EXISTS processo_devedores_devedor_id_idx
  ON public.processo_devedores (devedor_id);

-- =============================================================================
-- RLS E POLÍTICAS
-- =============================================================================
-- Cada política é removida antes de ser criada, para a migration poder ser
-- reaplicada. Tudo dentro da mesma transação: não há janela sem política.

-- -----------------------------------------------------------------------------
-- DEVEDORES
-- Leitura: a dona, ou quem vê algum processo ao qual o devedor está vinculado.
-- Criação, edição e exclusão: somente a dona.
-- -----------------------------------------------------------------------------

-- Função auxiliar: o devedor está vinculado a algum processo que a usuária
-- atual vê, por cliente próprio ou compartilhado?
--
-- Por que SECURITY DEFINER: a política de leitura de devedores precisa
-- consultar processo_devedores, e a política de processo_devedores consulta
-- devedores. Consultadas com o RLS de quem chama, as duas formariam um ciclo,
-- que o Postgres recusa. A função roda com os privilégios do dono, sem RLS, e
-- por isso repete aqui a mesma regra de acesso por cliente das outras tabelas,
-- sempre filtrada por auth.uid().
--
-- search_path fixo e nomes qualificados: impede que um objeto homônimo criado
-- em outro schema seja usado no lugar das tabelas reais enquanto a função roda
-- com privilégios elevados.
CREATE OR REPLACE FUNCTION public.devedor_visivel_via_processo(p_devedor_id integer)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.processo_devedores pd
    JOIN public.processos p ON p.id = pd.processo_id
    WHERE pd.devedor_id = p_devedor_id
      AND p.cliente_id IN (
        SELECT c.id FROM public.clientes c WHERE c.user_id = auth.uid()
        UNION
        SELECT cp.cliente_id FROM public.cliente_permissoes cp WHERE cp.user_id = auth.uid()
      )
  );
$$;

-- No Supabase toda função do schema public vira um endpoint da API, e o anon
-- recebe permissão de execução por padrão. Só usuárias autenticadas precisam
-- dela, para a política abaixo.
REVOKE ALL ON FUNCTION public.devedor_visivel_via_processo(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.devedor_visivel_via_processo(integer) TO authenticated;

ALTER TABLE devedores ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "insert_proprio" ON devedores;
CREATE POLICY "insert_proprio" ON devedores
  FOR INSERT WITH CHECK (user_id = auth.uid());

-- Restrita a authenticated: uma consulta anônima não avalia a política e recebe
-- zero linhas, em vez de esbarrar na falta de permissão para executar a função.
DROP POLICY IF EXISTS "select_proprio_ou_via_processo" ON devedores;
CREATE POLICY "select_proprio_ou_via_processo" ON devedores
  FOR SELECT TO authenticated USING (
    user_id = auth.uid()
    OR public.devedor_visivel_via_processo(id)
  );

DROP POLICY IF EXISTS "update_proprio" ON devedores;
CREATE POLICY "update_proprio" ON devedores
  FOR UPDATE USING (user_id = auth.uid());

DROP POLICY IF EXISTS "delete_proprio" ON devedores;
CREATE POLICY "delete_proprio" ON devedores
  FOR DELETE USING (user_id = auth.uid());

-- -----------------------------------------------------------------------------
-- PROCESSO_DEVEDORES
-- Acesso herdado do processo: se o usuário vê o processo (cliente próprio ou
-- compartilhado), vê e gerencia os vínculos de devedor dele.
-- Para criar ou alterar um vínculo, o usuário também precisa ver o devedor,
-- pela mesma regra da leitura de devedores: ser a dona, ou o devedor já estar
-- vinculado a um processo que ela vê. Isso permite reaproveitar entre as sócias
-- um devedor já cadastrado, e impede vincular o id de um devedor que ela não vê.
-- A checagem considera só os vínculos que já existiam antes da gravação: o
-- próprio vínculo sendo criado não conta para tornar o devedor visível.
-- -----------------------------------------------------------------------------

ALTER TABLE processo_devedores ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "acesso_via_processo" ON processo_devedores;
CREATE POLICY "acesso_via_processo" ON processo_devedores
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
    AND (
      EXISTS (
        SELECT 1 FROM devedores d
        WHERE d.id = processo_devedores.devedor_id
          AND d.user_id = auth.uid()
      )
      OR public.devedor_visivel_via_processo(processo_devedores.devedor_id)
    )
  );

COMMIT;

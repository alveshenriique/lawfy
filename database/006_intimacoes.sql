-- =============================================================================
-- Lawfy — Migration 006: intimações do DJEN
-- =============================================================================
-- Primeira fatia da feature de intimações. Um job do backend consulta o Diário
-- de Justiça Eletrônico Nacional (DJEN) pelas OABs cadastradas e grava as
-- comunicações encontradas. Depende da migration 001.
--
-- - oab_monitorada: as OABs que cada advogada quer acompanhar. Uma advogada
--   pode ter mais de uma, por exemplo inscrições em estados diferentes.
-- - intimacao: cada comunicação do DJEN recebida por uma OAB monitorada,
--   ligada ao processo do Lawfy quando o número bate.
--
-- Visibilidade por dona: cada intimação pertence à OAB de uma advogada e só a
-- dona da OAB a vê. Nesta fatia não há compartilhamento entre sócias: compartilhar
-- um cliente não revela as intimações das OABs de quem compartilhou.
--
-- Unicidade (oab_id, hash), e não hash sozinho: uma mesma comunicação do DJEN
-- costuma ser endereçada a várias OABs ao mesmo tempo. Com hash único na tabela
-- inteira, só a primeira OAB processada gravaria, e as outras donas nunca veriam
-- a intimação. Assim cada OAB guarda a sua cópia, e rodar o job de novo não
-- duplica nada.
--
-- Quem grava: o job, pelo cliente admin (service_role, que ignora o RLS), como
-- tarefa administrativa. A leitura no app é pelo cliente com o JWT da usuária,
-- e é aí que as políticas abaixo valem.
--
-- processo_id é integer porque processos.id é serial. Excluir o processo só
-- desfaz o vínculo; a intimação continua existindo.
--
-- Idempotente: pode ser reaplicada sem erro e sem perder dados.
--   - Tabelas e índice com IF NOT EXISTS. Se já existem, nada nelas é alterado.
--   - RLS com ENABLE, que não falha se já estiver ligado.
--   - Cada política é removida com DROP POLICY IF EXISTS e recriada.
--
-- Roda numa transação: se qualquer comando falhar, nada é aplicado.
-- =============================================================================

BEGIN;

-- =============================================================================
-- TABELAS
-- =============================================================================

-- user_id sem chave estrangeira, como em clientes.
CREATE TABLE IF NOT EXISTS public.oab_monitorada (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL DEFAULT auth.uid(),
  nome        text,
  numero_oab  text NOT NULL,
  uf_oab      text NOT NULL,
  ativo       boolean NOT NULL DEFAULT true,
  criado_em   timestamptz DEFAULT now(),
  CONSTRAINT oab_monitorada_user_oab_key UNIQUE (user_id, numero_oab, uf_oab)
);

-- numero_processo guarda só os dígitos, como o DJEN envia; a versão com máscara
-- fica em numero_processo_mascara. raw guarda o item cru do DJEN.
CREATE TABLE IF NOT EXISTS public.intimacao (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  oab_id                   uuid NOT NULL
                           CONSTRAINT intimacao_oab_id_fkey
                           REFERENCES public.oab_monitorada (id) ON DELETE CASCADE,
  hash                     text NOT NULL,
  numero_comunicacao       text,
  numero_processo          text,
  numero_processo_mascara  text,
  sigla_tribunal           text,
  nome_orgao               text,
  tipo_comunicacao         text,
  tipo_documento           text,
  data_disponibilizacao    date,
  texto                    text,
  link                     text,
  meio                     text,
  status                   text,
  nome_classe              text,
  processo_id              integer
                           CONSTRAINT intimacao_processo_id_fkey
                           REFERENCES public.processos (id) ON DELETE SET NULL,
  raw                      jsonb,
  criado_em                timestamptz DEFAULT now(),
  -- Alvo do ON CONFLICT do job. Também atende as buscas por oab_id.
  CONSTRAINT intimacao_oab_hash_key UNIQUE (oab_id, hash)
);

-- Acelera o ON DELETE SET NULL ao excluir um processo.
CREATE INDEX IF NOT EXISTS intimacao_processo_id_idx
  ON public.intimacao (processo_id);

-- =============================================================================
-- RLS E POLÍTICAS
-- =============================================================================
-- Cada política é removida antes de ser criada, para a migration poder ser
-- reaplicada. Tudo dentro da mesma transação: não há janela sem política.

-- -----------------------------------------------------------------------------
-- OAB_MONITORADA
-- Só a dona vê, cadastra, edita e exclui as próprias OABs.
-- No UPDATE sem WITH CHECK o Postgres aplica o USING também à linha nova, então
-- a dona não consegue passar a OAB para outra usuária.
-- -----------------------------------------------------------------------------

ALTER TABLE public.oab_monitorada ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_proprio" ON public.oab_monitorada;
CREATE POLICY "select_proprio" ON public.oab_monitorada
  FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS "insert_proprio" ON public.oab_monitorada;
CREATE POLICY "insert_proprio" ON public.oab_monitorada
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "update_proprio" ON public.oab_monitorada;
CREATE POLICY "update_proprio" ON public.oab_monitorada
  FOR UPDATE TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS "delete_proprio" ON public.oab_monitorada;
CREATE POLICY "delete_proprio" ON public.oab_monitorada
  FOR DELETE TO authenticated USING (user_id = auth.uid());

-- -----------------------------------------------------------------------------
-- INTIMACAO
-- Acesso herdado da OAB: a usuária vê e gerencia as intimações das próprias OABs.
-- -----------------------------------------------------------------------------

ALTER TABLE public.intimacao ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "acesso_via_oab" ON public.intimacao;
CREATE POLICY "acesso_via_oab" ON public.intimacao
  FOR ALL TO authenticated
  USING (
    oab_id IN (SELECT id FROM public.oab_monitorada WHERE user_id = auth.uid())
  )
  WITH CHECK (
    oab_id IN (SELECT id FROM public.oab_monitorada WHERE user_id = auth.uid())
  );

COMMIT;

-- =============================================================================
-- Lawfy — Row Level Security Policies
-- Aplicar no Supabase SQL Editor para recriar todas as políticas de isolamento
-- =============================================================================

-- -----------------------------------------------------------------------------
-- CLIENTE_PERMISSOES
-- Tabela de compartilhamento: relaciona um cliente com usuários que têm acesso
-- Nota: leitura_propria e select_own são duplicatas — manter apenas select_own
-- Sem insert_own e update_own desde a migration 005: deixavam uma usuária se
-- dar acesso a qualquer cliente. Permissões são gravadas só pela função
-- compartilhar_cliente ou pelo admin.
-- -----------------------------------------------------------------------------

ALTER TABLE cliente_permissoes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "select_own" ON cliente_permissoes
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "delete_own" ON cliente_permissoes
  FOR DELETE USING (auth.uid() = user_id);

-- -----------------------------------------------------------------------------
-- CLIENTES
-- Usuário vê/edita seus próprios clientes + clientes compartilhados com ele
-- -----------------------------------------------------------------------------

ALTER TABLE clientes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "insert_proprio" ON clientes
  FOR INSERT WITH CHECK (user_id = auth.uid());

CREATE POLICY "select_proprio_ou_compartilhado" ON clientes
  FOR SELECT USING (
    user_id = auth.uid()
    OR id IN (
      SELECT cliente_id FROM cliente_permissoes WHERE user_id = auth.uid()
    )
  );

CREATE POLICY "update_proprio_ou_compartilhado" ON clientes
  FOR UPDATE USING (
    user_id = auth.uid()
    OR id IN (
      SELECT cliente_id FROM cliente_permissoes WHERE user_id = auth.uid()
    )
  );

CREATE POLICY "delete_proprio" ON clientes
  FOR DELETE USING (user_id = auth.uid());

-- -----------------------------------------------------------------------------
-- PROCESSOS
-- Acesso via cliente: próprios ou compartilhados
-- -----------------------------------------------------------------------------

ALTER TABLE processos ENABLE ROW LEVEL SECURITY;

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

-- -----------------------------------------------------------------------------
-- DEVEDORES (migration 002)
-- Leitura: a dona, ou quem vê algum processo ao qual o devedor está vinculado.
-- Criação, edição e exclusão: somente a dona.
-- A função devedor_visivel_via_processo está em functions.sql.
-- -----------------------------------------------------------------------------

ALTER TABLE devedores ENABLE ROW LEVEL SECURITY;

CREATE POLICY "insert_proprio" ON devedores
  FOR INSERT WITH CHECK (user_id = auth.uid());

CREATE POLICY "select_proprio_ou_via_processo" ON devedores
  FOR SELECT TO authenticated USING (
    user_id = auth.uid()
    OR public.devedor_visivel_via_processo(id)
  );

CREATE POLICY "update_proprio" ON devedores
  FOR UPDATE USING (user_id = auth.uid());

CREATE POLICY "delete_proprio" ON devedores
  FOR DELETE USING (user_id = auth.uid());

-- -----------------------------------------------------------------------------
-- PROCESSO_DEVEDORES (migration 002)
-- Acesso herdado do processo. Para gravar um vínculo, a usuária também precisa
-- ver o devedor: ser a dona, ou ele já estar vinculado a um processo que ela vê.
-- -----------------------------------------------------------------------------

ALTER TABLE processo_devedores ENABLE ROW LEVEL SECURITY;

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

-- -----------------------------------------------------------------------------
-- OAB_MONITORADA (migration 006)
-- Só a dona vê, cadastra, edita e exclui as próprias OABs.
-- -----------------------------------------------------------------------------

ALTER TABLE oab_monitorada ENABLE ROW LEVEL SECURITY;

CREATE POLICY "select_proprio" ON oab_monitorada
  FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE POLICY "insert_proprio" ON oab_monitorada
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

CREATE POLICY "update_proprio" ON oab_monitorada
  FOR UPDATE TO authenticated USING (user_id = auth.uid());

CREATE POLICY "delete_proprio" ON oab_monitorada
  FOR DELETE TO authenticated USING (user_id = auth.uid());

-- -----------------------------------------------------------------------------
-- INTIMACAO (migration 006)
-- Acesso herdado da OAB: só a dona da OAB vê as intimações dela. O job grava
-- pelo admin, que ignora o RLS.
-- -----------------------------------------------------------------------------

ALTER TABLE intimacao ENABLE ROW LEVEL SECURITY;

CREATE POLICY "acesso_via_oab" ON intimacao
  FOR ALL TO authenticated
  USING (
    oab_id IN (SELECT id FROM oab_monitorada WHERE user_id = auth.uid())
  )
  WITH CHECK (
    oab_id IN (SELECT id FROM oab_monitorada WHERE user_id = auth.uid())
  );

-- -----------------------------------------------------------------------------
-- FERIADO (migration 007)
-- Dado de referência: leitura por qualquer usuária autenticada. Sem política de
-- escrita: só migração ou admin gravam.
-- -----------------------------------------------------------------------------

ALTER TABLE feriado ENABLE ROW LEVEL SECURITY;

CREATE POLICY "leitura_autenticada" ON feriado
  FOR SELECT TO authenticated USING (true);

-- -----------------------------------------------------------------------------
-- CALENDARIO_COBERTURA (migration 008)
-- Dado de referência, como feriado: leitura por qualquer usuária autenticada.
-- Sem política de escrita: só migração ou admin gravam.
-- -----------------------------------------------------------------------------

ALTER TABLE calendario_cobertura ENABLE ROW LEVEL SECURITY;

CREATE POLICY "leitura_autenticada" ON calendario_cobertura
  FOR SELECT TO authenticated USING (true);

-- -----------------------------------------------------------------------------
-- PRAZO (migration 007)
-- Acesso herdado da OAB: só a dona da OAB da intimação vê e gerencia o prazo.
-- -----------------------------------------------------------------------------

ALTER TABLE prazo ENABLE ROW LEVEL SECURITY;

CREATE POLICY "acesso_via_oab" ON prazo
  FOR ALL TO authenticated
  USING (
    intimacao_id IN (
      SELECT i.id FROM intimacao i
      JOIN oab_monitorada o ON o.id = i.oab_id
      WHERE o.user_id = auth.uid()
    )
  )
  WITH CHECK (
    intimacao_id IN (
      SELECT i.id FROM intimacao i
      JOIN oab_monitorada o ON o.id = i.oab_id
      WHERE o.user_id = auth.uid()
    )
  );

-- -----------------------------------------------------------------------------
-- COMPROMISSO (migration 009)
-- Só a dona vê, cria, edita e apaga os próprios compromissos. Para gravar um
-- vínculo, ela também precisa enxergar o processo ou o cliente pelo RLS deles.
-- Revogado o compartilhamento do vínculo, editar exige limpar o vínculo.
-- -----------------------------------------------------------------------------

ALTER TABLE compromisso ENABLE ROW LEVEL SECURITY;

CREATE POLICY "acesso_proprio" ON compromisso
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (
    user_id = auth.uid()
    AND (processo_id IS NULL OR processo_id IN (SELECT id FROM processos))
    AND (cliente_id IS NULL OR cliente_id IN (SELECT id FROM clientes))
  );

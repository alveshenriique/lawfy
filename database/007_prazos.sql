-- =============================================================================
-- Lawfy — Migration 007: feriados e prazos
-- =============================================================================
-- Segunda fatia da feature de intimações: a base do motor de prazo. Depende da
-- migration 006.
--
-- - feriado: calendário de dias sem expediente forense, por abrangência. É
--   dado de referência, igual para todas as usuárias: qualquer usuária
--   autenticada lê, e só migração ou admin grava.
-- - prazo: o prazo aberto por uma intimação. Pertence à dona da OAB que
--   recebeu a intimação, como a própria intimação.
--
-- Prazo errado é responsabilidade civil. O motor (backend/src/utils/prazo.ts)
-- só conta; o calendário é dado validado por uma advogada, não regra no
-- código. Por isso cada feriado tem a coluna confirmado, e só o confirmado
-- entra na contagem (montarNaoUteis filtra confirmado = true):
--   - true: só os feriados nacionais por lei federal.
--   - false: todo feriado religioso ou forense, que depende de lei municipal
--     ou de ato do tribunal. Fica guardado para revisão e não altera nenhum
--     prazo até a advogada confirmar.
--
-- Semente: 2026 a 2028, gerada pelas funções feriadosNacionais e
-- feriadosForenses do motor, para os dois não divergirem. Nacionais com uf
-- nula e confirmados; forenses de MG, todos a confirmar:
--   - Carnaval, Quinta-feira Santa, Sexta-feira Santa, Corpus Christi e 08/12,
--     Dia da Justiça;
--   - fórum fechado de 20/12 a 06/01.
-- A Quarta-feira de Cinzas não está na semente: é expediente reduzido, que o
-- v1 não modela, e tratá-la como dia fechado empurraria o vencimento para
-- frente. A semente NÃO é a lista completa: a Quarta-feira Santa, 11/08 e
-- 01/11 da Lei 5.010/1966, art. 62, os feriados de comarca e os atos avulsos do
-- tribunal ficam para a advogada conferir e incluir direto na tabela. MG não
-- tem feriado estadual próprio além de 21/04, que já é nacional; a confirmar.
--
-- O fechamento do fórum (20/12 a 06/01) e a suspensão do art. 220 do CPC
-- (20/12 a 20/01) são coisas diferentes. O fechamento é dia sem expediente e
-- está aqui. A suspensão não fecha o fórum, de 07/01 a 20/01 há expediente, e
-- não é semeada: o motor a calcula, só na contagem.
--
-- Unicidade (data, abrangencia, uf) com NULLS NOT DISTINCT: feriado nacional tem
-- uf nula, e sem isso o mesmo feriado nacional poderia ser gravado duas vezes.
-- Exige Postgres 15 ou mais novo. uf em duas letras maiúsculas, para 'mg' não
-- duplicar 'MG'.
--
-- Idempotente: pode ser reaplicada sem erro e sem perder dados.
--   - Tabelas e índice com IF NOT EXISTS. Se já existem, nada nelas é alterado.
--   - Semente com ON CONFLICT DO NOTHING: não duplica nem sobrescreve correções.
--   - RLS com ENABLE, que não falha se já estiver ligado.
--   - Cada política é removida com DROP POLICY IF EXISTS e recriada.
-- Reaplicar sobre uma versão anterior desta migration não converge: o IF NOT
-- EXISTS não altera as tabelas e o DO NOTHING não corrige linhas antigas. Num
-- banco que recebeu uma versão anterior, apague prazo e feriado antes.
--
-- Roda numa transação: se qualquer comando falhar, nada é aplicado.
-- =============================================================================

BEGIN;

-- =============================================================================
-- TABELAS
-- =============================================================================

-- uf nula só no feriado nacional; estadual e forense valem para um estado.
CREATE TABLE IF NOT EXISTS public.feriado (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  data         date NOT NULL,
  abrangencia  text NOT NULL
               CONSTRAINT feriado_abrangencia_check
               CHECK (abrangencia IN ('nacional', 'estadual', 'forense')),
  uf           text
               CONSTRAINT feriado_uf_formato_check CHECK (uf ~ '^[A-Z]{2}$'),
  descricao    text NOT NULL,
  confirmado   boolean NOT NULL DEFAULT false,
  CONSTRAINT feriado_uf_check CHECK ((abrangencia = 'nacional') = (uf IS NULL)),
  CONSTRAINT feriado_data_abrangencia_uf_key UNIQUE NULLS NOT DISTINCT (data, abrangencia, uf)
);

-- Excluir a intimação exclui os prazos dela.
CREATE TABLE IF NOT EXISTS public.prazo (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  intimacao_id   uuid NOT NULL
                 CONSTRAINT prazo_intimacao_id_fkey
                 REFERENCES public.intimacao (id) ON DELETE CASCADE,
  descricao      text,
  data_inicio    date NOT NULL,
  dias           integer NOT NULL
                 CONSTRAINT prazo_dias_check CHECK (dias > 0),
  tipo_contagem  text NOT NULL DEFAULT 'uteis'
                 CONSTRAINT prazo_tipo_contagem_check
                 CHECK (tipo_contagem IN ('uteis', 'corridos')),
  data_fim       date NOT NULL,
  status         text NOT NULL DEFAULT 'aberto'
                 CONSTRAINT prazo_status_check
                 CHECK (status IN ('aberto', 'cumprido', 'perdido')),
  responsavel    text,
  criado_em      timestamptz DEFAULT now(),
  CONSTRAINT prazo_datas_check CHECK (data_fim >= data_inicio)
);

-- Atende a política de acesso e o ON DELETE CASCADE ao excluir uma intimação.
CREATE INDEX IF NOT EXISTS prazo_intimacao_id_idx
  ON public.prazo (intimacao_id);

-- =============================================================================
-- SEMENTE DE FERIADOS
-- =============================================================================

INSERT INTO public.feriado (data, abrangencia, uf, descricao, confirmado) VALUES
  ('2026-01-01', 'nacional', NULL, 'Confraternização Universal', true),
  ('2026-01-01', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2026-01-02', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2026-01-03', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2026-01-04', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2026-01-05', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2026-01-06', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2026-02-16', 'forense', 'MG', 'Carnaval, segunda-feira', false),
  ('2026-02-17', 'forense', 'MG', 'Carnaval, terça-feira', false),
  ('2026-04-02', 'forense', 'MG', 'Quinta-feira Santa', false),
  ('2026-04-03', 'forense', 'MG', 'Sexta-feira Santa', false),
  ('2026-04-21', 'nacional', NULL, 'Tiradentes', true),
  ('2026-05-01', 'nacional', NULL, 'Dia do Trabalho', true),
  ('2026-06-04', 'forense', 'MG', 'Corpus Christi', false),
  ('2026-09-07', 'nacional', NULL, 'Independência do Brasil', true),
  ('2026-10-12', 'nacional', NULL, 'Nossa Senhora Aparecida', true),
  ('2026-11-02', 'nacional', NULL, 'Finados', true),
  ('2026-11-15', 'nacional', NULL, 'Proclamação da República', true),
  ('2026-11-20', 'nacional', NULL, 'Dia Nacional de Zumbi e da Consciência Negra', true),
  ('2026-12-08', 'forense', 'MG', 'Dia da Justiça', false),
  ('2026-12-20', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2026-12-21', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2026-12-22', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2026-12-23', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2026-12-24', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2026-12-25', 'nacional', NULL, 'Natal', true),
  ('2026-12-25', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2026-12-26', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2026-12-27', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2026-12-28', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2026-12-29', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2026-12-30', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2026-12-31', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2027-01-01', 'nacional', NULL, 'Confraternização Universal', true),
  ('2027-01-01', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2027-01-02', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2027-01-03', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2027-01-04', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2027-01-05', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2027-01-06', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2027-02-08', 'forense', 'MG', 'Carnaval, segunda-feira', false),
  ('2027-02-09', 'forense', 'MG', 'Carnaval, terça-feira', false),
  ('2027-03-25', 'forense', 'MG', 'Quinta-feira Santa', false),
  ('2027-03-26', 'forense', 'MG', 'Sexta-feira Santa', false),
  ('2027-04-21', 'nacional', NULL, 'Tiradentes', true),
  ('2027-05-01', 'nacional', NULL, 'Dia do Trabalho', true),
  ('2027-05-27', 'forense', 'MG', 'Corpus Christi', false),
  ('2027-09-07', 'nacional', NULL, 'Independência do Brasil', true),
  ('2027-10-12', 'nacional', NULL, 'Nossa Senhora Aparecida', true),
  ('2027-11-02', 'nacional', NULL, 'Finados', true),
  ('2027-11-15', 'nacional', NULL, 'Proclamação da República', true),
  ('2027-11-20', 'nacional', NULL, 'Dia Nacional de Zumbi e da Consciência Negra', true),
  ('2027-12-08', 'forense', 'MG', 'Dia da Justiça', false),
  ('2027-12-20', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2027-12-21', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2027-12-22', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2027-12-23', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2027-12-24', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2027-12-25', 'nacional', NULL, 'Natal', true),
  ('2027-12-25', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2027-12-26', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2027-12-27', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2027-12-28', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2027-12-29', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2027-12-30', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2027-12-31', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2028-01-01', 'nacional', NULL, 'Confraternização Universal', true),
  ('2028-01-01', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2028-01-02', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2028-01-03', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2028-01-04', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2028-01-05', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2028-01-06', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2028-02-28', 'forense', 'MG', 'Carnaval, segunda-feira', false),
  ('2028-02-29', 'forense', 'MG', 'Carnaval, terça-feira', false),
  ('2028-04-13', 'forense', 'MG', 'Quinta-feira Santa', false),
  ('2028-04-14', 'forense', 'MG', 'Sexta-feira Santa', false),
  ('2028-04-21', 'nacional', NULL, 'Tiradentes', true),
  ('2028-05-01', 'nacional', NULL, 'Dia do Trabalho', true),
  ('2028-06-15', 'forense', 'MG', 'Corpus Christi', false),
  ('2028-09-07', 'nacional', NULL, 'Independência do Brasil', true),
  ('2028-10-12', 'nacional', NULL, 'Nossa Senhora Aparecida', true),
  ('2028-11-02', 'nacional', NULL, 'Finados', true),
  ('2028-11-15', 'nacional', NULL, 'Proclamação da República', true),
  ('2028-11-20', 'nacional', NULL, 'Dia Nacional de Zumbi e da Consciência Negra', true),
  ('2028-12-08', 'forense', 'MG', 'Dia da Justiça', false),
  ('2028-12-20', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2028-12-21', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2028-12-22', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2028-12-23', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2028-12-24', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2028-12-25', 'nacional', NULL, 'Natal', true),
  ('2028-12-25', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2028-12-26', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2028-12-27', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2028-12-28', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2028-12-29', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2028-12-30', 'forense', 'MG', 'Fórum fechado de fim de ano', false),
  ('2028-12-31', 'forense', 'MG', 'Fórum fechado de fim de ano', false)
ON CONFLICT ON CONSTRAINT feriado_data_abrangencia_uf_key DO NOTHING;

-- =============================================================================
-- RLS E POLÍTICAS
-- =============================================================================
-- Cada política é removida antes de ser criada, para a migration poder ser
-- reaplicada. Tudo dentro da mesma transação: não há janela sem política.

-- -----------------------------------------------------------------------------
-- FERIADO
-- Leitura por qualquer usuária autenticada. Sem política de escrita: só
-- migração ou admin (service_role, que ignora o RLS) gravam.
-- -----------------------------------------------------------------------------

ALTER TABLE public.feriado ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "leitura_autenticada" ON public.feriado;
CREATE POLICY "leitura_autenticada" ON public.feriado
  FOR SELECT TO authenticated USING (true);

-- -----------------------------------------------------------------------------
-- PRAZO
-- Acesso herdado da OAB: a usuária vê e gerencia os prazos das intimações das
-- próprias OABs.
-- -----------------------------------------------------------------------------

ALTER TABLE public.prazo ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "acesso_via_oab" ON public.prazo;
CREATE POLICY "acesso_via_oab" ON public.prazo
  FOR ALL TO authenticated
  USING (
    intimacao_id IN (
      SELECT i.id FROM public.intimacao i
      JOIN public.oab_monitorada o ON o.id = i.oab_id
      WHERE o.user_id = auth.uid()
    )
  )
  WITH CHECK (
    intimacao_id IN (
      SELECT i.id FROM public.intimacao i
      JOIN public.oab_monitorada o ON o.id = i.oab_id
      WHERE o.user_id = auth.uid()
    )
  );

COMMIT;

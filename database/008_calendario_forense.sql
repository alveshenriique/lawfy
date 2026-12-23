-- =============================================================================
-- Lawfy — Migration 008: calendário forense por tribunal
-- =============================================================================
-- Depende da 007. O forense passa a ser do tribunal da intimação, não da UF:
-- Corpus Christi (04/06) e 11/08 fecham o TRF6 e não o TJMG; a Quarta-feira de
-- Cinzas (18/02) fecha os dois. Cada prazo guarda se o calendário que valeu na
-- criação era oficial (confirmado) ou só o nacional (preliminar).
--
-- - feriado.tribunal: nulo no nacional; obrigatório no forense. As linhas de
--   forense a confirmar da 007 (palpite por UF, confirmado = false) saem: o
--   calendário oficial abaixo as substitui. uf continua obrigatória fora do
--   nacional (CHECK da 007), então o forense do TJMG e o do TRF6 levam 'MG'.
-- - feriado.fonte: o ato que fecha o dia. Nula nas linhas da 007.
-- - Unicidade passa a ser (data, abrangencia, uf, tribunal): o mesmo dia pode
--   fechar o TJMG e o TRF6, os dois em MG.
-- - calendario_cobertura: o par (tribunal, ano) com calendário oficial
--   conferido. Ano sem par não é ano sem forense, é ano não cadastrado: o
--   prazo que o toca é calculado só com o nacional e fica preliminar.
-- - prazo.tribunal e prazo.calendario_confirmado: retrato do que valia na
--   criação. Os prazos já existentes ficam preliminares, e estão: foram
--   calculados só com o nacional.
--
-- Semente: só 2026, do TJMG (Portaria Conjunta 1.798/PR/2026) e do TRF6
-- (Portaria PRESI 1/2026), dias que fecham o tribunal inteiro. Ficam de fora
-- os dias de comarca ou de subseção, como Corpus Christi no TJMG, 15/08 e o
-- 13/02 do TRF6, e o 07/01 do TJMG, que a fonte não confirma como suspensão de
-- prazo e que já cai na suspensão do art. 220 do CPC. Omitir um dia sem
-- expediente só adianta o vencimento, que é o lado seguro; marcar fechado um
-- dia útil o atrasa e faz perder prazo.
--
-- Idempotente: pode ser reaplicada sem erro e sem perder dados.
--   - Colunas e tabela com IF NOT EXISTS; constraints com DROP IF EXISTS e ADD.
--   - DELETE só alcança forense sem tribunal, que a CHECK nova impede de voltar.
--   - Sementes com ON CONFLICT DO NOTHING: não duplicam nem sobrescrevem.
--   - Política removida com DROP POLICY IF EXISTS e recriada.
-- Depois desta, a 007 não pode ser reaplicada: as linhas de forense sem
-- tribunal dela violam a CHECK nova, e a constraint do ON CONFLICT dela mudou.
--
-- Roda numa transação: se qualquer comando falhar, nada é aplicado.
-- =============================================================================

BEGIN;

-- =============================================================================
-- FERIADO
-- =============================================================================

ALTER TABLE public.feriado ADD COLUMN IF NOT EXISTS tribunal text;
ALTER TABLE public.feriado ADD COLUMN IF NOT EXISTS fonte text;

-- O palpite por UF da 007 sai antes da CHECK, que o recusaria. Forense
-- confirmado sem tribunal não é apagado: a CHECK falha e a migration volta
-- inteira, para alguém olhar a linha.
DELETE FROM public.feriado
 WHERE abrangencia = 'forense' AND confirmado = false AND tribunal IS NULL;

ALTER TABLE public.feriado DROP CONSTRAINT IF EXISTS feriado_tribunal_check;
ALTER TABLE public.feriado ADD CONSTRAINT feriado_tribunal_check CHECK (
  (abrangencia <> 'nacional' OR tribunal IS NULL)
  AND (abrangencia <> 'forense' OR tribunal IS NOT NULL)
);

ALTER TABLE public.feriado DROP CONSTRAINT IF EXISTS feriado_data_abrangencia_uf_key;
ALTER TABLE public.feriado DROP CONSTRAINT IF EXISTS feriado_data_abrangencia_uf_tribunal_key;
ALTER TABLE public.feriado ADD CONSTRAINT feriado_data_abrangencia_uf_tribunal_key
  UNIQUE NULLS NOT DISTINCT (data, abrangencia, uf, tribunal);

INSERT INTO public.feriado (data, abrangencia, uf, tribunal, descricao, confirmado, fonte) VALUES
  ('2026-01-02', 'forense', 'MG', 'TJMG', 'Sem expediente no TJMG', true, 'Portaria Conjunta 1.798/PR/2026'),
  ('2026-01-05', 'forense', 'MG', 'TJMG', 'Sem expediente no TJMG', true, 'Portaria Conjunta 1.798/PR/2026'),
  ('2026-01-06', 'forense', 'MG', 'TJMG', 'Sem expediente no TJMG', true, 'Portaria Conjunta 1.798/PR/2026'),
  ('2026-02-16', 'forense', 'MG', 'TJMG', 'Sem expediente no TJMG', true, 'Portaria Conjunta 1.798/PR/2026'),
  ('2026-02-17', 'forense', 'MG', 'TJMG', 'Sem expediente no TJMG', true, 'Portaria Conjunta 1.798/PR/2026'),
  ('2026-02-18', 'forense', 'MG', 'TJMG', 'Sem expediente no TJMG', true, 'Portaria Conjunta 1.798/PR/2026'),
  ('2026-04-01', 'forense', 'MG', 'TJMG', 'Sem expediente no TJMG', true, 'Portaria Conjunta 1.798/PR/2026'),
  ('2026-04-02', 'forense', 'MG', 'TJMG', 'Sem expediente no TJMG', true, 'Portaria Conjunta 1.798/PR/2026'),
  ('2026-04-03', 'forense', 'MG', 'TJMG', 'Sem expediente no TJMG', true, 'Portaria Conjunta 1.798/PR/2026'),
  ('2026-04-20', 'forense', 'MG', 'TJMG', 'Sem expediente no TJMG', true, 'Portaria Conjunta 1.798/PR/2026'),
  ('2026-10-30', 'forense', 'MG', 'TJMG', 'Sem expediente no TJMG', true, 'Portaria Conjunta 1.798/PR/2026'),
  ('2026-12-07', 'forense', 'MG', 'TJMG', 'Sem expediente no TJMG', true, 'Portaria Conjunta 1.798/PR/2026'),
  ('2026-12-08', 'forense', 'MG', 'TJMG', 'Sem expediente no TJMG', true, 'Portaria Conjunta 1.798/PR/2026'),
  ('2026-12-20', 'forense', 'MG', 'TJMG', 'Sem expediente no TJMG', true, 'Portaria Conjunta 1.798/PR/2026'),
  ('2026-12-21', 'forense', 'MG', 'TJMG', 'Sem expediente no TJMG', true, 'Portaria Conjunta 1.798/PR/2026'),
  ('2026-12-22', 'forense', 'MG', 'TJMG', 'Sem expediente no TJMG', true, 'Portaria Conjunta 1.798/PR/2026'),
  ('2026-12-23', 'forense', 'MG', 'TJMG', 'Sem expediente no TJMG', true, 'Portaria Conjunta 1.798/PR/2026'),
  ('2026-12-24', 'forense', 'MG', 'TJMG', 'Sem expediente no TJMG', true, 'Portaria Conjunta 1.798/PR/2026'),
  ('2026-12-28', 'forense', 'MG', 'TJMG', 'Sem expediente no TJMG', true, 'Portaria Conjunta 1.798/PR/2026'),
  ('2026-12-29', 'forense', 'MG', 'TJMG', 'Sem expediente no TJMG', true, 'Portaria Conjunta 1.798/PR/2026'),
  ('2026-12-30', 'forense', 'MG', 'TJMG', 'Sem expediente no TJMG', true, 'Portaria Conjunta 1.798/PR/2026'),
  ('2026-12-31', 'forense', 'MG', 'TJMG', 'Sem expediente no TJMG', true, 'Portaria Conjunta 1.798/PR/2026'),
  ('2026-01-02', 'forense', 'MG', 'TRF6', 'Sem expediente no TRF6', true, 'Portaria PRESI 1/2026'),
  ('2026-01-05', 'forense', 'MG', 'TRF6', 'Sem expediente no TRF6', true, 'Portaria PRESI 1/2026'),
  ('2026-01-06', 'forense', 'MG', 'TRF6', 'Sem expediente no TRF6', true, 'Portaria PRESI 1/2026'),
  ('2026-02-16', 'forense', 'MG', 'TRF6', 'Sem expediente no TRF6', true, 'Portaria PRESI 1/2026'),
  ('2026-02-17', 'forense', 'MG', 'TRF6', 'Sem expediente no TRF6', true, 'Portaria PRESI 1/2026'),
  ('2026-02-18', 'forense', 'MG', 'TRF6', 'Sem expediente no TRF6', true, 'Portaria PRESI 1/2026'),
  ('2026-04-01', 'forense', 'MG', 'TRF6', 'Sem expediente no TRF6', true, 'Portaria PRESI 1/2026'),
  ('2026-04-02', 'forense', 'MG', 'TRF6', 'Sem expediente no TRF6', true, 'Portaria PRESI 1/2026'),
  ('2026-04-03', 'forense', 'MG', 'TRF6', 'Sem expediente no TRF6', true, 'Portaria PRESI 1/2026'),
  ('2026-04-20', 'forense', 'MG', 'TRF6', 'Sem expediente no TRF6', true, 'Portaria PRESI 1/2026'),
  ('2026-06-04', 'forense', 'MG', 'TRF6', 'Sem expediente no TRF6', true, 'Portaria PRESI 1/2026'),
  ('2026-06-05', 'forense', 'MG', 'TRF6', 'Sem expediente no TRF6', true, 'Portaria PRESI 1/2026'),
  ('2026-08-10', 'forense', 'MG', 'TRF6', 'Sem expediente no TRF6', true, 'Portaria PRESI 1/2026'),
  ('2026-08-11', 'forense', 'MG', 'TRF6', 'Sem expediente no TRF6', true, 'Portaria PRESI 1/2026'),
  ('2026-10-30', 'forense', 'MG', 'TRF6', 'Sem expediente no TRF6', true, 'Portaria PRESI 1/2026'),
  ('2026-12-07', 'forense', 'MG', 'TRF6', 'Sem expediente no TRF6', true, 'Portaria PRESI 1/2026'),
  ('2026-12-08', 'forense', 'MG', 'TRF6', 'Sem expediente no TRF6', true, 'Portaria PRESI 1/2026'),
  ('2026-12-20', 'forense', 'MG', 'TRF6', 'Sem expediente no TRF6', true, 'Portaria PRESI 1/2026'),
  ('2026-12-21', 'forense', 'MG', 'TRF6', 'Sem expediente no TRF6', true, 'Portaria PRESI 1/2026'),
  ('2026-12-22', 'forense', 'MG', 'TRF6', 'Sem expediente no TRF6', true, 'Portaria PRESI 1/2026'),
  ('2026-12-23', 'forense', 'MG', 'TRF6', 'Sem expediente no TRF6', true, 'Portaria PRESI 1/2026'),
  ('2026-12-24', 'forense', 'MG', 'TRF6', 'Sem expediente no TRF6', true, 'Portaria PRESI 1/2026'),
  ('2026-12-28', 'forense', 'MG', 'TRF6', 'Sem expediente no TRF6', true, 'Portaria PRESI 1/2026'),
  ('2026-12-29', 'forense', 'MG', 'TRF6', 'Sem expediente no TRF6', true, 'Portaria PRESI 1/2026'),
  ('2026-12-30', 'forense', 'MG', 'TRF6', 'Sem expediente no TRF6', true, 'Portaria PRESI 1/2026'),
  ('2026-12-31', 'forense', 'MG', 'TRF6', 'Sem expediente no TRF6', true, 'Portaria PRESI 1/2026')
ON CONFLICT ON CONSTRAINT feriado_data_abrangencia_uf_tribunal_key DO NOTHING;

-- =============================================================================
-- COBERTURA DO CALENDÁRIO FORENSE
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.calendario_cobertura (
  tribunal  text NOT NULL,
  ano       integer NOT NULL,
  fonte     text NOT NULL,
  CONSTRAINT calendario_cobertura_pkey PRIMARY KEY (tribunal, ano)
);

INSERT INTO public.calendario_cobertura (tribunal, ano, fonte) VALUES
  ('TJMG', 2026, 'Portaria Conjunta 1.798/PR/2026'),
  ('TRF6', 2026, 'Portaria PRESI 1/2026')
ON CONFLICT ON CONSTRAINT calendario_cobertura_pkey DO NOTHING;

-- Dado de referência, como feriado: qualquer usuária autenticada lê; sem
-- política de escrita, só migração ou admin gravam.
ALTER TABLE public.calendario_cobertura ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "leitura_autenticada" ON public.calendario_cobertura;
CREATE POLICY "leitura_autenticada" ON public.calendario_cobertura
  FOR SELECT TO authenticated USING (true);

-- =============================================================================
-- PRAZO
-- =============================================================================

ALTER TABLE public.prazo ADD COLUMN IF NOT EXISTS tribunal text;
ALTER TABLE public.prazo ADD COLUMN IF NOT EXISTS calendario_confirmado boolean NOT NULL DEFAULT false;

COMMIT;

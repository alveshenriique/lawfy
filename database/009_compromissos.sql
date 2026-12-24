-- =============================================================================
-- Lawfy — Migration 009: compromissos da agenda
-- =============================================================================
-- Depende da 001 (clientes e processos). Audiências, reuniões, perícias,
-- sustentações e outros eventos que a usuária marca na agenda. A agenda junta,
-- no frontend, os compromissos, os prazos e as parcelas, cada um pela própria
-- rota; esta tabela é só a dos compromissos.
--
-- - Pertence à usuária que criou (user_id, sem chave estrangeira, como em
--   clientes e oab_monitorada). Não há compartilhamento.
-- - data é date, como em prazo, parcelas e intimacao: o banco recusa dia que
--   não existe, e o PostgREST a devolve como 'YYYY-MM-DD', a mesma string que o
--   código de datas usa.
-- - Horas são texto 'HH:MM', de 00:00 a 23:59, sem fuso. time devolveria
--   'HH:MM:SS'. Nesse formato o texto ordena e compara como hora.
-- - hora_inicio e hora_fim são opcionais. Com as duas, hora_fim não pode ser
--   anterior a hora_inicio.
-- - Vínculo opcional com um processo ou com um cliente, nunca os dois: o
--   compromisso pode ser avulso. Excluir o processo ou o cliente desfaz o
--   vínculo (ON DELETE SET NULL, como em intimacao.processo_id) e mantém o
--   compromisso.
-- - lembrete_dias: quantos dias antes avisar, zero ou mais. Guardado para a
--   feature de alertas; nada o usa ainda.
-- - titulo não pode ser vazio nem só espaços.
--
-- RLS: a dona vê, cria, edita e apaga só os próprios. Para gravar um vínculo,
-- a usuária também precisa enxergar o processo ou o cliente pelo RLS deles,
-- como em processo_devedores. Sem isso, a chave estrangeira, que ignora o RLS,
-- aceitaria o id de um processo de outra usuária.
--
-- Consequência no acesso compartilhado: se a dona revogar o compartilhamento do
-- cliente (ou do cliente do processo) vinculado, a outra usuária só volta a
-- editar o compromisso limpando o vínculo, com clienteId ou processoId null no
-- mesmo pedido. O WITH CHECK reavalia a linha inteira em todo UPDATE. O
-- frontend trata.
--
-- Idempotente: pode ser reaplicada sem erro e sem perder dados.
--   - Tabela e índices com IF NOT EXISTS. Se já existem, nada neles é alterado.
--   - RLS com ENABLE, que não falha se já estiver ligado.
--   - A política é removida com DROP POLICY IF EXISTS e recriada.
-- Reaplicar sobre uma versão anterior desta migration não converge: o IF NOT
-- EXISTS não altera a tabela. Num banco que recebeu uma versão anterior, apague
-- compromisso antes.
--
-- Sem BEGIN/COMMIT próprio: a transação é da ferramenta de migrações
-- (tools/migracoes), que aplica este arquivo e o registra juntos. Se qualquer
-- comando falhar, nada é aplicado nem registrado.
-- =============================================================================

-- =============================================================================
-- TABELA
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.compromisso (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL DEFAULT auth.uid(),
  tipo           text NOT NULL
                 CONSTRAINT compromisso_tipo_check
                 CHECK (tipo IN ('audiencia', 'reuniao', 'pericia', 'sustentacao', 'outro')),
  titulo         text NOT NULL
                 CONSTRAINT compromisso_titulo_check CHECK (btrim(titulo) <> ''),
  data           date NOT NULL,
  hora_inicio    text
                 CONSTRAINT compromisso_hora_inicio_check
                 CHECK (hora_inicio ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  hora_fim       text
                 CONSTRAINT compromisso_hora_fim_check
                 CHECK (hora_fim ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  local          text,
  descricao      text,
  processo_id    integer
                 CONSTRAINT compromisso_processo_id_fkey
                 REFERENCES public.processos (id) ON DELETE SET NULL,
  cliente_id     integer
                 CONSTRAINT compromisso_cliente_id_fkey
                 REFERENCES public.clientes (id) ON DELETE SET NULL,
  lembrete_dias  integer
                 CONSTRAINT compromisso_lembrete_dias_check CHECK (lembrete_dias >= 0),
  criado_em      timestamptz DEFAULT now(),
  CONSTRAINT compromisso_horas_check
    CHECK (hora_inicio IS NULL OR hora_fim IS NULL OR hora_fim >= hora_inicio),
  CONSTRAINT compromisso_vinculo_check
    CHECK (processo_id IS NULL OR cliente_id IS NULL)
);

-- A agenda carrega um período da usuária, em ordem de data.
CREATE INDEX IF NOT EXISTS compromisso_user_id_data_idx
  ON public.compromisso (user_id, data);

-- Acelera o ON DELETE SET NULL ao excluir um processo ou um cliente.
CREATE INDEX IF NOT EXISTS compromisso_processo_id_idx
  ON public.compromisso (processo_id);
CREATE INDEX IF NOT EXISTS compromisso_cliente_id_idx
  ON public.compromisso (cliente_id);

-- =============================================================================
-- RLS E POLÍTICA
-- =============================================================================
-- Removida antes de ser criada, para a migration poder ser reaplicada. Tudo
-- dentro da mesma transação: não há janela sem política.
--
-- O USING limita leitura, edição e exclusão à dona. O WITH CHECK vale para a
-- linha nova no INSERT e no UPDATE: a dona não passa o compromisso para outra
-- usuária, e o processo e o cliente vinculados precisam estar visíveis para
-- ela. As subconsultas em processos e clientes passam pelo RLS dessas tabelas.

ALTER TABLE public.compromisso ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "acesso_proprio" ON public.compromisso;
CREATE POLICY "acesso_proprio" ON public.compromisso
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (
    user_id = auth.uid()
    AND (processo_id IS NULL OR processo_id IN (SELECT id FROM public.processos))
    AND (cliente_id IS NULL OR cliente_id IN (SELECT id FROM public.clientes))
  );

-- =============================================================================
-- Lawfy — Migration 003: função para definir os devedores de um processo
-- =============================================================================
-- Grava os vínculos de devedor de um processo de forma atômica, substituindo a
-- lista inteira: apaga os vínculos atuais do processo e insere os novos. É o
-- mesmo espírito de compartilhar_cliente, com uma diferença de segurança:
--
--   SECURITY INVOKER (o padrão), NÃO SECURITY DEFINER. A função roda com o RLS
--   de quem chama, e a segurança vem das políticas de processo_devedores da
--   migration 002: a usuária só altera vínculos de processos que vê e só
--   vincula devedores que vê. A função não contém regra de permissão própria.
--
-- Atomicidade: a chamada inteira é um único comando. Se qualquer inserção for
-- recusada, o DELETE feito antes também é desfeito e os vínculos anteriores
-- continuam como estavam.
--
-- Comportamento:
--   - p_devedor_ids vazio: o processo fica sem devedores.
--   - p_devedor_ids nulo: recusado. Nulo não é o mesmo que vazio, e aceitá-lo
--     faria um erro do chamador apagar todos os vínculos em silêncio.
--   - Ids repetidos no array: gravados uma vez só.
--   - Processo que não existe ou que a usuária não vê: recusado. A conferência
--     é um SELECT sujeito ao mesmo RLS. Sem ela, um array vazio num processo
--     invisível apagaria zero linhas e retornaria sucesso sem fazer nada.
--
-- Depende das migrations 001 e 002. Idempotente: CREATE OR REPLACE, REVOKE e
-- GRANT podem ser reaplicados. Roda numa transação.
-- =============================================================================

BEGIN;

-- search_path fixo e nomes qualificados mesmo sendo INVOKER: por consistência
-- com as demais funções e para que um objeto homônimo em outro schema nunca
-- seja usado no lugar das tabelas reais.
CREATE OR REPLACE FUNCTION public.definir_devedores_do_processo(
  p_processo_id integer,
  p_devedor_ids integer[]
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_devedor_ids IS NULL THEN
    RAISE EXCEPTION 'A lista de devedores não pode ser nula; envie uma lista vazia para remover todos'
      USING ERRCODE = '22004';  -- null_value_not_allowed
  END IF;

  -- Visibilidade do processo pelo RLS de quem chama.
  PERFORM 1 FROM public.processos WHERE id = p_processo_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Processo % não encontrado ou sem permissão', p_processo_id
      USING ERRCODE = 'P0002';  -- no_data_found
  END IF;

  DELETE FROM public.processo_devedores
  WHERE processo_id = p_processo_id;

  INSERT INTO public.processo_devedores (processo_id, devedor_id)
  SELECT DISTINCT p_processo_id, d.devedor_id
  FROM unnest(p_devedor_ids) AS d(devedor_id);
END;
$$;

-- No Supabase toda função do schema public vira um endpoint da API, e o anon
-- recebe permissão de execução por padrão. Só usuárias autenticadas precisam
-- dela; o backend a chama com o token da usuária.
REVOKE ALL ON FUNCTION public.definir_devedores_do_processo(integer, integer[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.definir_devedores_do_processo(integer, integer[]) TO authenticated;

COMMIT;

-- =============================================================================
-- Lawfy — Migration 004: função para criar processo com devedores
-- =============================================================================
-- Cria um processo e os vínculos de devedor dele numa única transação. Se
-- qualquer vínculo for recusado, a criação do processo também é desfeita: não
-- existe processo criado sem os devedores que a usuária pediu.
--
--   SECURITY INVOKER (o padrão), NÃO SECURITY DEFINER. A função roda com o RLS
--   de quem chama, e a segurança vem das políticas existentes:
--     - acesso_via_cliente (001), em processos: o cliente_id precisa ser de um
--       cliente próprio ou compartilhado com a usuária.
--     - acesso_via_processo (002), em processo_devedores: cada devedor precisa
--       ser visível para a usuária.
--   A função não contém regra de permissão própria.
--
-- Atomicidade: a chamada inteira é um único comando. Um erro em qualquer
-- inserção desfaz todas as anteriores. O único efeito que sobra é o número da
-- sequência de processos consumido, o que deixa um intervalo nos ids e não tem
-- outra consequência.
--
-- Comportamento:
--   - p_devedor_ids vazio ou nulo: processo criado sem devedores. Diferente da
--     003, nulo é aceito: o processo está nascendo, não há vínculos anteriores
--     que um nulo pudesse apagar, e ausência de devedores é um estado legítimo.
--   - Ids repetidos no array: gravados uma vez só.
--   - p_tipo e p_status ausentes: 'extrajudicial' e 'ativo', os mesmos padrões
--     da validação da API. Os defaults da tabela ('Extrajudicial' e 'Ativo',
--     com maiúscula) não são usados por esta função.
--   - user_id do processo: auth.uid() da usuária que chama.
--   - Retorna a linha completa do processo criado.
--
-- Depende das migrations 001 e 002. Idempotente: CREATE OR REPLACE, REVOKE e
-- GRANT podem ser reaplicados. Roda numa transação.
-- =============================================================================

BEGIN;

-- search_path fixo e nomes qualificados mesmo sendo INVOKER, como na 003.
CREATE OR REPLACE FUNCTION public.criar_processo_com_devedores(
  p_cliente_id      integer,
  p_numero_processo text      DEFAULT NULL,
  p_nome_partes     text      DEFAULT NULL,
  p_tipo            text      DEFAULT NULL,
  p_status          text      DEFAULT NULL,
  p_devedor_ids     integer[] DEFAULT NULL
)
RETURNS public.processos
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_processo public.processos;
BEGIN
  -- RLS de processos: recusa cliente_id que a usuária não vê.
  INSERT INTO public.processos (numero_processo, nome_partes, cliente_id, tipo, status, user_id)
  VALUES (
    p_numero_processo,
    p_nome_partes,
    p_cliente_id,
    COALESCE(p_tipo, 'extrajudicial'),
    COALESCE(p_status, 'ativo'),
    auth.uid()
  )
  RETURNING * INTO v_processo;

  -- RLS de processo_devedores: recusa devedor que a usuária não vê. Uma
  -- recusa aqui desfaz também o INSERT do processo acima.
  INSERT INTO public.processo_devedores (processo_id, devedor_id)
  SELECT DISTINCT v_processo.id, d.devedor_id
  FROM unnest(COALESCE(p_devedor_ids, '{}'::integer[])) AS d(devedor_id);

  RETURN v_processo;
END;
$$;

-- No Supabase toda função do schema public vira um endpoint da API, e o anon
-- recebe permissão de execução por padrão. Só usuárias autenticadas precisam
-- dela; o backend a chama com o token da usuária.
REVOKE ALL ON FUNCTION public.criar_processo_com_devedores(integer, text, text, text, text, integer[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.criar_processo_com_devedores(integer, text, text, text, text, integer[]) TO authenticated;

COMMIT;

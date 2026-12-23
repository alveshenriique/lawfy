-- =============================================================================
-- Lawfy — Database Functions
-- Aplicar no Supabase SQL Editor
-- =============================================================================

-- -----------------------------------------------------------------------------
-- compartilhar_cliente
-- Substitui todas as permissões de um cliente atomicamente (DELETE + INSERT
-- numa única transação — se o INSERT falhar, o DELETE é revertido)
--
-- Endurecida na migration 005: checagem de dona, search_path fixo e execução
-- só para service_role. Mantenha este arquivo igual à 005.
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.compartilhar_cliente(p_cliente_id integer, p_user_ids uuid[])
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  -- Com usuária na chamada, só a dona do cliente pode compartilhá-lo.
  -- Sem usuária (auth.uid() nulo) é o admin do backend, que já conferiu a dona.
  IF auth.uid() IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.clientes c
    WHERE c.id = p_cliente_id AND c.user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Apenas a dona do cliente pode compartilhá-lo'
      USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.cliente_permissoes WHERE cliente_id = p_cliente_id;

  IF array_length(p_user_ids, 1) > 0 THEN
    INSERT INTO public.cliente_permissoes (cliente_id, user_id)
    SELECT p_cliente_id, unnest(p_user_ids);
  END IF;
END;
$$;

-- Só o backend chama esta função, pelo admin. Sem o REVOKE, o anon (que também
-- tem auth.uid() nulo) passaria pela checagem de dona acima.
REVOKE EXECUTE ON FUNCTION public.compartilhar_cliente(integer, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.compartilhar_cliente(integer, uuid[]) TO service_role;

-- -----------------------------------------------------------------------------
-- devedor_visivel_via_processo
-- Usada pelas políticas de devedores e processo_devedores (rls_policies.sql).
-- SECURITY DEFINER para quebrar o ciclo entre as duas políticas; repete a regra
-- de acesso por cliente, sempre filtrada por auth.uid(). Mantenha igual à 002.
-- -----------------------------------------------------------------------------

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

-- -----------------------------------------------------------------------------
-- definir_devedores_do_processo
-- Substitui os devedores de um processo, com o RLS de quem chama (INVOKER).
-- Mantenha igual à 003.
-- -----------------------------------------------------------------------------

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

-- -----------------------------------------------------------------------------
-- criar_processo_com_devedores
-- Cria o processo e os vínculos de devedor numa transação, com o RLS de quem
-- chama (INVOKER). Mantenha igual à 004.
-- -----------------------------------------------------------------------------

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

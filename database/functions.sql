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

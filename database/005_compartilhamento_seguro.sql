-- =============================================================================
-- Lawfy — Migration 005: fecha os furos do compartilhamento de clientes
-- =============================================================================
-- Dois furos, provados pelos testes de integração (compartilhamento.int.test.ts)
-- com uma usuária chamando a API do Supabase direto, sem passar pelo backend:
--
--   1. compartilhar_cliente era SECURITY DEFINER, executável por qualquer
--      usuária autenticada e não conferia a dona do cliente: qualquer uma
--      compartilhava (ou descompartilhava) o cliente de outra pessoa consigo.
--      Também tinha search_path aberto.
--
--   2. As políticas insert_own e update_own de cliente_permissoes só exigiam
--      user_id = auth.uid(): uma usuária inseria uma permissão para qualquer
--      cliente em nome próprio, ou trocava o cliente_id da permissão que
--      recebeu para outro cliente.
--
-- Correção:
--   - compartilhar_cliente: mesmo corpo, nomes qualificados, search_path fixo e
--     uma checagem de dona no topo. Continua SECURITY DEFINER.
--       auth.uid() nulo (chamada sem usuária, o admin do backend) passa.
--       auth.uid() de quem não é dona do cliente: erro 42501.
--   - Execução da função só para service_role. O backend já a chama pelo
--     cliente admin, depois de conferir a dona no compartilhamentoController.
--     Sem isso, o anon, que também tem auth.uid() nulo, passaria pela checagem.
--   - cliente_permissoes: saem insert_own e update_own. Ficam select_own (a
--     usuária vê as próprias permissões) e delete_own (pode abrir mão de um
--     acesso recebido). Gravar permissão passa a ser só pela função ou pelo
--     admin, que ignora o RLS.
--
-- Depende da migration 001. Idempotente: CREATE OR REPLACE, REVOKE, GRANT e
-- DROP POLICY IF EXISTS podem ser reaplicados. Roda numa transação.
-- =============================================================================

BEGIN;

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

-- No Supabase toda função do schema public vira um endpoint da API, e anon e
-- authenticated recebem permissão de execução por padrão. Esta só o backend
-- chama, pelo admin.
REVOKE EXECUTE ON FUNCTION public.compartilhar_cliente(integer, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.compartilhar_cliente(integer, uuid[]) TO service_role;

DROP POLICY IF EXISTS "insert_own" ON public.cliente_permissoes;
DROP POLICY IF EXISTS "update_own" ON public.cliente_permissoes;

COMMIT;

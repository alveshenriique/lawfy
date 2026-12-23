import type { SupabaseClient } from '@supabase/supabase-js';
import { exigirLawfyTest } from './guarda';
import { createCredentialCheckClient, createUserClient, supabase } from '../../src/config/supabase';

// Guarda também em cada worker: protege mesmo se alguém rodar um arquivo de
// integração com outra config, sem o globalSetup.
exigirLawfyTest();

export type Sessao = {
  db: SupabaseClient; // mesmo cliente que o app usa por requisição: RLS da usuária
  userId: string;
  token: string; // access_token, para o header Authorization dos testes de rota
};

/**
 * Loga como a usuária e devolve um cliente escopado por ela, criado pelo mesmo
 * createUserClient que os controllers usam. Todo acesso ao banco nos testes de
 * isolamento passa por aqui, nunca pelo cliente admin.
 */
export async function clienteComo(email: string, senha: string): Promise<Sessao> {
  const { data, error } = await createCredentialCheckClient().auth.signInWithPassword({
    email,
    password: senha,
  });
  if (error || !data.session) {
    throw new Error(`[clienteComo] login de ${email} falhou: ${error?.message ?? 'sem sessão'}`);
  }
  const token = data.session.access_token;
  return { db: createUserClient(token), userId: data.user.id, token };
}

/** Só para limpeza de dados semeados. Nunca usar em asserções. */
export const adminParaLimpeza = supabase;

/**
 * Só para RELER o estado real do banco depois de uma tentativa da usuária B,
 * ignorando o RLS (ex.: a linha da A continua igual?), e para rodar o job de
 * sincronização, que em produção também roda como admin. Nunca semeia direto
 * nem faz a tentativa em si.
 */
export const adminParaConferencia = supabase;

/**
 * Só para testar constraint do banco (CHECK, NOT NULL, formato) numa tabela que
 * a usuária não grava, como feriado. Constraint vale para qualquer papel, então
 * o admin serve; nunca para afirmar o que o RLS permite ou recusa.
 */
export const adminParaConstraint = supabase;

/**
 * Compartilhamento LEGÍTIMO, como o backend faz depois de conferir a dona:
 * o admin chama a RPC compartilhar_cliente. Substitui todas as permissões do
 * cliente pela lista.
 */
export async function compartilharPeloAdmin(clienteId: number, userIds: string[]): Promise<void> {
  const { error } = await supabase.rpc('compartilhar_cliente', {
    p_cliente_id: clienteId,
    p_user_ids: userIds,
  });
  if (error) throw new Error(`compartilhar pelo admin: ${error.message}`);
}

/** Mesmo caminho do DELETE /clientes/:id/compartilhamento. */
export async function descompartilharPeloAdmin(clienteId: number): Promise<void> {
  const { error } = await supabase.from('cliente_permissoes').delete().eq('cliente_id', clienteId);
  if (error) throw new Error(`descompartilhar pelo admin: ${error.message}`);
}

/** CPF de 11 dígitos aleatório: cpf_cnpj é UNIQUE na tabela inteira. */
export function cpfAleatorio(): string {
  return String(Math.floor(Math.random() * 1e11)).padStart(11, '0');
}

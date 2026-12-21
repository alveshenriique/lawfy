import dotenv from 'dotenv';

// Guarda anti-produção dos testes de integração.
//
// Allowlist: a SUPABASE_URL efetiva (a mesma que os clientes vão usar) precisa
// ter EXATAMENTE o host do projeto lawfy-test. Qualquer outra coisa, inclusive
// URL vazia, inválida ou que só "contenha" a referência, aborta.

dotenv.config();

export const REF_LAWFY_TEST = 'cwtwsbryigofqpfeixir';
const HOST_LAWFY_TEST = `${REF_LAWFY_TEST}.supabase.co`;

export function exigirLawfyTest(): void {
  const bruto = process.env.SUPABASE_URL ?? '';

  let host = '';
  try {
    host = new URL(bruto).hostname;
  } catch {
    // host vazio cai na falha abaixo
  }

  if (host !== HOST_LAWFY_TEST) {
    throw new Error(
      `[guarda] ABORTADO: testes de integração só rodam contra o lawfy-test ` +
        `(${HOST_LAWFY_TEST}). SUPABASE_URL aponta para: ${host || '(vazia ou inválida)'}`,
    );
  }
}

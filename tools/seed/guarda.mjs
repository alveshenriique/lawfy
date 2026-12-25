// Guarda do seed: só o lawfy-test.
//
// Allowlist, como a dos testes de integração, conferida sobre a URL depois do
// parser do Node: protocolo https, host exato do projeto lawfy-test, porta
// padrão, sem credencial, e sem caminho, query ou fragmento que sobrem depois
// da normalização. Formas que o parser normaliza para essa mesma URL passam:
// ':443', '/?', '#', '/rest/..', 'https:' sem as barras, espaço nas pontas.
// Porta, caminho ou query de verdade, ou credencial, recusam. Qualquer outra coisa recusa,
// antes de criar o cliente e de ler ou gravar qualquer coisa. A produção, em
// qualquer forma, tem mensagem própria.
//
// O cliente é criado com a URL que esta guarda devolve, montada das constantes,
// e não com a string do ambiente: o que passa pela guarda nunca muda o destino.

export const REF_LAWFY_TEST = 'cwtwsbryigofqpfeixir';
export const REF_PRODUCAO = 'tdhialsvmhsaqyfsopdi';

const HOST_LAWFY_TEST = `${REF_LAWFY_TEST}.supabase.co`;

/** Devolve a URL canônica do lawfy-test, ou lança se a do ambiente não for ela. */
export function exigirLawfyTest(bruta) {
  let url;
  try {
    url = new URL(bruta ?? '');
  } catch {
    throw new Error(
      '[guarda] ABORTADO: LAWFY_TEST_SUPABASE_URL vazia ou inválida. O seed só roda no lawfy-test '
        + `(https://${HOST_LAWFY_TEST}). Nada foi lido nem gravado.`,
    );
  }

  if (url.hostname.split('.').includes(REF_PRODUCAO)) {
    throw new Error(
      '[guarda] ABORTADO: LAWFY_TEST_SUPABASE_URL aponta para a PRODUÇÃO. O seed só roda no lawfy-test '
        + `(https://${HOST_LAWFY_TEST}). Nada foi lido nem gravado.`,
    );
  }

  const exata = url.protocol === 'https:'
    && url.hostname === HOST_LAWFY_TEST
    && url.port === ''
    && url.username === ''
    && url.password === ''
    && url.pathname === '/'
    && url.search === ''
    && url.hash === '';
  if (!exata) {
    throw new Error(
      `[guarda] ABORTADO: o seed só roda no lawfy-test (https://${HOST_LAWFY_TEST}), e a URL tem de ser `
        + `exatamente essa. LAWFY_TEST_SUPABASE_URL aponta para: ${url.hostname || '(sem host)'}. `
        + 'Nada foi lido nem gravado.',
    );
  }

  return `https://${HOST_LAWFY_TEST}`;
}

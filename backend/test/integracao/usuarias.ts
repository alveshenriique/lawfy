import dotenv from 'dotenv';

dotenv.config();

// Usuárias de teste do lawfy-test. Existem só lá; o globalSetup cria se faltar.
export const USUARIA_A = 'teste-a@lawfy.test';
export const USUARIA_B = 'teste-b@lawfy.test';
export const USUARIAS_TESTE = [USUARIA_A, USUARIA_B] as const;

// Prefixo do nome de tudo que os testes semeiam, para achar sobras de execuções
// interrompidas.
export const MARCADOR = '[int]';

/** Senha fixa das usuárias de teste, do backend/.env. Falha se não estiver lá. */
export function senhaDeTeste(): string {
  const senha = process.env.TEST_USER_PASSWORD;
  if (!senha) {
    throw new Error(
      '[int] TEST_USER_PASSWORD não definida. Adicione ao backend/.env a senha ' +
        'das usuárias de teste (veja backend/.env.example).',
    );
  }
  return senha;
}

// Feriado não tem dona. Toda linha que um teste tenta gravar em feriado usa esta
// descrição exata, que a semente nunca usa, e a faxina apaga só por ela: uma
// regressão que altere linhas da semente não faz a faxina apagá-las.
export const DESCRICAO_FERIADO_DE_TESTE = `${MARCADOR} feriado de teste`;

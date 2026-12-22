import { defineConfig } from 'vitest/config';

// Testes de INTEGRAÇÃO: batem no Supabase do lawfy-test. Rodam só com
// `npm run test:int`, nunca no `npm test`.
//
// O globalSetup aplica a guarda anti-produção (aborta tudo se SUPABASE_URL não
// for o lawfy-test) e garante as usuárias de teste antes de qualquer arquivo.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/integracao/**/*.int.test.ts', 'src/**/*.int.test.ts'],
    globalSetup: ['test/integracao/globalSetup.ts'],
    globals: false,
    // Banco compartilhado: um arquivo por vez, e rede pode demorar.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});

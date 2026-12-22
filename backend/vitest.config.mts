import { configDefaults, defineConfig } from 'vitest/config';

// Vitest do backend: Node puro, sem DOM.
//
// O projeto compila para CommonJS com tsc (tsconfig.json). O Vitest não usa o
// tsc: transpila o TypeScript sozinho e carrega os módulos de src como o
// Node carregaria, então os testes importam o código real sem build antes.
// Ele também não checa tipos; quem faz isso continua sendo o `npm run build`.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // Integração (*.int.test.ts) bate no Supabase: fica de fora, roda só no test:int.
    exclude: [...configDefaults.exclude, '**/*.int.test.ts'],
    // Sem globals: cada teste importa describe/it/expect de 'vitest'.
    globals: false,
  },
});

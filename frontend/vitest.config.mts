import { defineConfig } from 'vitest/config';

// Vitest do frontend: só as funções puras e a sanitização, sem render de
// componente (componente é coberto por prancha). O ambiente é jsdom porque o
// DOMPurify precisa de um DOM para sanitizar.
//
// Como no backend, o Vitest transpila o TypeScript sozinho e não checa tipos;
// quem checa é o `tsc -b` do build, que inclui os testes em src.
export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts'],
    // Sem globals: cada teste importa describe/it/expect de 'vitest'.
    globals: false,
  },
});

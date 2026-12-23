import { defineConfig } from 'vitest/config';

// Vitest do frontend: as funções puras, a sanitização, os hooks de estado e o
// comportamento de componentes interativos (montados com react-dom/client e
// act). O visual não entra aqui: é coberto por prancha. O ambiente é jsdom
// porque o DOMPurify e o react-dom precisam de um DOM.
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

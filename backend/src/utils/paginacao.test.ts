import { describe, expect, it } from 'vitest';
import { faixaDaPagina, fecharPagina } from './paginacao';

describe('faixaDaPagina', () => {
  it.each([
    { pagina: 1, porPagina: 50, esperado: [0, 50] },
    { pagina: 2, porPagina: 50, esperado: [50, 100] },
    { pagina: 1, porPagina: 1, esperado: [0, 1] },
    { pagina: 3, porPagina: 100, esperado: [200, 300] },
  ])('página $pagina de $porPagina lê $esperado, uma linha a mais', ({ pagina, porPagina, esperado }) => {
    expect(faixaDaPagina({ pagina, porPagina })).toEqual(esperado);
  });
});

describe('fecharPagina', () => {
  it.each([
    { linhas: [1, 2, 3], porPagina: 2, esperado: { dados: [1, 2], temMais: true }, caso: 'veio a linha a mais' },
    { linhas: [1, 2], porPagina: 2, esperado: { dados: [1, 2], temMais: false }, caso: 'página exata, sem próxima' },
    { linhas: [1], porPagina: 2, esperado: { dados: [1], temMais: false }, caso: 'última página incompleta' },
    { linhas: [], porPagina: 2, esperado: { dados: [], temMais: false }, caso: 'página além do fim' },
  ])('$caso', ({ linhas, porPagina, esperado }) => {
    expect(fecharPagina(linhas, porPagina)).toEqual(esperado);
  });
});

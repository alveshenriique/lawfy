import { describe, expect, it } from 'vitest';
import { faixaDaPagina, fecharPagina, lerTodas, LINHAS_POR_LEITURA } from './paginacao';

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

// Uma tabela falsa de n linhas (0, 1, …), lida pelo .range(de, ate) com as duas
// pontas incluídas e o teto de LINHAS_POR_LEITURA por leitura, como o PostgREST.
function tabela(n: number) {
  const faixas: [number, number][] = [];
  const consulta = async (de: number, ate: number) => {
    faixas.push([de, ate]);
    const fim = Math.min(ate + 1, n, de + LINHAS_POR_LEITURA);
    return { data: Array.from({ length: Math.max(0, fim - de) }, (_, i) => de + i), error: null };
  };
  return { consulta, faixas };
}

describe('lerTodas', () => {
  it('o teto é o max rows do Supabase', () => {
    expect(LINHAS_POR_LEITURA).toBe(1000);
  });

  it.each([
    { n: 0, leituras: 1 },
    { n: 1, leituras: 1 },
    { n: 999, leituras: 1 },
    // Página exata: só uma leitura a mais, vazia, diz que acabou.
    { n: 1000, leituras: 2 },
    { n: 1001, leituras: 2 },
    { n: 2000, leituras: 3 },
    { n: 2500, leituras: 3 },
  ])('$n linhas: todas, na ordem, sem repetir, em $leituras leitura(s)', async ({ n, leituras }) => {
    const { consulta, faixas } = tabela(n);

    const linhas = await lerTodas('teste', consulta);

    expect(linhas).toEqual(Array.from({ length: n }, (_, i) => i));
    expect(faixas).toHaveLength(leituras);
  });

  it('pede faixas contíguas de 1000, as duas pontas incluídas', async () => {
    const { consulta, faixas } = tabela(2500);

    await lerTodas('teste', consulta);

    expect(faixas).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
  });

  it('erro numa leitura vira exceção com o que se lia, sem devolver parcial', async () => {
    let leituras = 0;
    const consulta = async () => (++leituras === 1
      ? { data: Array.from({ length: LINHAS_POR_LEITURA }, (_, i) => i), error: null }
      : { data: null, error: { message: 'falhou' } });

    await expect(lerTodas('lançamentos', consulta)).rejects.toThrow('ler lançamentos: falhou');
  });

  it('data nula sem erro encerra a leitura', async () => {
    expect(await lerTodas('teste', async () => ({ data: null, error: null }))).toEqual([]);
  });
});

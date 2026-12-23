import { describe, expect, it } from 'vitest';
import { respostaDjenOab483MG, respostaJson } from '../../test/fixtures/djen';
import { ErroDjen, ITENS_POR_PAGINA, URL_DJEN, buscarComunicacoes, mapearComunicacao } from './djen';

// Sem rede: o fetch é sempre um falso que registra as URLs pedidas.

const CONSULTA = { numeroOab: '483', ufOab: 'MG', inicio: '2026-12-01', fim: '2026-12-15' };

function fetchFalso(responder: (url: URL) => Response | Promise<Response>) {
  const urls: URL[] = [];
  const fn = (async (entrada: string | URL | Request) => {
    const url = new URL(entrada instanceof Request ? entrada.url : String(entrada));
    urls.push(url);
    return responder(url);
  }) as typeof fetch;
  return { fn, urls };
}

/** Item mínimo válido, com hash único por índice. */
const item = (n: number) => ({ hash: `h${n}`, numero_processo: '07089761620188130024' });

describe('mapearComunicacao', () => {
  it('converte o item real do DJEN para o formato da tabela intimacao e guarda o cru em raw', () => {
    // Arrange
    const cru = respostaDjenOab483MG().items[0];

    // Act
    const linha = mapearComunicacao(cru);

    // Assert
    expect(linha).toEqual({
      hash: 'bQ19VxvmEYMvI1hmT8oVo7R4eny8lp',
      numero_comunicacao: '1',
      numero_processo: '07089761620188130024',
      numero_processo_mascara: '0708976-16.2018.8.13.0024',
      sigla_tribunal: 'TJMG',
      nome_orgao: 'TJMG - 7ª CÂMARA CRIMINAL',
      tipo_comunicacao: 'Intimação',
      tipo_documento: 'Apelação',
      data_disponibilizacao: '2026-12-11',
      texto: cru.texto,
      link: cru.link,
      meio: 'D',
      status: 'P',
      nome_classe: 'APELAçãO CRIMINAL',
      raw: cru,
    });
  });

  it('normaliza o número para dígitos e deixa nulo o que falta', () => {
    // Arrange
    const cru = { hash: 'x', numero_processo: '0708976-16.2018.8.13.0024' };

    // Act
    const linha = mapearComunicacao(cru);

    // Assert
    expect(linha.numero_processo).toBe('07089761620188130024');
    expect(linha.numero_comunicacao).toBeNull();
    expect(linha.data_disponibilizacao).toBeNull();
    expect(linha.sigla_tribunal).toBeNull();
  });

  it('número sem dígitos vira nulo', () => {
    // Arrange
    const cru = { hash: 'x', numero_processo: '' };

    // Act
    const linha = mapearComunicacao(cru);

    // Assert
    expect(linha.numero_processo).toBeNull();
  });

  it.each([
    { cru: { numero_processo: '1' }, caso: 'sem hash' },
    { cru: { hash: '' }, caso: 'hash vazio' },
    { cru: { hash: 'x', data_disponibilizacao: '11/12/2026' }, caso: 'data fora do formato' },
    { cru: { hash: 'x', siglaTribunal: 42 }, caso: 'campo de texto com número' },
    { cru: null, caso: 'item nulo' },
  ])('rejeita item $caso com ErroDjen', ({ cru }) => {
    // Arrange: dados vêm da tabela

    // Act
    const chamar = () => mapearComunicacao(cru);

    // Assert
    expect(chamar).toThrow(ErroDjen);
  });
});

describe('buscarComunicacoes', () => {
  it('pede a OAB com a UF, a janela, a página e 100 itens por página', async () => {
    // Arrange
    const { fn, urls } = fetchFalso(() => respostaJson(respostaDjenOab483MG()));

    // Act
    const comunicacoes = await buscarComunicacoes(CONSULTA, fn);

    // Assert
    expect(comunicacoes).toHaveLength(6);
    expect(urls).toHaveLength(1);
    expect(`${urls[0].origin}${urls[0].pathname}`).toBe(URL_DJEN);
    expect(Object.fromEntries(urls[0].searchParams)).toEqual({
      numeroOab: '483',
      ufOab: 'MG',
      dataDisponibilizacaoInicio: '2026-12-01',
      dataDisponibilizacaoFim: '2026-12-15',
      pagina: '1',
      itensPorPagina: String(ITENS_POR_PAGINA),
    });
  });

  it('pagina até uma página vir incompleta', async () => {
    // Arrange: 100 + 100 + 3
    const tamanhos = [ITENS_POR_PAGINA, ITENS_POR_PAGINA, 3];
    const { fn, urls } = fetchFalso((url) => {
      const pagina = Number(url.searchParams.get('pagina'));
      const base = (pagina - 1) * ITENS_POR_PAGINA;
      const items = Array.from({ length: tamanhos[pagina - 1] }, (_, i) => item(base + i));
      return respostaJson({ status: 'success', message: 'Sucesso', count: 203, items });
    });

    // Act
    const comunicacoes = await buscarComunicacoes(CONSULTA, fn);

    // Assert
    expect(urls.map((u) => u.searchParams.get('pagina'))).toEqual(['1', '2', '3']);
    expect(comunicacoes).toHaveLength(203);
    expect(new Set(comunicacoes.map((c) => c.hash)).size).toBe(203);
  });

  it('com página exatamente cheia, para na seguinte vazia', async () => {
    // Arrange
    const { fn, urls } = fetchFalso((url) => {
      const pagina = Number(url.searchParams.get('pagina'));
      const items = pagina === 1 ? Array.from({ length: ITENS_POR_PAGINA }, (_, i) => item(i)) : [];
      return respostaJson({ status: 'success', message: 'Sucesso', count: ITENS_POR_PAGINA, items });
    });

    // Act
    const comunicacoes = await buscarComunicacoes(CONSULTA, fn);

    // Assert
    expect(urls).toHaveLength(2);
    expect(comunicacoes).toHaveLength(ITENS_POR_PAGINA);
  });

  it('sem comunicações na janela devolve lista vazia', async () => {
    // Arrange
    const { fn } = fetchFalso(() => respostaJson({ status: 'success', message: 'Sucesso', count: 0, items: [] }));

    // Act
    const comunicacoes = await buscarComunicacoes(CONSULTA, fn);

    // Assert
    expect(comunicacoes).toEqual([]);
  });

  it('desiste depois de 100 páginas cheias em vez de girar para sempre', async () => {
    // Arrange
    let n = 0;
    const { fn, urls } = fetchFalso(() => {
      const items = Array.from({ length: ITENS_POR_PAGINA }, () => item(n++));
      return respostaJson({ status: 'success', message: 'Sucesso', count: 10000, items });
    });

    // Act
    const chamar = buscarComunicacoes(CONSULTA, fn);

    // Assert
    await expect(chamar).rejects.toThrow(ErroDjen);
    expect(urls).toHaveLength(100);
  });

  it.each([
    { caso: 'HTTP 429', responder: () => respostaJson({ message: 'Too Many Requests' }, 429), mensagem: /HTTP 429/ },
    { caso: 'HTTP 500', responder: () => respostaJson({}, 500), mensagem: /HTTP 500/ },
    {
      caso: 'status diferente de success',
      responder: () => respostaJson({ status: 'error', message: 'Parâmetros inválidos', items: [] }),
      mensagem: /status error: Parâmetros inválidos/,
    },
    { caso: 'corpo que não é JSON', responder: () => new Response('<html>', { status: 200 }), mensagem: /não é JSON/ },
    { caso: 'corpo sem status', responder: () => respostaJson({ items: [] }), mensagem: /fora do formato/ },
    {
      caso: 'falha de rede',
      responder: () => Promise.reject(new TypeError('fetch failed')),
      mensagem: /falha de rede.*fetch failed/,
    },
  ])('$caso vira ErroDjen', async ({ responder, mensagem }) => {
    // Arrange
    const { fn } = fetchFalso(responder);

    // Act
    const chamar = buscarComunicacoes(CONSULTA, fn);

    // Assert
    await expect(chamar).rejects.toThrow(ErroDjen);
    await expect(buscarComunicacoes(CONSULTA, fn)).rejects.toThrow(mensagem);
  });

  it('falha numa página do meio derruba a consulta inteira', async () => {
    // Arrange
    const { fn } = fetchFalso((url) =>
      url.searchParams.get('pagina') === '1'
        ? respostaJson({ status: 'success', count: 150, items: Array.from({ length: ITENS_POR_PAGINA }, (_, i) => item(i)) })
        : respostaJson({}, 503));

    // Act
    const chamar = buscarComunicacoes(CONSULTA, fn);

    // Assert
    await expect(chamar).rejects.toThrow(/HTTP 503 na página 2/);
  });
});

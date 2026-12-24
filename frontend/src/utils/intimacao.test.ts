import DOMPurify from 'dompurify';
import { describe, expect, it } from 'vitest';
import type { FiltrosDaCaixa, PrazoDaIntimacao, StatusPrazo } from '../types/intimacao';
import {
  FILTROS_VAZIOS, PAGINAS_DA_BUSCA, erroDosFiltros, estadoDaBusca, focoSoNoAlvo, linkSeguro, numeroDoProcesso,
  paramsDosFiltros, sanitizarTextoDjen, seloDoPrazo, temFiltro,
} from './intimacao';

describe('linkSeguro', () => {
  it.each([
    { link: 'https://www4.tjmg.jus.br/juridico/sf/proc.jsp?x=1', esperado: 'https://www4.tjmg.jus.br/juridico/sf/proc.jsp?x=1' },
    { link: 'http://pje.trt3.jus.br/consulta', esperado: 'http://pje.trt3.jus.br/consulta' },
    { link: 'HTTPS://PJE.JUS.BR', esperado: 'https://pje.jus.br/' },
  ])('aceita http e https: $link', ({ link, esperado }) => {
    expect(linkSeguro(link)).toBe(esperado);
  });

  it.each([
    { link: null, caso: 'nulo' },
    { link: '', caso: 'vazio' },
    { link: 'javascript:alert(1)', caso: 'javascript' },
    { link: ' javascript:alert(1)', caso: 'javascript com espaço antes' },
    { link: 'JaVaScRiPt:alert(1)', caso: 'javascript com caixa misturada' },
    { link: 'java\tscript:alert(1)', caso: 'javascript com tab no meio' },
    { link: 'data:text/html,<script>alert(1)</script>', caso: 'data' },
    { link: 'vbscript:msgbox(1)', caso: 'vbscript' },
    { link: 'file:///etc/passwd', caso: 'file' },
    { link: '/processo/1', caso: 'relativo' },
    { link: '//evil.example', caso: 'sem protocolo' },
    { link: 'não é url', caso: 'lixo' },
  ])('recusa: $caso', ({ link }) => {
    expect(linkSeguro(link)).toBeNull();
  });
});

// Põe o resultado num div, como o React faz, para inspecionar a árvore.
function arvore(html: string): HTMLDivElement {
  const div = document.createElement('div');
  div.innerHTML = sanitizarTextoDjen(html);
  return div;
}

const TAGS_PERMITIDAS = new Set([
  'P', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'SUB', 'SUP', 'SPAN', 'DIV',
  'UL', 'OL', 'LI', 'BLOCKQUOTE', 'PRE', 'TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TH', 'TD', 'A',
]);
const ATRIBUTOS_PERMITIDOS = new Set(['href', 'colspan', 'rowspan', 'target', 'rel']);

// Toda tag e atributo do resultado está na allowlist, e nenhum href foge de http(s).
function esperarSoPermitido(div: HTMLDivElement) {
  for (const el of div.querySelectorAll('*')) {
    expect(TAGS_PERMITIDAS, el.tagName).toContain(el.tagName);
    for (const attr of el.getAttributeNames()) expect(ATRIBUTOS_PERMITIDOS, attr).toContain(attr);
    const href = el.getAttribute('href');
    if (href !== null) expect(href).toMatch(/^https?:\/\//i);
  }
}

describe('sanitizarTextoDjen: defesas de XSS', () => {
  it.each([
    { caso: 'script', html: '<p>antes</p><script>window.__xss = 1</script><p>depois</p>' },
    { caso: 'img com onerror', html: '<img src="x" onerror="window.__xss = 1">' },
    { caso: 'iframe', html: '<iframe src="https://evil.example"></iframe>' },
    { caso: 'svg com onload', html: '<svg onload="window.__xss = 1"><circle r="1"></circle></svg>' },
    { caso: 'mXSS por math e mglyph', html: '<math><mtext><table><mglyph><style><img src=x onerror="window.__xss = 1">' },
    { caso: 'truque do noscript', html: '<noscript><p title="</noscript><img src=x onerror=\'window.__xss = 1\'>">' },
    { caso: 'style e link de folha', html: '<style>body{display:none}</style><link rel="stylesheet" href="https://evil.example/a.css">' },
    { caso: 'formulário', html: '<form action="https://evil.example"><input name="senha"><button>ok</button></form>' },
    { caso: 'object e embed', html: '<object data="https://evil.example/x.swf"></object><embed src="https://evil.example/x.swf">' },
    { caso: 'meta refresh', html: '<meta http-equiv="refresh" content="0;url=https://evil.example">' },
    { caso: 'base', html: '<base href="https://evil.example/">' },
  ])('remove $caso', ({ html }) => {
    const div = arvore(html);
    esperarSoPermitido(div);
    expect(div.querySelector('script, img, iframe, svg, math, style, link, form, input, object, embed, meta, base, noscript')).toBeNull();
  });

  it('tira atributo de evento, estilo, classe e os de DOM clobbering, e mantém o texto', () => {
    const div = arvore('<p onclick="window.__xss = 1" style="color:red" class="x" id="location" name="cookie">Texto</p>');
    const p = div.querySelector('p')!;
    expect(p.getAttributeNames()).toEqual([]);
    expect(p.textContent).toBe('Texto');
  });

  it.each([
    { caso: 'javascript', href: 'javascript:window.__xss=1' },
    { caso: 'javascript com tab', href: 'java&#x09;script:window.__xss=1' },
    { caso: 'javascript com espaço antes', href: ' javascript:window.__xss=1' },
    { caso: 'javascript em entidade', href: '&#106;avascript:window.__xss=1' },
    { caso: 'data', href: 'data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==' },
    { caso: 'vbscript', href: 'vbscript:msgbox(1)' },
    { caso: 'relativo', href: '/processo/1' },
  ])('link $caso fica sem href, mas o texto fica', ({ href }) => {
    const a = arvore(`<a href="${href}">clique</a>`).querySelector('a')!;
    expect(a.hasAttribute('href')).toBe(false);
    expect(a.hasAttribute('target')).toBe(false);
    expect(a.textContent).toBe('clique');
  });

  it('link http(s) abre em outra aba sem opener, trocando target e rel da origem', () => {
    const a = arvore('<a href="https://www.cnj.jus.br" target="_self" rel="opener">CNJ</a>').querySelector('a')!;
    expect(a.getAttribute('href')).toBe('https://www.cnj.jus.br');
    expect(a.getAttribute('target')).toBe('_blank');
    expect(a.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('o hook mora numa instância própria: o DOMPurify global, que o jspdf usa, não ganha target', () => {
    sanitizarTextoDjen('<a href="https://www.cnj.jus.br">CNJ</a>');
    expect(DOMPurify.sanitize('<a href="https://www.cnj.jus.br">CNJ</a>')).toBe('<a href="https://www.cnj.jus.br">CNJ</a>');
  });

  it('texto vazio volta vazio', () => {
    expect(sanitizarTextoDjen('')).toBe('');
  });
});

describe('sanitizarTextoDjen: o que passa', () => {
  it('mantém a formatação do DJEN', () => {
    expect(sanitizarTextoDjen('Autor - Fulano; <br />Relator - <b>Des. Beltrano</b><br /><i>Intimação</i>: <u>prazo</u>'))
      .toBe('Autor - Fulano; <br>Relator - <b>Des. Beltrano</b><br><i>Intimação</i>: <u>prazo</u>');
  });

  it('mantém tabela com colspan e rowspan', () => {
    const div = arvore('<table><tbody><tr><td colspan="2" rowspan="3" width="10">a</td></tr></tbody></table>');
    const td = div.querySelector('td')!;
    expect(td.getAttributeNames().sort()).toEqual(['colspan', 'rowspan']);
    esperarSoPermitido(div);
  });

  it('texto puro sai igual, com o \\n intacto, e o < vira entidade', () => {
    expect(sanitizarTextoDjen('linha 1\nlinha 2')).toBe('linha 1\nlinha 2');
    expect(sanitizarTextoDjen('valor < 10 & > 5')).toBe('valor &lt; 10 &amp; &gt; 5');
  });
});

describe('sanitizarTextoDjen: rebaixa os títulos do DJEN', () => {
  it.each(['h1', 'h2', 'h3', 'h4', 'h5', 'h6'])('%s vira parágrafo em negrito', (tag) => {
    expect(sanitizarTextoDjen(`<${tag}>DECISÃO</${tag}><p>Vistos.</p>`))
      .toBe('<p><strong>DECISÃO</strong></p><p>Vistos.</p>');
  });

  it('título com conteúdo malicioso é sanitizado antes da rebaixa', () => {
    const div = arvore('<h2 onclick="window.__xss = 1">Título <img src=x onerror="window.__xss = 1"><a href="javascript:x">link</a></h2>');
    expect(div.querySelector('h1, h2, h3, h4, h5, h6')).toBeNull();
    esperarSoPermitido(div);
    expect(div.innerHTML).toBe('<p><strong>Título <a>link</a></strong></p>');
  });

  it('títulos aninhados em lista também são rebaixados', () => {
    const div = arvore('<ul><li><h3>Item</h3></li></ul><h1>A</h1><h1>B</h1>');
    expect(div.querySelector('h1, h2, h3, h4, h5, h6')).toBeNull();
    expect(div.querySelectorAll('p > strong')).toHaveLength(3);
  });
});

function prazo(data_fim: string, status: StatusPrazo): PrazoDaIntimacao {
  return {
    id: `${data_fim}-${status}`, descricao: null, dias: 15, tipo_contagem: 'uteis',
    data_inicio: '2026-01-01', data_fim, status, responsavel: null, calendario_confirmado: false,
  };
}

describe('seloDoPrazo', () => {
  const HOJE = '2026-12-23';

  it('sem prazo, sem selo', () => {
    expect(seloDoPrazo([], HOJE)).toBeNull();
  });

  it.each([
    { data_fim: '2027-01-15', esperado: { rotulo: 'Prazo até 15/01/2027', tipo: 'aberto' }, caso: 'aberto no futuro' },
    { data_fim: '2026-12-23', esperado: { rotulo: 'Prazo até 23/12/2026', tipo: 'aberto' }, caso: 'vence hoje: ainda aberto até o fim do dia' },
    { data_fim: '2026-12-24', esperado: { rotulo: 'Prazo até 24/12/2026', tipo: 'aberto' }, caso: 'vence amanhã' },
    { data_fim: '2026-12-22', esperado: { rotulo: 'Venceu em 22/12/2026', tipo: 'vencido' }, caso: 'venceu ontem' },
    { data_fim: '2025-06-30', esperado: { rotulo: 'Venceu em 30/06/2025', tipo: 'vencido' }, caso: 'venceu no ano passado' },
  ])('$caso', ({ data_fim, esperado }) => {
    expect(seloDoPrazo([prazo(data_fim, 'aberto')], HOJE)).toEqual(esperado);
  });

  it.each([
    { hoje: '2027-01-01', data_fim: '2026-12-31', tipo: 'vencido', caso: 'virada de ano: venceu no último dia do ano' },
    { hoje: '2026-03-01', data_fim: '2026-02-28', tipo: 'vencido', caso: 'virada de mês' },
    { hoje: '2026-02-28', data_fim: '2026-03-01', tipo: 'aberto', caso: 'vence no mês seguinte' },
  ])('$caso', ({ hoje, data_fim, tipo }) => {
    expect(seloDoPrazo([prazo(data_fim, 'aberto')], hoje)?.tipo).toBe(tipo);
  });

  it('com vários abertos, mostra o que vence primeiro, mesmo vindo fora de ordem', () => {
    const prazos = [prazo('2027-03-01', 'aberto'), prazo('2027-01-10', 'aberto'), prazo('2027-02-01', 'aberto')];
    expect(seloDoPrazo(prazos, HOJE)).toEqual({ rotulo: 'Prazo até 10/01/2027', tipo: 'aberto' });
  });

  it('um aberto vencido e outro futuro: o vencido vem antes e aparece', () => {
    const prazos = [prazo('2027-01-10', 'aberto'), prazo('2026-12-01', 'aberto')];
    expect(seloDoPrazo(prazos, HOJE)).toEqual({ rotulo: 'Venceu em 01/12/2026', tipo: 'vencido' });
  });

  it('aberto ganha de fechado, mesmo o fechado vencendo antes', () => {
    const prazos = [prazo('2026-11-01', 'cumprido'), prazo('2027-01-10', 'aberto')];
    expect(seloDoPrazo(prazos, HOJE)?.tipo).toBe('aberto');
  });

  it.each([
    { prazos: [prazo('2026-11-01', 'perdido'), prazo('2026-12-01', 'cumprido')], esperado: { rotulo: 'Prazo cumprido', tipo: 'cumprido' } },
    { prazos: [prazo('2026-12-01', 'perdido'), prazo('2026-11-01', 'cumprido')], esperado: { rotulo: 'Prazo perdido', tipo: 'perdido' } },
  ])('sem aberto, mostra o último a vencer: $esperado.rotulo', ({ prazos, esperado }) => {
    expect(seloDoPrazo(prazos, HOJE)).toEqual(esperado);
  });

  it('fechado com data passada não vira vencido: o vencido é só do aberto', () => {
    expect(seloDoPrazo([prazo('2020-01-01', 'cumprido')], HOJE)?.tipo).toBe('cumprido');
  });

  it('não muda o status gravado nem a ordem da lista recebida', () => {
    const prazos = [prazo('2027-01-10', 'aberto'), prazo('2026-12-01', 'aberto')];
    const copia = structuredClone(prazos);
    seloDoPrazo(prazos, HOJE);
    expect(prazos).toEqual(copia);
  });
});

describe('numeroDoProcesso', () => {
  type Numeros = Parameters<typeof numeroDoProcesso>[0];
  const base: Numeros = { numero_processo: '50012345620268130024', numero_processo_mascara: '5001234-56.2026.8.13.0024', processos: null };
  const casos: { caso: string; intimacao: Numeros; esperado: string | null }[] = [
    { caso: 'o do processo vinculado primeiro', intimacao: { ...base, processos: { id: 1, numero_processo: '0001-vinculado', clientes: null } }, esperado: '0001-vinculado' },
    { caso: 'sem vínculo, o do DJEN com máscara', intimacao: base, esperado: '5001234-56.2026.8.13.0024' },
    { caso: 'sem máscara, o número cru', intimacao: { ...base, numero_processo_mascara: null }, esperado: '50012345620268130024' },
    { caso: 'sem nada, nulo', intimacao: { ...base, numero_processo_mascara: null, numero_processo: null }, esperado: null },
  ];

  it.each(casos)('$caso', ({ intimacao, esperado }) => {
    expect(numeroDoProcesso(intimacao)).toBe(esperado);
  });
});

describe('focoSoNoAlvo', () => {
  it('sem busca, o foco segue o comportamento normal da lista', () => {
    expect(focoSoNoAlvo({ alvo: null, achou: false, pagina: 3 })).toBe(false);
  });

  it('nas páginas que a busca carrega sozinha, incluindo a do limite, só o alvo puxa o foco', () => {
    expect(focoSoNoAlvo({ alvo: 'id-1', achou: false, pagina: 1 })).toBe(true);
    expect(focoSoNoAlvo({ alvo: 'id-1', achou: false, pagina: PAGINAS_DA_BUSCA })).toBe(true);
  });

  it('depois do limite, o "carregar mais" da usuária volta ao normal', () => {
    expect(focoSoNoAlvo({ alvo: 'id-1', achou: false, pagina: PAGINAS_DA_BUSCA + 1 })).toBe(false);
  });

  it('achou, mesmo depois do limite, o foco vai para ela', () => {
    expect(focoSoNoAlvo({ alvo: 'id-1', achou: true, pagina: PAGINAS_DA_BUSCA + 2 })).toBe(true);
  });
});

describe('estadoDaBusca', () => {
  const base = { alvo: 'id-1', achou: false, carregandoOuComErro: false, temMais: true, pagina: 1 };

  it('sem alvo na URL, não há busca', () => {
    expect(estadoDaBusca({ ...base, alvo: null })).toBe('sem-busca');
  });

  it('achou vence tudo, até na última página permitida', () => {
    expect(estadoDaBusca({ ...base, achou: true, pagina: PAGINAS_DA_BUSCA, temMais: false })).toBe('achou');
  });

  it('carregando ou com erro, espera', () => {
    expect(estadoDaBusca({ ...base, carregandoOuComErro: true })).toBe('aguardando');
  });

  it('há mais páginas e ainda abaixo do limite: procura', () => {
    expect(estadoDaBusca({ ...base, pagina: PAGINAS_DA_BUSCA - 1 })).toBe('procurando');
  });

  it(`para no limite de ${PAGINAS_DA_BUSCA} páginas, mesmo com mais páginas`, () => {
    expect(PAGINAS_DA_BUSCA).toBe(10);
    expect(estadoDaBusca({ ...base, pagina: PAGINAS_DA_BUSCA })).toBe('limite');
    expect(estadoDaBusca({ ...base, pagina: PAGINAS_DA_BUSCA + 3 })).toBe('limite');
  });

  it('acabou a lista sem achar: não achou, mesmo antes do limite', () => {
    expect(estadoDaBusca({ ...base, temMais: false, pagina: 2 })).toBe('nao-achou');
  });
});

describe('filtros da caixa', () => {
  const com = (f: Partial<FiltrosDaCaixa>): FiltrosDaCaixa => ({ ...FILTROS_VAZIOS, ...f });

  it('vazios não filtram nem vão para a API', () => {
    expect(temFiltro(FILTROS_VAZIOS)).toBe(false);
    expect(paramsDosFiltros(FILTROS_VAZIOS)).toEqual({});
  });

  it.each([
    { f: { tribunal: 'TJMG' as const }, caso: 'tribunal' },
    { f: { inicio: '2026-12-01' }, caso: 'só o início' },
    { f: { fim: '2026-12-31' }, caso: 'só o fim' },
    { f: { prazo: 'sem' as const }, caso: 'situação do prazo' },
  ])('$caso conta como filtro e vai sozinho para a API', ({ f }) => {
    expect(temFiltro(com(f))).toBe(true);
    expect(paramsDosFiltros(com(f))).toEqual(f);
  });

  it('todos juntos vão todos', () => {
    const f = com({ tribunal: 'TRF6', inicio: '2026-12-01', fim: '2026-12-31', prazo: 'com' });
    expect(paramsDosFiltros(f)).toEqual({ tribunal: 'TRF6', inicio: '2026-12-01', fim: '2026-12-31', prazo: 'com' });
  });

  it.each([
    { inicio: '2026-12-01', fim: '2026-12-31', erro: false, caso: 'período em ordem' },
    { inicio: '2026-12-15', fim: '2026-12-15', erro: false, caso: 'um dia só' },
    { inicio: '2026-12-31', fim: '2027-01-01', erro: false, caso: 'virada de ano' },
    { inicio: '2027-01-01', fim: '2026-12-31', erro: true, caso: 'virada de ano ao contrário' },
    { inicio: '2026-12-02', fim: '2026-12-01', erro: true, caso: 'fim um dia antes do início' },
    { inicio: '2026-12-02', fim: '', erro: false, caso: 'sem fim' },
    { inicio: '', fim: '2026-12-01', erro: false, caso: 'sem início' },
  ])('período: $caso', ({ inicio, fim, erro }) => {
    expect(erroDosFiltros(com({ inicio, fim })) !== null).toBe(erro);
  });
});

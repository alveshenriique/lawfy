import DOMPurify from 'dompurify';
import type { FiltrosDaCaixa, Intimacao, PrazoDaIntimacao, StatusPrazo } from '../types/intimacao';
import { formatarDataIso } from './formatters';

// O texto do DJEN chega como HTML de terceiro. Só estas marcações passam, sem
// atributo de estilo, classe ou evento, e link só para http e https. O resto
// vira texto ou some. Os títulos h1 a h6 entram só para serem rebaixados logo
// depois. Nunca renderizar o texto sem passar por aqui.
const CONFIG_TEXTO_DJEN = {
  ALLOWED_TAGS: [
    'p', 'br', 'b', 'strong', 'i', 'em', 'u', 's', 'sub', 'sup', 'span', 'div',
    'ul', 'ol', 'li', 'blockquote', 'pre',
    'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'a',
  ],
  ALLOWED_ATTR: ['href', 'colspan', 'rowspan'],
  ALLOWED_URI_REGEXP: /^https?:\/\//i,
  // A regexp acima vale para todo atributo fora da lista URI-safe, não só para o
  // href: sem isto, o "2" do colspan seria recusado como link.
  ADD_URI_SAFE_ATTR: ['colspan', 'rowspan'],
};

// Instância própria: o hook abaixo não vaza para a instância global, que o
// jspdf também usa.
const purificador = DOMPurify(window);

// Link do texto abre em outra aba, sem dar à página aberta acesso a esta.
purificador.addHook('afterSanitizeAttributes', (no) => {
  if (no.tagName === 'A' && no.hasAttribute('href')) {
    no.setAttribute('target', '_blank');
    no.setAttribute('rel', 'noopener noreferrer');
  }
});

// Sanitiza e rebaixa os títulos do DJEN a parágrafo em negrito, para não
// competirem com os títulos da página. A rebaixa só move nós já sanitizados.
export function sanitizarTextoDjen(html: string): string {
  const fragmento = purificador.sanitize(html, { ...CONFIG_TEXTO_DJEN, RETURN_DOM_FRAGMENT: true });
  // Nulo só quando o parser não consegue ler a entrada: nada vai para a tela.
  if (!fragmento) return '';
  fragmento.querySelectorAll('h1, h2, h3, h4, h5, h6').forEach(titulo => {
    const negrito = document.createElement('strong');
    negrito.append(...titulo.childNodes);
    const paragrafo = document.createElement('p');
    paragrafo.append(negrito);
    titulo.replaceWith(paragrafo);
  });
  const recipiente = document.createElement('div');
  recipiente.append(fragmento);
  return recipiente.innerHTML;
}

// O link do DJEN também é dado de terceiro: só vira <a href> se for http ou https.
export function linkSeguro(link: string | null): string | null {
  if (!link) return null;
  try {
    const url = new URL(link);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

// Número do processo para exibir: o do processo vinculado, se houver; senão o
// do DJEN, com máscara quando vier.
export function numeroDoProcesso(
  intimacao: Pick<Intimacao, 'processos' | 'numero_processo_mascara' | 'numero_processo'>,
): string | null {
  return intimacao.processos?.numero_processo
    ?? intimacao.numero_processo_mascara
    ?? intimacao.numero_processo;
}

export interface SeloDoPrazo {
  rotulo: string;
  // 'vencido' é só da tela: prazo aberto cuja data_fim já passou. O status
  // gravado continua 'aberto'.
  tipo: StatusPrazo | 'vencido';
}

// Selo da intimação que já tem prazo: o aberto que vence primeiro, como vencido
// se a data_fim é anterior a hoje; sem prazo aberto, o último a vencer,
// cumprido ou perdido. Sem prazo, nenhum selo. `hoje` é 'YYYY-MM-DD' de São
// Paulo; o prazo vence no fim do dia da data_fim, então no próprio dia segue aberto.
export function seloDoPrazo(prazos: PrazoDaIntimacao[], hoje: string): SeloDoPrazo | null {
  const porVencimento = [...prazos].sort((a, b) => a.data_fim.localeCompare(b.data_fim));
  const aberto = porVencimento.find(p => p.status === 'aberto');
  if (aberto) {
    const data = formatarDataIso(aberto.data_fim);
    return aberto.data_fim < hoje
      ? { rotulo: `Venceu em ${data}`, tipo: 'vencido' }
      : { rotulo: `Prazo até ${data}`, tipo: 'aberto' };
  }
  const ultimo = porVencimento.at(-1);
  if (!ultimo) return null;
  return { rotulo: ultimo.status === 'cumprido' ? 'Prazo cumprido' : 'Prazo perdido', tipo: ultimo.status };
}

// Busca da intimação pedida pela agenda (?intimacao=id) na caixa, que só lista
// paginado: carrega página a página até achar, até acabar a lista ou até o
// limite, para uma intimação antiga não custar a caixa inteira.
export const PAGINAS_DA_BUSCA = 10;

export type EstadoDaBusca = 'sem-busca' | 'aguardando' | 'achou' | 'procurando' | 'nao-achou' | 'limite';

export function estadoDaBusca(b: {
  alvo: string | null;
  achou: boolean;
  // Primeira carga ou "carregar mais" falhando: espera a tela resolver.
  carregandoOuComErro: boolean;
  temMais: boolean;
  pagina: number;
}): EstadoDaBusca {
  if (!b.alvo) return 'sem-busca';
  if (b.achou) return 'achou';
  if (b.carregandoOuComErro) return 'aguardando';
  if (!b.temMais) return 'nao-achou';
  if (b.pagina >= PAGINAS_DA_BUSCA) return 'limite';
  return 'procurando';
}

// Durante a busca só a intimação procurada pode puxar o foco: as páginas que a
// busca carregou sozinha não, nem a do limite, senão a tela rolaria para longe
// do aviso. Achou, ela recebe o foco. Passado o limite, o "carregar mais" é da
// usuária e volta ao normal, com o foco na primeira nova.
export function focoSoNoAlvo(b: { alvo: string | null; achou: boolean; pagina: number }): boolean {
  return b.alvo !== null && (b.achou || b.pagina <= PAGINAS_DA_BUSCA);
}

// Filtros da caixa. Os vazios são "todos": nenhum vai para a API.
export const FILTROS_VAZIOS: FiltrosDaCaixa = { tribunal: '', inicio: '', fim: '', prazo: '' };

export function temFiltro(f: FiltrosDaCaixa): boolean {
  return Boolean(f.tribunal || f.inicio || f.fim || f.prazo);
}

// Período ao contrário não vai para a API (que recusaria com 400): a tela
// avisa e segura a lista do último filtro válido. Datas 'YYYY-MM-DD' comparam
// como texto.
export function erroDosFiltros(f: FiltrosDaCaixa): string | null {
  if (f.inicio && f.fim && f.inicio > f.fim) return 'A data inicial deve ser igual ou anterior à final.';
  return null;
}

// Query de GET /intimacoes: só os filtros preenchidos.
export function paramsDosFiltros(f: FiltrosDaCaixa): Partial<Record<keyof FiltrosDaCaixa, string>> {
  const params: Partial<Record<keyof FiltrosDaCaixa, string>> = {};
  for (const chave of ['tribunal', 'inicio', 'fim', 'prazo'] as const) {
    if (f[chave]) params[chave] = f[chave];
  }
  return params;
}

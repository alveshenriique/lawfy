import type { Financeiro } from '../types/financeiro';
import { mesDe, nomeDoMes, rotuloDoMes, somarMeses } from './calendario';
import { emCentavos } from './dashboard';

// Painel "Recebido nos últimos 6 meses" do dashboard: a soma das parcelas de
// receita pagas, pelo mês de data_pagamento, nos seis meses até o de hoje (São
// Paulo). Dinheiro em centavos inteiros; meses 'YYYY-MM', sem Date.

export const MESES_DO_HISTORICO = 6;

export interface RecebidoNoMes {
  mes: string;
  centavos: number;
  parcelas: number;
}

export interface HistoricoDeRecebidos {
  // Os seis meses, do mais antigo ao de hoje, inclusive os sem recebimento.
  meses: RecebidoNoMes[];
  centavos: number;
  // Meses com ao menos uma parcela recebida.
  mesesComDado: number;
  // Receitas pagas sem data_pagamento válida, de qualquer época: sem mês para
  // cair, ficam de fora. A API sempre grava a data; só um dado legado, ou um ano
  // fora de 4 dígitos que o Postgres aceita ('20266-01-10'), chegaria aqui.
  semData: number;
}

// O mês 'YYYY-MM' de uma data_pagamento, ou null se não for 'YYYY-MM-DD'. Não
// lança: um dado estranho não pode derrubar o dashboard.
const DATA_DE_PAGAMENTO = /^(\d{4}-\d{2})-\d{2}$/;
const mesDoPagamento = (data: string | null) => (data ? DATA_DE_PAGAMENTO.exec(data)?.[1] ?? null : null);

export function historicoDeRecebidos(financeiros: Financeiro[], hoje: string, quantos = MESES_DO_HISTORICO): HistoricoDeRecebidos {
  const atual = mesDe(hoje);
  const meses = Array.from({ length: quantos }, (_, i) => ({ mes: somarMeses(atual, i - quantos + 1), centavos: 0, parcelas: 0 }));
  const porMes = new Map(meses.map(m => [m.mes, m]));
  let semData = 0;

  for (const financeiro of financeiros) {
    if (financeiro.tipo !== 'receita') continue;
    for (const parcela of financeiro.parcelas ?? []) {
      if (!parcela.pago) continue;
      // A coluna é date: 'YYYY-MM-DD', o dia em que foi paga, sem fuso.
      const mesDaParcela = mesDoPagamento(parcela.data_pagamento);
      if (!mesDaParcela) {
        semData += 1;
        continue;
      }
      // Fora da janela não entra. Isso inclui uma data de pagamento depois do mês
      // de hoje (digitada no futuro); dentro do mês de hoje, ela conta: o pago manda.
      const mes = porMes.get(mesDaParcela);
      if (!mes) continue;
      mes.centavos += emCentavos(parcela.valor_parcela);
      mes.parcelas += 1;
    }
  }

  return {
    meses,
    centavos: meses.reduce((soma, m) => soma + m.centavos, 0),
    mesesComDado: meses.filter(m => m.parcelas > 0).length,
    semData,
  };
}

// Com menos de dois meses com dado, uma linha seria torta: só os pontos.
export const historicoRalo = (historico: HistoricoDeRecebidos) => historico.mesesComDado < 2;

export interface PontoDoGrafico {
  mes: string;
  // Posição em porcentagem da área do gráfico: x da esquerda, y do topo.
  x: number;
  y: number;
}

// Folga no topo, para o ponto do maior mês não encostar na borda.
const FOLGA_NO_TOPO = 10;

// Um ponto por mês, de ponta a ponta, com o zero na base e o maior mês a 90%.
export function pontosDoGrafico(meses: RecebidoNoMes[]): PontoDoGrafico[] {
  const maior = Math.max(1, ...meses.map(m => m.centavos));
  const passo = meses.length > 1 ? 100 / (meses.length - 1) : 0;
  return meses.map((m, i) => ({
    mes: m.mes,
    x: meses.length > 1 ? i * passo : 50,
    y: 100 - (m.centavos / maior) * (100 - FOLGA_NO_TOPO),
  }));
}

// O caminho da linha e o da área embaixo dela, na caixa 0 a 100 do SVG.
export function caminhosDoGrafico(pontos: PontoDoGrafico[]): { linha: string; area: string } {
  if (pontos.length === 0) return { linha: '', area: '' };
  const linha = pontos.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x} ${p.y}`).join(' ');
  return { linha, area: `${linha} L${pontos[pontos.length - 1].x} 100 L${pontos[0].x} 100 Z` };
}

// 'julho a dezembro de 2026', ou 'agosto de 2026 a janeiro de 2027' na virada.
export function periodoDoHistorico(meses: RecebidoNoMes[]): string {
  const primeiro = meses[0].mes;
  const ultimo = meses[meses.length - 1].mes;
  const inicio = primeiro.slice(0, 4) === ultimo.slice(0, 4) ? nomeDoMes(primeiro) : rotuloDoMes(primeiro);
  return `${inicio} a ${rotuloDoMes(ultimo)}`;
}

// 'jul', para o eixo.
export const mesCurto = (mes: string) => nomeDoMes(mes).slice(0, 3);

import type { IncomingMessage, ServerResponse } from 'http';
import { supabase } from '../src/config/supabase';
import { sincronizarIntimacoes } from '../src/jobs/sincronizarIntimacoes';
import { hojeEmSaoPaulo } from '../src/utils/financeiro';

// Função serverless da Vercel (runtime Node) que roda a sincronização de
// intimações a partir de São Paulo (região gru1, no vercel.json): o DJEN
// bloqueia IP de fora do Brasil. Reusa o job; a API continua no Railway.
//
// Disparada pelo cron do vercel.json. Com CRON_SECRET definida no projeto, a
// Vercel manda "Authorization: Bearer <CRON_SECRET>" em cada disparo; qualquer
// outra chamada recebe 401. Responde 200 só se todas as OABs sincronizaram;
// com qualquer falha, 500 com o mesmo resumo.
//
// Fica fora do tsconfig do build: a Vercel compila esta função sozinha.

function responder(res: ServerResponse, status: number, corpo: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(corpo));
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const segredo = process.env.CRON_SECRET;
  // Sem segredo configurado, ninguém passa: senão 'Bearer undefined' abriria a rota.
  if (!segredo) {
    console.error('[intimacoes] CRON_SECRET não configurada; disparo recusado');
    responder(res, 401, { erro: 'Não autorizado' });
    return;
  }
  if (req.headers.authorization !== `Bearer ${segredo}`) {
    responder(res, 401, { erro: 'Não autorizado' });
    return;
  }

  try {
    const resumo = await sincronizarIntimacoes(supabase, { hoje: hojeEmSaoPaulo(), fetchFn: fetch });
    const totais = {
      novas: resumo.oabs.reduce((soma, r) => soma + r.novas, 0),
      casadas: resumo.oabs.reduce((soma, r) => soma + r.casadas, 0),
      falhas: resumo.oabs.filter((r) => r.erro).length,
    };
    const linha = `[intimacoes] janela ${resumo.inicio} a ${resumo.fim}, ${resumo.oabs.length} OAB(s): `
      + `${totais.novas} nova(s), ${totais.casadas} casada(s), ${totais.falhas} com falha`;
    const corpo = { inicio: resumo.inicio, fim: resumo.fim, oabs: resumo.oabs, totais };
    // Qualquer OAB com erro vira 500, para a Vercel marcar a invocação como
    // falha (inclusive se o gru1 não alcançar o DJEN); o resumo vai no corpo.
    if (totais.falhas > 0) {
      console.error(linha);
      for (const r of resumo.oabs) {
        if (r.erro) console.error(`[intimacoes] oab ${r.oabId}: ERRO ${r.erro}`);
      }
      responder(res, 500, corpo);
      return;
    }
    console.log(linha);
    responder(res, 200, corpo);
  } catch (erro) {
    console.error('[intimacoes] falhou:', erro);
    responder(res, 500, { erro: erro instanceof Error ? erro.message : String(erro) });
  }
}

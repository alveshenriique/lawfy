import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../../src/app';
import { adminParaLimpeza, clienteComo, cpfAleatorio, type Sessao } from './helpers';
import { MARCADOR, USUARIA_A, senhaDeTeste } from './usuarias';

// GET /financeiro além do max rows do PostgREST (1000 linhas por leitura no
// Supabase): a teste-a tem mais de 1000 lançamentos e a resposta precisa trazer
// todos, com a soma exata. Sem a leitura paginada, a resposta vinha cortada em
// 1000 sem aviso, e o valor a receber do dashboard e da tela de Financeiro saía
// menor que o real.
//
// Cada lançamento tem duas parcelas: uma leitura de 1000 lançamentos traz 2000
// parcelas embutidas, e todas vêm. O teto do embed é por lançamento, não pela
// resposta inteira. Por lançamento ele existe (um com 1001 parcelas viria com
// 1000, confirmado contra o lawfy-test), mas o formulário limita a 60 parcelas.
//
// Tudo é semeado pelo cliente da própria teste-a (RLS dela), marcado e limpo
// pelo processo, que apaga lançamentos e parcelas em cascata.

const LANCAMENTOS = 1001;
const LOTE = 500;
const PROCESSO = `${MARCADOR} processo da paginação do financeiro`;
const CLIENTE = `${MARCADOR} cliente da paginação do financeiro`;

const centavos = (reais: number | string) => Math.round(Number(reais) * 100);
const somar = (valores: number[]) => valores.reduce((acc, v) => acc + v, 0);
const emLotes = <T>(itens: T[]) => Array.from({ length: Math.ceil(itens.length / LOTE) }, (_, i) => itens.slice(i * LOTE, (i + 1) * LOTE));

type ParcelaDaResposta = { id: number; valor_parcela: number | string };
type LancamentoDaResposta = { id: number; processo_id: number; parcelas: ParcelaDaResposta[] };

// Faxina idempotente: sobras de uma execução interrompida, achadas pelo nome.
async function faxina() {
  await adminParaLimpeza.from('processos').delete().eq('nome_partes', PROCESSO);
  await adminParaLimpeza.from('clientes').delete().eq('nome', CLIENTE);
}

describe('GET /financeiro: lê todos os lançamentos, além das 1000 linhas por leitura', () => {
  let a: Sessao;
  let processoId = 0;
  // Valor da parcela do lançamento i: R$ 100,00 mais i centavos, todos distintos.
  const valorDoLancamento = (i: number) => 10_000 + i;
  let lancamentoIds: number[] = [];

  beforeAll(async () => {
    await faxina();
    a = await clienteComo(USUARIA_A, senhaDeTeste());

    const { data: cliente, error: eCli } = await a.db
      .from('clientes')
      .insert([{ nome: CLIENTE, cpf_cnpj: cpfAleatorio(), user_id: a.userId }])
      .select().single();
    if (eCli) throw new Error(`semear cliente: ${eCli.message}`);

    const { data: processo, error: eProc } = await a.db.rpc('criar_processo_com_devedores', {
      p_cliente_id: cliente.id,
      p_nome_partes: PROCESSO,
    });
    if (eProc) throw new Error(`semear processo: ${eProc.message}`);
    processoId = processo.id;

    // 1001 lançamentos de receita, em lotes de 500 (abaixo do teto também no retorno).
    const lancamentos = Array.from({ length: LANCAMENTOS }, (_, i) => ({
      processo_id: processoId, tipo: 'receita', valor_total: valorDoLancamento(i) / 100,
      descricao: `${MARCADOR} paginação ${i}`, status: 'pendente', user_id: a.userId,
    }));
    for (const lote of emLotes(lancamentos)) {
      const { data, error } = await a.db.from('financeiro').insert(lote).select('id').order('id');
      if (error) throw new Error(`semear lançamentos: ${error.message}`);
      lancamentoIds.push(...data.map((f) => f.id));
    }
    lancamentoIds = lancamentoIds.sort((x, y) => x - y);

    // Duas parcelas por lançamento: uma no valor dele (o i segue a ordem de
    // criação) e uma de R$ 0,01.
    const parcelas = lancamentoIds.flatMap((id, i) => [
      { financeiro_id: id, valor_parcela: valorDoLancamento(i) / 100, data_vencimento: '2027-01-15', pago: false, user_id: a.userId },
      { financeiro_id: id, valor_parcela: 0.01, data_vencimento: '2027-02-15', pago: false, user_id: a.userId },
    ]);
    for (const lote of emLotes(parcelas)) {
      const { error } = await a.db.from('parcelas').insert(lote);
      if (error) throw new Error(`semear parcelas: ${error.message}`);
    }
  }, 120_000);

  afterAll(faxina, 60_000);

  it('traz todos os lançamentos, sem repetir, em id decrescente, com a soma exata', async () => {
    const resposta = await request(app).get('/financeiro').set({ Authorization: `Bearer ${a.token}` });
    expect(resposta.status, JSON.stringify(resposta.body).slice(0, 300)).toBe(200);

    const todos = resposta.body as LancamentoDaResposta[];
    // A ordem da API é id decrescente em toda a lista, não só por página.
    const idsDaResposta = todos.map((f) => f.id);
    expect(idsDaResposta).toEqual([...idsDaResposta].sort((x, y) => y - x));
    expect(new Set(idsDaResposta).size, 'sem lançamento repetido').toBe(idsDaResposta.length);

    const doTeste = todos.filter((f) => f.processo_id === processoId);
    expect(doTeste.map((f) => f.id).sort((x, y) => x - y)).toEqual(lancamentoIds);
    // Duas parcelas em cada: o embed não foi cortado em nenhuma leitura.
    expect(doTeste.every((f) => f.parcelas.length === 2)).toBe(true);
    const soma = somar(doTeste.flatMap((f) => f.parcelas.map((p) => centavos(p.valor_parcela))));
    // 1001 × R$ 100,00 + (0 + 1 + … + 1000) centavos + 1001 × R$ 0,01.
    expect(soma).toBe(LANCAMENTOS * 10_000 + (LANCAMENTOS * (LANCAMENTOS - 1)) / 2 + LANCAMENTOS);
  });
});

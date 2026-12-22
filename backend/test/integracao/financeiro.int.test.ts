import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { app } from '../../src/app';
import { ratearEmCentavos } from '../../src/utils/financeiro';
import { planejarReescalaPagas } from '../../src/utils/planejamentoFinanceiro';
import { adminParaLimpeza, clienteComo, cpfAleatorio, type Sessao } from './helpers';
import { MARCADOR, USUARIA_A, senhaDeTeste } from './usuarias';

// Rotas de financeiro e parcelas, de ponta a ponta pelo app (supertest), como a
// teste-a. Os testes descrevem o comportamento CORRETO: rateio em centavos com
// resíduo na primeira, soma exata, fim de mês ajustado e saldo negativo
// recusado com 400. Vários falham contra o controller atual de propósito.
//
// Rotas (src/routes/financeiroRoutes.ts):
//   POST  /financeiro                       { processo_id, tipo, valor_total, descricao, numero_parcelas }
//   PUT   /financeiro/:id                   { processo_id, tipo, valor_total, descricao, status, numero_parcelas? }
//   PATCH /financeiro/parcelas/:id/status   { pago }
//   PATCH /financeiro/parcelas/:id/editar   { valor_parcela, data_vencimento, recalcular_seguintes? }
//
// Valores sempre comparados em centavos inteiros.

type Parcela = { id: number; centavos: number; vencimento: string; pago: boolean };

const centavos = (reais: number | string) => Math.round(Number(reais) * 100);
const somar = (valores: number[]) => valores.reduce((acc, v) => acc + v, 0);

describe('financeiro: rotas de contrato e parcelas', () => {
  let a: Sessao;
  const ids = { cliente: 0, processo: 0 };
  const financeiros: number[] = [];

  // ── Utilitários HTTP, sempre como a teste-a ────────────────────────────────

  const auth = (token = a.token) => ({ Authorization: `Bearer ${token}` });

  const criarContrato = async (valorTotal: number, numeroParcelas: number, rotulo: string, token = a.token) => {
    const resposta = await request(app).post('/financeiro').set(auth(token)).send({
      processo_id: ids.processo,
      tipo: 'receita',
      valor_total: valorTotal,
      descricao: `${MARCADOR} ${rotulo}`,
      numero_parcelas: numeroParcelas,
    });
    expect(resposta.status, JSON.stringify(resposta.body)).toBe(201);
    financeiros.push(resposta.body.id_financeiro);
    return resposta.body.id_financeiro as number;
  };

  const editarContrato = (id: number, valorTotal: number, numeroParcelas: number, rotulo: string) =>
    request(app).put(`/financeiro/${id}`).set(auth()).send({
      processo_id: ids.processo,
      tipo: 'receita',
      valor_total: valorTotal,
      descricao: `${MARCADOR} ${rotulo}`,
      status: 'pendente',
      numero_parcelas: numeroParcelas,
    });

  const editarParcela = (id: number, body: Record<string, unknown>) =>
    request(app).patch(`/financeiro/parcelas/${id}/editar`).set(auth()).send(body);

  const pagar = async (id: number) => {
    const resposta = await request(app).patch(`/financeiro/parcelas/${id}/status`).set(auth()).send({ pago: true });
    expect(resposta.status, JSON.stringify(resposta.body)).toBe(200);
  };

  // Leitura pelo cliente da própria teste-a (RLS dela), em ordem de criação.
  const parcelasDe = async (financeiroId: number): Promise<Parcela[]> => {
    const { data, error } = await a.db
      .from('parcelas')
      .select('id, valor_parcela, data_vencimento, pago')
      .eq('financeiro_id', financeiroId)
      .order('id');
    if (error) throw new Error(`ler parcelas: ${error.message}`);
    return (data ?? []).map((p) => ({
      id: p.id,
      centavos: centavos(p.valor_parcela),
      vencimento: p.data_vencimento,
      pago: p.pago,
    }));
  };

  // ── Semeadura e limpeza ─────────────────────────────────────────────────────

  beforeAll(async () => {
    a = await clienteComo(USUARIA_A, senhaDeTeste());

    const { data: cliente, error: eCli } = await a.db
      .from('clientes')
      .insert([{ nome: `${MARCADOR} cliente do financeiro`, cpf_cnpj: cpfAleatorio(), user_id: a.userId }])
      .select().single();
    if (eCli) throw new Error(`semear cliente: ${eCli.message}`);
    ids.cliente = cliente.id;

    const { data: processo, error: eProc } = await a.db.rpc('criar_processo_com_devedores', {
      p_cliente_id: ids.cliente,
      p_nome_partes: `${MARCADOR} processo do financeiro`,
    });
    if (eProc) throw new Error(`semear processo: ${eProc.message}`);
    ids.processo = processo.id;
  });

  afterAll(async () => {
    if (financeiros.length) {
      await adminParaLimpeza.from('financeiro').delete().in('id', financeiros).like('descricao', `${MARCADOR}%`);
    }
    if (ids.cliente) {
      await adminParaLimpeza.from('processos').delete().eq('cliente_id', ids.cliente).like('nome_partes', `${MARCADOR}%`);
      await adminParaLimpeza.from('clientes').delete().eq('id', ids.cliente).like('nome', `${MARCADOR}%`);
    }
  });

  // ── 1. Rateio na criação ────────────────────────────────────────────────────

  it('1. criar contrato de R$100,00 em 3: soma exata e resíduo na primeira', async () => {
    // Act
    const id = await criarContrato(100, 3, 'fluxo 1 rateio na criação');

    // Assert
    const parcelas = await parcelasDe(id);
    expect.soft(somar(parcelas.map((p) => p.centavos)), 'soma das parcelas em centavos').toBe(10000);
    expect.soft(parcelas.map((p) => p.centavos), 'parcelas em centavos').toEqual([3334, 3333, 3333]);
  });

  // ── 2. Cascata de datas ─────────────────────────────────────────────────────

  it('2. cascata a partir de 31/01: seguintes em 28/02, 31/03 e 30/04', async () => {
    // Arrange: total divisível, para isolar as datas
    const id = await criarContrato(400, 4, 'fluxo 2 cascata de datas');
    const [primeira] = await parcelasDe(id);

    // Act: muda só a data da primeira e pede a cascata
    const resposta = await editarParcela(primeira.id, {
      valor_parcela: primeira.centavos / 100,
      data_vencimento: '2026-01-31',
      recalcular_seguintes: true,
    });

    // Assert
    expect(resposta.status, JSON.stringify(resposta.body)).toBe(200);
    const parcelas = await parcelasDe(id);
    expect(parcelas.map((p) => p.vencimento)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
  });

  // ── 3. Recriação das não pagas ──────────────────────────────────────────────

  it('3. mudar o número de parcelas com uma paga: saldo exato e vencimentos a partir da paga', async () => {
    // Arrange: 3 parcelas de R$100,00; a primeira vence em 31/01 e é paga
    const id = await criarContrato(100, 3, 'fluxo 3 recriação');
    const [primeira] = await parcelasDe(id);
    const ajuste = await editarParcela(primeira.id, {
      valor_parcela: primeira.centavos / 100,
      data_vencimento: '2026-01-31',
    });
    expect(ajuste.status, JSON.stringify(ajuste.body)).toBe(200);
    await pagar(primeira.id);

    // Act: passa para 4 parcelas (1 paga + 3 novas)
    const resposta = await editarContrato(id, 100, 4, 'fluxo 3 recriação');

    // Assert
    expect(resposta.status, JSON.stringify(resposta.body)).toBe(200);
    const parcelas = await parcelasDe(id);
    const pagas = parcelas.filter((p) => p.pago);
    const abertas = parcelas.filter((p) => !p.pago);
    const saldo = 10000 - somar(pagas.map((p) => p.centavos));

    expect(abertas).toHaveLength(3);
    expect.soft(somar(abertas.map((p) => p.centavos)), 'soma das abertas = saldo').toBe(saldo);
    expect.soft(abertas.map((p) => p.centavos), 'abertas em centavos').toEqual(ratearEmCentavos(saldo, 3));
    expect.soft(abertas.every((p) => p.centavos >= 0), 'nenhuma aberta negativa').toBe(true);
    expect.soft(abertas.map((p) => p.vencimento), 'vencimentos das abertas')
      .toEqual(['2026-02-28', '2026-03-31', '2026-04-30']);
  });

  // ── 4. Reequilíbrio ─────────────────────────────────────────────────────────

  it('4. editar o valor de uma aberta: as outras abertas somam exatamente o saldo', async () => {
    // Arrange: 4 x R$25,00, a primeira paga
    const id = await criarContrato(100, 4, 'fluxo 4 reequilíbrio');
    const [primeira, segunda] = await parcelasDe(id);
    await pagar(primeira.id);

    // Act: a segunda passa a R$25,01; sobram R$49,99 para duas parcelas
    const resposta = await editarParcela(segunda.id, {
      valor_parcela: 25.01,
      data_vencimento: segunda.vencimento,
    });

    // Assert
    expect(resposta.status, JSON.stringify(resposta.body)).toBe(200);
    const parcelas = await parcelasDe(id);
    const pagas = parcelas.filter((p) => p.pago);
    const editada = parcelas.find((p) => p.id === segunda.id)!;
    const outrasAbertas = parcelas.filter((p) => !p.pago && p.id !== segunda.id);
    const saldo = 10000 - somar(pagas.map((p) => p.centavos)) - editada.centavos;

    expect(editada.centavos).toBe(2501);
    expect.soft(somar(outrasAbertas.map((p) => p.centavos)), 'soma das outras abertas = saldo').toBe(saldo);
    expect.soft(outrasAbertas.map((p) => p.centavos), 'outras abertas em centavos').toEqual(ratearEmCentavos(saldo, 2));
    expect.soft(outrasAbertas.every((p) => p.centavos >= 0), 'nenhuma negativa').toBe(true);
    expect.soft(somar(parcelas.map((p) => p.centavos)), 'contrato inteiro soma o total').toBe(10000);
  });

  // ── 5. Saldo negativo ───────────────────────────────────────────────────────

  it('5. editar uma parcela para mais que o contrato: 400 e nada gravado', async () => {
    // Arrange: 3 parcelas de R$100,00, nada pago
    const id = await criarContrato(100, 3, 'fluxo 5 saldo negativo');
    const antes = await parcelasDe(id);

    // Act: a primeira passa a R$150,00, deixando -R$50,00 para as outras
    const resposta = await editarParcela(antes[0].id, {
      valor_parcela: 150,
      data_vencimento: antes[0].vencimento,
    });

    // Assert
    expect.soft(resposta.status, 'status HTTP').toBe(400);
    expect.soft(resposta.body, 'corpo da resposta').toEqual({ erro: 'O novo valor da parcela deixa o contrato negativo' });
    const depois = await parcelasDe(id);
    expect.soft(depois.filter((p) => p.centavos < 0).map((p) => p.centavos), 'parcelas negativas gravadas').toEqual([]);
    expect.soft(depois, 'parcelas inalteradas').toEqual(antes);
  });

  // ── 6. Reescala de contrato quitado ─────────────────────────────────────────

  it('6. mudar o total de um contrato todo pago: reescala proporcional e soma exata', async () => {
    // Arrange: 3 parcelas de R$100,00, todas pagas
    const id = await criarContrato(100, 3, 'fluxo 6 reescala');
    for (const p of await parcelasDe(id)) await pagar(p.id);
    const pagasAntes = await parcelasDe(id);

    // Act: total passa a R$200,00, mesmo número de parcelas
    const resposta = await editarContrato(id, 200, 3, 'fluxo 6 reescala');

    // Assert
    expect(resposta.status, JSON.stringify(resposta.body)).toBe(200);
    const parcelas = await parcelasDe(id);
    expect(parcelas.every((p) => p.pago)).toBe(true);
    expect.soft(somar(parcelas.map((p) => p.centavos)), 'soma das pagas = novo total').toBe(20000);
    expect.soft(parcelas.map((p) => p.centavos), 'reescala proporcional aos valores pagos')
      .toEqual(planejarReescalaPagas(pagasAntes.map((p) => p.centavos), 20000));
  });

  // ── 7. "Hoje" em Brasília, não em UTC ───────────────────────────────────────

  it('7. contrato criado às 22:30 de 21/12 em Brasília (já 22/12 em UTC): 1ª parcela em 21/01', async () => {
    // Arrange: só o Date é falso; timers e rede seguem reais. O app roda neste
    // mesmo processo (supertest), então o controller enxerga este relógio.
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-22T01:30:00Z'));
      const { token } = await clienteComo(USUARIA_A, senhaDeTeste()); // login depois de fixar o relógio

      // Act
      const id = await criarContrato(300, 3, 'fluxo 7 hoje em Brasília', token);

      // Assert
      const parcelas = await parcelasDe(id);
      expect(parcelas.map((p) => p.vencimento)).toEqual(['2027-01-21', '2027-02-21', '2027-03-21']);
    } finally {
      vi.useRealTimers();
    }
  });
});

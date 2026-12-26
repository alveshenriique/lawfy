import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../../src/app';
import { adminParaLimpeza, clienteComo, cpfAleatorio, type Sessao } from './helpers';
import { MARCADOR, USUARIA_A, senhaDeTeste } from './usuarias';

// Datas de parcela na escrita: estritamente 'AAAA-MM-DD', com o ano de 1900 a 2100.
// O input de data do navegador deixa digitar ano de 5 ou 6 dígitos, e o
// Postgres grava ('20266-01-10'); isso derrubou o dashboard. As rotas que
// recebem data de parcela recusam com 400 de validação, sem gravar:
//   PATCH /financeiro/parcelas/:id/status   { pago, data_pagamento? }
//   PATCH /financeiro/parcelas/:id/editar   { valor_parcela, data_vencimento, data_pagamento? }
// POST e PUT /financeiro não recebem data: os vencimentos são calculados.
//
// Tudo como a teste-a, pelo app (supertest); a conferência do banco é pelo
// cliente dela (RLS dela). O admin só limpa.

const PROCESSO = `${MARCADOR} processo das datas de parcela`;
const CLIENTE = `${MARCADOR} cliente das datas de parcela`;

// Ano de 4 dígitos fora de 1900 a 2100 também: '0202' é digitar "202" no ano do
// Chrome e sair do campo, e '0000' o Postgres recusa com o erro cru dele.
const INVALIDAS = ['0202-01-10', '0000-01-01', '1899-12-31', '2101-01-01', '20266-01-10', '202612-01-10', '2026-13-01', '2026-04-31', '2027-02-29', '2026-1-05', '10/01/2026', '2026-01-10T00:00:00', 'hoje'];

type EstadoDaParcela = { valor_parcela: number | string; data_vencimento: string; data_pagamento: string | null; pago: boolean };

async function faxina() {
  await adminParaLimpeza.from('processos').delete().eq('nome_partes', PROCESSO);
  await adminParaLimpeza.from('clientes').delete().eq('nome', CLIENTE);
}

describe('datas de parcela: só AAAA-MM-DD estrito chega ao banco', () => {
  let a: Sessao;
  let aberta = 0;
  let paga = 0;
  const auth = () => ({ Authorization: `Bearer ${a.token}` });

  const estado = async (id: number): Promise<EstadoDaParcela> => {
    const { data, error } = await a.db.from('parcelas').select('valor_parcela, data_vencimento, data_pagamento, pago').eq('id', id).single();
    if (error) throw new Error(`ler parcela: ${error.message}`);
    return data;
  };
  const quitar = (id: number, body: object) => request(app).patch(`/financeiro/parcelas/${id}/status`).set(auth()).send(body);
  const editar = (id: number, body: object) => request(app).patch(`/financeiro/parcelas/${id}/editar`).set(auth()).send(body);
  const campos = (body: { details?: { campo: string; mensagem: string }[] }) => body.details?.map((d) => [d.campo, d.mensagem]);

  beforeAll(async () => {
    await faxina();
    a = await clienteComo(USUARIA_A, senhaDeTeste());

    const { data: cliente, error: eCli } = await a.db
      .from('clientes').insert([{ nome: CLIENTE, cpf_cnpj: cpfAleatorio(), user_id: a.userId }]).select().single();
    if (eCli) throw new Error(`semear cliente: ${eCli.message}`);
    const { data: processo, error: eProc } = await a.db.rpc('criar_processo_com_devedores', { p_cliente_id: cliente.id, p_nome_partes: PROCESSO });
    if (eProc) throw new Error(`semear processo: ${eProc.message}`);

    const contrato = await request(app).post('/financeiro').set(auth()).send({
      processo_id: processo.id, tipo: 'receita', valor_total: 200, descricao: `${MARCADOR} datas de parcela`, numero_parcelas: 2,
    });
    expect(contrato.status, JSON.stringify(contrato.body)).toBe(201);
    const { data: parcelas, error: eParc } = await a.db.from('parcelas').select('id').eq('financeiro_id', contrato.body.id_financeiro).order('id');
    if (eParc) throw new Error(`ler parcelas: ${eParc.message}`);
    [aberta, paga] = parcelas.map((p) => p.id);
  });

  afterAll(faxina);

  describe('PATCH /status (quitar)', () => {
    it.each(INVALIDAS)('recusa data_pagamento %j com 400 e não quita', async (data) => {
      const antes = await estado(paga);
      const resposta = await quitar(paga, { pago: true, data_pagamento: data });

      expect(resposta.status).toBe(400);
      expect(campos(resposta.body)).toEqual([['data_pagamento', 'Data de pagamento inválida, use AAAA-MM-DD, com o ano de 1900 a 2100']]);
      expect(await estado(paga)).toEqual(antes);
    });

    it('data válida quita com ela', async () => {
      const resposta = await quitar(paga, { pago: true, data_pagamento: '2026-12-20' });

      expect(resposta.status, JSON.stringify(resposta.body)).toBe(200);
      expect(await estado(paga)).toMatchObject({ pago: true, data_pagamento: '2026-12-20' });
    });
  });

  describe('PATCH /editar', () => {
    // A paga é quitada aqui também: o bloco não depende da ordem dos testes do /status.
    beforeAll(async () => {
      const resposta = await quitar(paga, { pago: true, data_pagamento: '2026-12-20' });
      expect(resposta.status, JSON.stringify(resposta.body)).toBe(200);
    });

    it.each(INVALIDAS)('recusa data_vencimento %j com 400 e não grava', async (data) => {
      const antes = await estado(aberta);
      const resposta = await editar(aberta, { valor_parcela: Number(antes.valor_parcela), data_vencimento: data, data_pagamento: '' });

      expect(resposta.status).toBe(400);
      expect(campos(resposta.body)).toEqual([['data_vencimento', 'Data de vencimento inválida, use AAAA-MM-DD, com o ano de 1900 a 2100']]);
      expect(await estado(aberta)).toEqual(antes);
    });

    it('as pontas da faixa de ano gravam: 1900-01-01 e 2100-12-31', async () => {
      for (const data of ['1900-01-01', '2100-12-31']) {
        const antes = await estado(aberta);
        const resposta = await editar(aberta, { valor_parcela: Number(antes.valor_parcela), data_vencimento: data, data_pagamento: '' });

        expect(resposta.status, JSON.stringify(resposta.body)).toBe(200);
        expect((await estado(aberta)).data_vencimento).toBe(data);
      }
    });

    it('a aberta com o data_pagamento vazio do formulário e vencimento válido passa', async () => {
      const antes = await estado(aberta);
      const resposta = await editar(aberta, { valor_parcela: Number(antes.valor_parcela), data_vencimento: '2027-05-31', data_pagamento: '' });

      expect(resposta.status, JSON.stringify(resposta.body)).toBe(200);
      expect(await estado(aberta)).toMatchObject({ data_vencimento: '2027-05-31', data_pagamento: null, pago: false });
    });

    it.each(INVALIDAS)('recusa data_pagamento %j da paga com 400 e não grava', async (data) => {
      const antes = await estado(paga);
      const resposta = await editar(paga, {
        valor_parcela: Number(antes.valor_parcela), data_vencimento: antes.data_vencimento, data_pagamento: data,
      });

      expect(resposta.status).toBe(400);
      expect(campos(resposta.body)).toEqual([['data_pagamento', 'Data de pagamento inválida, use AAAA-MM-DD, com o ano de 1900 a 2100']]);
      expect(await estado(paga)).toEqual(antes);
    });

    it('a paga com o data_pagamento vazio: 400 claro, a data dela fica', async () => {
      const antes = await estado(paga);
      const resposta = await editar(paga, { valor_parcela: Number(antes.valor_parcela), data_vencimento: antes.data_vencimento, data_pagamento: '' });

      expect(resposta.status).toBe(400);
      expect(resposta.body).toEqual({ erro: 'Informe a data de pagamento da parcela paga' });
      expect(await estado(paga)).toEqual(antes);
    });

    it('a paga com data válida troca a data de pagamento', async () => {
      const antes = await estado(paga);
      const resposta = await editar(paga, { valor_parcela: Number(antes.valor_parcela), data_vencimento: antes.data_vencimento, data_pagamento: '2028-02-29' });

      expect(resposta.status, JSON.stringify(resposta.body)).toBe(200);
      expect(await estado(paga)).toEqual({ ...antes, data_pagamento: '2028-02-29' });
    });
  });
});

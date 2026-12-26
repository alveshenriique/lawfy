import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../../src/app';
import { adminParaLimpeza, clienteComo, type Sessao } from './helpers';
import { MARCADOR, USUARIA_A, senhaDeTeste } from './usuarias';

// Datas de compromisso na escrita, com a mesma regra das parcelas (dataSchema):
// 'AAAA-MM-DD' estrito, com o ano de 1900 a 2100. Antes só o formato era
// conferido: '0202-01-10' (digitar "202" no ano do Chrome e sair) gravava, e
// '0000-01-01' voltava com o erro cru do Postgres. Agora as duas são 400 de
// validação, sem gravar, no criar (POST) e no editar (PATCH). O período da
// leitura de compromissos segue a mesma regra.
//
// Tudo como a teste-a, pelo app (supertest); a conferência do banco é pelo
// cliente dela (RLS dela). O admin só limpa.

const PREFIXO = `${MARCADOR} datas de compromisso`;
const MENSAGEM = 'Data inválida, use AAAA-MM-DD, com o ano de 1900 a 2100';
const INVALIDAS = ['0202-01-10', '0000-01-01', '1899-12-31', '2101-01-01', '20266-01-10', '2026-13-01', '2027-02-29', '10/01/2026', 'amanhã'];

async function faxina() {
  await adminParaLimpeza.from('compromisso').delete().like('titulo', `${PREFIXO}%`);
}

describe('datas de compromisso: só AAAA-MM-DD estrito, de 1900 a 2100, chega ao banco', () => {
  let a: Sessao;
  let existente = '';
  const auth = () => ({ Authorization: `Bearer ${a.token}` });
  const criar = (corpo: object) => request(app).post('/compromissos').set(auth()).send({ tipo: 'reuniao', ...corpo });
  const editar = (id: string, corpo: object) => request(app).patch(`/compromissos/${id}`).set(auth()).send(corpo);
  const ler = (url: string) => request(app).get(url).set(auth());
  const campos = (body: { details?: { campo: string; mensagem: string }[] }) => body.details?.map((d) => [d.campo, d.mensagem]);

  const porTitulo = async (titulo: string) => {
    const { data, error } = await a.db.from('compromisso').select('id, data').eq('titulo', titulo);
    if (error) throw new Error(`ler compromisso: ${error.message}`);
    return data;
  };
  const dataDe = async (id: string) => {
    const { data, error } = await a.db.from('compromisso').select('data').eq('id', id).single();
    if (error) throw new Error(`ler compromisso: ${error.message}`);
    return data.data as string;
  };

  beforeAll(async () => {
    await faxina();
    a = await clienteComo(USUARIA_A, senhaDeTeste());
    const r = await criar({ titulo: `${PREFIXO} existente`, data: '2031-05-20' });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    existente = r.body.id;
  });

  afterAll(faxina);

  describe('POST /compromissos (criar)', () => {
    it.each(INVALIDAS)('recusa a data %j com 400 e não cria', async (data) => {
      const titulo = `${PREFIXO} criar ${data}`;
      const r = await criar({ titulo, data });

      expect(r.status).toBe(400);
      expect(campos(r.body)).toEqual([['data', MENSAGEM]]);
      expect(await porTitulo(titulo)).toEqual([]);
    });

    it.each(['1900-01-01', '2100-12-31', '2028-02-29'])('a data %s cria', async (data) => {
      const titulo = `${PREFIXO} criar ok ${data}`;
      const r = await criar({ titulo, data });

      expect(r.status, JSON.stringify(r.body)).toBe(201);
      expect((await porTitulo(titulo)).map((c) => c.data)).toEqual([data]);
    });
  });

  describe('PATCH /compromissos/:id (editar)', () => {
    it.each(INVALIDAS)('recusa a data %j com 400 e não altera', async (data) => {
      const antes = await dataDe(existente);
      const r = await editar(existente, { data });

      expect(r.status).toBe(400);
      expect(campos(r.body)).toEqual([['data', MENSAGEM]]);
      expect(await dataDe(existente)).toBe(antes);
    });

    it.each(['1900-01-01', '2100-12-31'])('a data %s altera', async (data) => {
      const r = await editar(existente, { data });

      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(await dataDe(existente)).toBe(data);
    });
  });

  describe('período da leitura de compromissos', () => {
    it.each([
      ['/compromissos?inicio=0000-01-01&fim=2031-01-01', 'inicio', 'Data inicial'],
      ['/compromissos?inicio=2100-12-01&fim=2101-01-01', 'fim', 'Data final'],
    ])('%s: 400 de validação, sem erro do banco', async (url, campo, rotulo) => {
      const r = await ler(url);

      expect(r.status).toBe(400);
      expect(campos(r.body)).toEqual([[campo, `${rotulo} inválida, use AAAA-MM-DD, com o ano de 1900 a 2100`]]);
    });

    it('as pontas da faixa leem', async () => {
      const criado = await criar({ titulo: `${PREFIXO} leitura na ponta`, data: '2100-12-31' });
      expect(criado.status, JSON.stringify(criado.body)).toBe(201);

      const compromissos = await ler('/compromissos?inicio=2100-10-01&fim=2100-12-31');
      expect(compromissos.status, JSON.stringify(compromissos.body)).toBe(200);
      expect(compromissos.body.map((c: { data: string }) => c.data)).toContain('2100-12-31');
    });
  });
});

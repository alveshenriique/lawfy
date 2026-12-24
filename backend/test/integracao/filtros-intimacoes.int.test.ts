import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../../src/app';
import { adminParaLimpeza, clienteComo, type Sessao } from './helpers';
import { MARCADOR, USUARIA_A, USUARIA_B, senhaDeTeste } from './usuarias';

// Filtros de GET /intimacoes (tribunal, período de disponibilização, com ou sem
// prazo) pelo app real, com o token de cada usuária no lawfy-test.
//
// A semeia, pelo próprio JWT, intimações de 2019 em tribunais e datas que
// separam cada filtro, e prazos em algumas delas, de situações diferentes. B
// semeia uma intimação de 2019 com prazo, que nenhum filtro da A pode trazer.
// O ano de 2019 isola as sementes de qualquer outra intimação da A; a faxina do
// globalSetup apaga sobras pelo MARCADOR no nome da OAB.
//
// Os prazos entram direto pelo JWT, sem o motor: o filtro só olha se há prazo,
// e o lawfy-test não tem calendário de 2019 para o POST de prazo.

type Semente = { sigla: string | null; data: string | null; prazos: ('aberto' | 'cumprido' | 'perdido')[] };

const SEMENTES = {
  mg0228: { sigla: 'TJMG', data: '2019-02-28', prazos: [] },
  mg0301: { sigla: 'TJMG', data: '2019-03-01', prazos: ['aberto'] },
  mg0315: { sigla: 'TJMG', data: '2019-03-15', prazos: [] },
  mg0320: { sigla: 'TJMG', data: '2019-03-20', prazos: ['aberto', 'cumprido'] },
  trf0315: { sigla: 'TRF6', data: '2019-03-15', prazos: ['perdido'] },
  trf0331: { sigla: 'TRF6', data: '2019-03-31', prazos: [] },
  trf0401: { sigla: 'TRF6', data: '2019-04-01', prazos: ['aberto'] },
  trt0310: { sigla: 'TRT3', data: '2019-03-10', prazos: [] },
  mgSemData: { sigla: 'TJMG', data: null, prazos: [] },
} satisfies Record<string, Semente>;

type Chave = keyof typeof SEMENTES;

const ANO = 'inicio=2019-01-01&fim=2019-12-31';

describe('GET /intimacoes: filtros', () => {
  let a: Sessao;
  let b: Sessao;
  const oabs: string[] = [];
  const id = {} as Record<Chave, string>;
  let idDaB = '';

  const como = (s: Sessao) => ({
    get: (url: string) => request(app).get(url).set('Authorization', `Bearer ${s.token}`),
  });

  const idsDa = (resposta: request.Response) => resposta.body.dados.map((i: { id: string }) => i.id);

  // A ordem da caixa: disponibilização mais recente primeiro, sem data por
  // último, e o id no empate.
  const naOrdemDaCaixa = (...chaves: Chave[]) => [...chaves]
    .sort((x, y) => {
      const dx = SEMENTES[x].data;
      const dy = SEMENTES[y].data;
      if (dx !== dy) return dx === null ? 1 : dy === null ? -1 : dy.localeCompare(dx);
      return id[x].localeCompare(id[y]);
    })
    .map((c) => id[c]);

  beforeAll(async () => {
    const senha = senhaDeTeste();
    a = await clienteComo(USUARIA_A, senha);
    b = await clienteComo(USUARIA_B, senha);

    const cadastrarOab = async (s: Sessao, numero: string) => {
      const { data, error } = await s.db.from('oab_monitorada')
        .insert([{ nome: `${MARCADOR} OAB dos filtros`, numero_oab: numero, uf_oab: 'MG' }])
        .select('id').single();
      if (error) throw new Error(`semear OAB ${numero}: ${error.message}`);
      oabs.push(data.id);
      return data.id as string;
    };

    const gravar = async (s: Sessao, oabId: string, nome: string, semente: Semente) => {
      const { data, error } = await s.db.from('intimacao')
        .insert([{
          oab_id: oabId, hash: `${MARCADOR} filtro ${nome}`,
          sigla_tribunal: semente.sigla, data_disponibilizacao: semente.data,
        }])
        .select('id').single();
      if (error) throw new Error(`semear intimação ${nome}: ${error.message}`);
      for (const status of semente.prazos) {
        const { error: ePrazo } = await s.db.from('prazo').insert([{
          intimacao_id: data.id, descricao: `${MARCADOR} prazo do filtro`, dias: 5,
          data_inicio: '2019-04-02', data_fim: '2019-04-08', status,
        }]);
        if (ePrazo) throw new Error(`semear prazo de ${nome}: ${ePrazo.message}`);
      }
      return data.id as string;
    };

    const oabA = await cadastrarOab(a, '999021');
    for (const [chave, semente] of Object.entries(SEMENTES) as [Chave, Semente][]) {
      id[chave] = await gravar(a, oabA, chave, semente);
    }
    const oabB = await cadastrarOab(b, '999022');
    idDaB = await gravar(b, oabB, 'da B', { sigla: 'TJMG', data: '2019-03-15', prazos: ['aberto'] });
  });

  afterAll(async () => {
    // A OAB leva intimações e prazos em cascata.
    if (oabs.length) await adminParaLimpeza.from('oab_monitorada').delete().in('id', oabs);
  });

  describe('por tribunal', () => {
    it('TJMG traz só as do TJMG, na ordem da caixa', async () => {
      const resposta = await como(a).get(`/intimacoes?tribunal=TJMG&${ANO}`);

      expect(resposta.status).toBe(200);
      expect(idsDa(resposta)).toEqual(naOrdemDaCaixa('mg0228', 'mg0301', 'mg0315', 'mg0320'));
      expect(resposta.body.temMais).toBe(false);
    });

    it('TRF6 traz só as do TRF6', async () => {
      const resposta = await como(a).get(`/intimacoes?tribunal=TRF6&${ANO}`);

      expect(resposta.status).toBe(200);
      expect(idsDa(resposta)).toEqual(naOrdemDaCaixa('trf0315', 'trf0331', 'trf0401'));
    });

    it('sem período, a intimação sem data também entra, por último', async () => {
      const resposta = await como(a).get('/intimacoes?tribunal=TJMG&porPagina=100');

      expect(resposta.status).toBe(200);
      const dados = resposta.body.dados as { id: string; sigla_tribunal: string }[];
      expect(dados.every((i) => i.sigla_tribunal === 'TJMG')).toBe(true);
      expect(dados.at(-1)?.id).toBe(id.mgSemData);
      expect(dados.map((i) => i.id)).not.toContain(id.trt0310);
    });
  });

  describe('por período de disponibilização', () => {
    it('inclui as duas pontas e deixa de fora o dia antes e o dia depois', async () => {
      const resposta = await como(a).get('/intimacoes?inicio=2019-03-01&fim=2019-03-31');

      expect(resposta.status).toBe(200);
      expect(idsDa(resposta)).toEqual(
        naOrdemDaCaixa('mg0301', 'trt0310', 'mg0315', 'trf0315', 'mg0320', 'trf0331'),
      );
    });

    it('início sozinho: dali em diante, sem as sem data', async () => {
      const resposta = await como(a).get('/intimacoes?inicio=2019-03-31&porPagina=100');

      expect(resposta.status).toBe(200);
      const dados = resposta.body.dados as { id: string; data_disponibilizacao: string | null }[];
      expect(dados.map((i) => i.id)).toEqual(expect.arrayContaining([id.trf0331, id.trf0401]));
      expect(dados.map((i) => i.id)).not.toContain(id.mg0320);
      expect(dados.map((i) => i.id)).not.toContain(id.mgSemData);
      expect(dados.every((i) => i.data_disponibilizacao !== null && i.data_disponibilizacao >= '2019-03-31')).toBe(true);
    });

    it('fim sozinho: até o dia, inclusive', async () => {
      const resposta = await como(a).get('/intimacoes?fim=2019-03-01&porPagina=100');

      expect(resposta.status).toBe(200);
      const dados = resposta.body.dados as { id: string; data_disponibilizacao: string | null }[];
      expect(dados.map((i) => i.id)).toEqual(expect.arrayContaining([id.mg0228, id.mg0301]));
      expect(dados.map((i) => i.id)).not.toContain(id.trt0310);
      expect(dados.every((i) => i.data_disponibilizacao !== null && i.data_disponibilizacao <= '2019-03-01')).toBe(true);
    });

    it('início igual ao fim traz o dia', async () => {
      const resposta = await como(a).get('/intimacoes?inicio=2019-03-15&fim=2019-03-15');

      expect(resposta.status).toBe(200);
      expect(idsDa(resposta)).toEqual(naOrdemDaCaixa('mg0315', 'trf0315'));
    });
  });

  describe('por situação do prazo', () => {
    it('com prazo traz as que têm algum prazo, de qualquer situação, uma vez cada, com todos os prazos', async () => {
      const resposta = await como(a).get(`/intimacoes?prazo=com&${ANO}`);

      expect(resposta.status).toBe(200);
      expect(idsDa(resposta)).toEqual(naOrdemDaCaixa('mg0301', 'mg0320', 'trf0315', 'trf0401'));
      const comDois = resposta.body.dados.find((i: { id: string }) => i.id === id.mg0320);
      expect(comDois.prazos.map((p: { status: string }) => p.status).sort()).toEqual(['aberto', 'cumprido']);
    });

    it('sem prazo traz as que não têm nenhum', async () => {
      const resposta = await como(a).get(`/intimacoes?prazo=sem&${ANO}`);

      expect(resposta.status).toBe(200);
      expect(idsDa(resposta)).toEqual(naOrdemDaCaixa('mg0228', 'mg0315', 'trf0331', 'trt0310'));
      expect(resposta.body.dados.every((i: { prazos: unknown[] }) => i.prazos.length === 0)).toBe(true);
    });

    it('sem prazo e sem período inclui a sem data e nenhuma com prazo', async () => {
      const resposta = await como(a).get('/intimacoes?prazo=sem&porPagina=100');

      expect(resposta.status).toBe(200);
      const recebidos = idsDa(resposta);
      expect(recebidos).toContain(id.mgSemData);
      for (const chave of ['mg0301', 'mg0320', 'trf0315', 'trf0401'] as const) {
        expect(recebidos).not.toContain(id[chave]);
      }
    });
  });

  it('os filtros se combinam', async () => {
    const resposta = await como(a).get('/intimacoes?tribunal=TJMG&prazo=sem&inicio=2019-03-01&fim=2019-03-31');

    expect(resposta.status).toBe(200);
    expect(idsDa(resposta)).toEqual([id.mg0315]);
  });

  describe('paginação com filtro', () => {
    it('as páginas e o temMais são os da lista filtrada', async () => {
      const esperado = naOrdemDaCaixa('mg0301', 'mg0320', 'trf0315', 'trf0401');

      const paginas = await Promise.all([1, 2, 3, 4, 5].map((n) => como(a).get(`/intimacoes?prazo=com&${ANO}&porPagina=1&pagina=${n}`)));

      paginas.forEach((p) => expect(p.status).toBe(200));
      expect(paginas.slice(0, 4).map((p) => idsDa(p))).toEqual(esperado.map((i) => [i]));
      expect(paginas.map((p) => p.body.temMais)).toEqual([true, true, true, false, false]);
      expect(paginas[4].body.dados).toEqual([]);
    });

    it('página que fecha no último filtrado não diz que há mais', async () => {
      const esperado = naOrdemDaCaixa('mg0228', 'mg0315', 'trf0331', 'trt0310');

      const pagina1 = await como(a).get(`/intimacoes?prazo=sem&${ANO}&porPagina=2&pagina=1`);
      const pagina2 = await como(a).get(`/intimacoes?prazo=sem&${ANO}&porPagina=2&pagina=2`);

      expect(idsDa(pagina1)).toEqual(esperado.slice(0, 2));
      expect(pagina1.body.temMais).toBe(true);
      expect(idsDa(pagina2)).toEqual(esperado.slice(2));
      expect(pagina2.body.temMais).toBe(false);
    });
  });

  describe('isolamento', () => {
    it('nenhum filtro da A traz a intimação da B', async () => {
      const respostas = await Promise.all([
        como(a).get(`/intimacoes?tribunal=TJMG&${ANO}`),
        como(a).get(`/intimacoes?prazo=com&${ANO}`),
        como(a).get('/intimacoes?inicio=2019-03-15&fim=2019-03-15'),
      ]);

      respostas.forEach((r) => expect(idsDa(r)).not.toContain(idDaB));
    });

    it('com prazo, a B vê só a dela', async () => {
      const resposta = await como(b).get(`/intimacoes?prazo=com&${ANO}`);

      expect(resposta.status).toBe(200);
      expect(idsDa(resposta)).toEqual([idDaB]);
    });
  });

  it.each([
    { query: 'tribunal=TRT3', caso: 'tribunal fora da lista' },
    { query: 'tribunal=tjmg', caso: 'tribunal em minúsculas' },
    { query: 'tribunal=TJMG&tribunal=TRF6', caso: 'tribunal repetido' },
    { query: 'inicio=2019-02-29', caso: 'dia inexistente' },
    { query: 'inicio=01/03/2019', caso: 'data fora do formato' },
    { query: 'inicio=2019-03-31&fim=2019-03-01', caso: 'início depois do fim' },
    { query: 'prazo=talvez', caso: 'situação do prazo desconhecida' },
  ])('recusa $caso com 400', async ({ query }) => {
    const resposta = await como(a).get(`/intimacoes?${query}`);

    expect(resposta.status).toBe(400);
  });
});

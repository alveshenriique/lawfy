import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { app } from '../../src/app';
import { sincronizarIntimacoes } from '../../src/jobs/sincronizarIntimacoes';
import { calcularPrazo, DIAS_MAXIMOS, janelaDoCalendario, montarNaoUteis, normalizarTribunal } from '../../src/utils/prazo';
import { respostaDjenOab483MG, respostaJson } from '../fixtures/djen';
import { adminParaConferencia, adminParaLimpeza, clienteComo, cpfAleatorio, type Sessao } from './helpers';
import { MARCADOR, USUARIA_A, USUARIA_B, senhaDeTeste } from './usuarias';

// Rotas de intimações e prazos pelo app real (supertest), com o authMiddleware
// validando o token de cada usuária no lawfy-test. Toda chamada às rotas usa o
// token da própria usuária; o admin só roda o job, relê o estado real e limpa.
//
// A semeia a OAB A, o cliente CA e o processo PA com o número da comunicação 1.
// B semeia a OAB B. O job, com o DJEN falso, entrega as comunicações 1 e 0 à
// OAB A, nessa ordem, a mais antiga primeiro, para a ordenação da listagem não
// coincidir com a de inserção; e a comunicação 2 à OAB B. Depois do job, A
// grava uma intimação sem data de disponibilização, uma OAB com UF fora do
// padrão e intimações de vários tribunais.
//
// Essas linhas vão pelo JWT da A, e não pelo admin, por convenção dos
// helpers: adminParaConferencia nunca semeia direto; só roda o job e relê o
// estado. O CLAUDE.md permitiria o service_role para preparar dados; a escolha
// é a convenção, não uma proibição. Depende de a política acesso_via_oab de
// intimacao ser FOR ALL, que deixa a dona da OAB gravar; se um dia a intimação
// só entrar pelo job, esta semeadura precisa mudar.

const OAB_A = '999011';
const OAB_B = '999012';
const fixture = respostaDjenOab483MG();
const NUMERO_PA = '3793802-94.2013.8.13.0024'; // comunicação 1, disponibilizada em 2026-12-03

const fetchFalso = (async (entrada: string | URL | Request) => {
  const url = new URL(entrada instanceof Request ? entrada.url : String(entrada));
  const numero = url.searchParams.get('ufOab') === 'MG' ? url.searchParams.get('numeroOab') : null;
  const items = numero === OAB_A ? [fixture.items[1], fixture.items[0]] : numero === OAB_B ? [fixture.items[2]] : [];
  return respostaJson({ status: 'success', message: 'Sucesso', count: items.length, items });
}) as typeof fetch;

describe('rotas de intimações e prazos', () => {
  let a: Sessao;
  let b: Sessao;
  const ids = {
    oabA: '', oabB: '', oabUfInvalida: '', cliente: 0, intimacao0: '', intimacao1: '', intimacaoB: '',
    intimacaoSemData: '', intimacaoFimDaSemente: '', intimacaoUfInvalida: '', prazoA: '', prazoB: '',
    intimacaoEdicao: '', intimacaoRemocao: '',
  };
  // Intimações do calendário por tribunal (migration 008), por chave 'sigla|data'.
  const porTribunal = new Map<string, string>();

  const como = (s: Sessao) => ({
    get: (url: string) => request(app).get(url).set('Authorization', `Bearer ${s.token}`),
    post: (url: string, corpo: object) => request(app).post(url).set('Authorization', `Bearer ${s.token}`).send(corpo),
    patch: (url: string, corpo: object) => request(app).patch(url).set('Authorization', `Bearer ${s.token}`).send(corpo),
    delete: (url: string) => request(app).delete(url).set('Authorization', `Bearer ${s.token}`),
  });

  const prazosReais = async (intimacaoId: string) => {
    const { data, error } = await adminParaConferencia.from('prazo').select('*').eq('intimacao_id', intimacaoId);
    if (error) throw new Error(`conferir prazos: ${error.message}`);
    return data;
  };

  // O cálculo esperado: o motor com o calendário do tribunal lido pela própria usuária.
  const prazoDoMotor = async (
    s: Sessao, disponibilizacao: string, dias: number, tipo: 'uteis' | 'corridos', sigla: string | null = 'TJMG',
  ) => {
    const janela = janelaDoCalendario(disponibilizacao, dias);
    const { data, error } = await s.db.from('feriado').select('data, abrangencia, tribunal, confirmado')
      .gte('data', janela.inicio).lte('data', janela.fim);
    if (error) throw new Error(`ler feriados: ${error.message}`);
    return calcularPrazo(disponibilizacao, dias, tipo, montarNaoUteis(data, normalizarTribunal(sigla)));
  };

  beforeAll(async () => {
    const senha = senhaDeTeste();
    a = await clienteComo(USUARIA_A, senha);
    b = await clienteComo(USUARIA_B, senha);

    const cadastrarOab = async (s: Sessao, numero: string, uf = 'MG') => {
      const { data, error } = await s.db.from('oab_monitorada')
        .insert([{ nome: `${MARCADOR} OAB das rotas`, numero_oab: numero, uf_oab: uf }])
        .select().single();
      if (error) throw new Error(`semear OAB ${numero}: ${error.message}`);
      return data.id as string;
    };
    ids.oabA = await cadastrarOab(a, OAB_A);
    ids.oabB = await cadastrarOab(b, OAB_B);

    // Cliente e processo da A, para a comunicação 1 casar com um processo.
    const { data: cliente, error: eCliente } = await a.db.from('clientes')
      .insert([{ nome: `${MARCADOR} cliente das rotas`, cpf_cnpj: cpfAleatorio(), user_id: a.userId }])
      .select().single();
    if (eCliente) throw new Error(`semear cliente: ${eCliente.message}`);
    ids.cliente = cliente.id;
    const { error: eProcesso } = await a.db.rpc('criar_processo_com_devedores', {
      p_cliente_id: ids.cliente,
      p_numero_processo: NUMERO_PA,
      p_nome_partes: `${MARCADOR} processo das rotas`,
      p_tipo: 'judicial',
      p_devedor_ids: [],
    });
    if (eProcesso) throw new Error(`semear processo: ${eProcesso.message}`);

    const resumo = await sincronizarIntimacoes(adminParaConferencia, { hoje: '2026-12-15', fetchFn: fetchFalso });
    const falhas = resumo.oabs.filter((r) => [ids.oabA, ids.oabB].includes(r.oabId) && r.erro);
    if (falhas.length) throw new Error(`job de sincronização: ${JSON.stringify(falhas)}`);

    // Cada dona lê as próprias intimações pelo JWT.
    const idDe = async (s: Sessao, oabId: string, hash: string) => {
      const { data, error } = await s.db.from('intimacao').select('id').eq('oab_id', oabId).eq('hash', hash).single();
      if (error) throw new Error(`ler intimação: ${error.message}`);
      return data.id as string;
    };
    ids.intimacao0 = await idDe(a, ids.oabA, fixture.items[0].hash as string);
    ids.intimacao1 = await idDe(a, ids.oabA, fixture.items[1].hash as string);
    ids.intimacaoB = await idDe(b, ids.oabB, fixture.items[2].hash as string);

    // Depois do job, para ele não consultar o DJEN com essas OABs.
    const gravarIntimacao = async (oabId: string, hash: string, dataDisponibilizacao: string | null, sigla: string | null = null) => {
      const { data, error } = await a.db.from('intimacao')
        .insert([{ oab_id: oabId, hash: `${MARCADOR} ${hash}`, data_disponibilizacao: dataDisponibilizacao, sigla_tribunal: sigla }])
        .select('id').single();
      if (error) throw new Error(`semear intimação ${hash}: ${error.message}`);
      return data.id as string;
    };
    ids.intimacaoSemData = await gravarIntimacao(ids.oabA, 'sem data', null);
    ids.intimacaoFimDaSemente = await gravarIntimacao(ids.oabA, 'perto do fim da semente', '2031-10-06');
    ids.oabUfInvalida = await cadastrarOab(a, '999014', 'XX');
    ids.intimacaoUfInvalida = await gravarIntimacao(ids.oabUfInvalida, 'uf inválida', '2026-12-11');
    // Mesmas disponibilizações em tribunais diferentes. 'TRT3', 'Tribunal
    // Qualquer' e 'TRF 6a Regiao' ficam fora do calendário: a lista de siglas é
    // conservadora (normalizarTribunal).
    const pares = [
      ...['TJMG', 'TRF-6'].flatMap((sigla) => ['2026-02-10', '2026-06-01', '2026-08-05'].map((data) => [sigla, data])),
      ...['TRT3', 'Tribunal Qualquer', 'TRF 6a Regiao'].map((sigla) => [sigla, '2026-02-10']),
    ];
    for (const [sigla, data] of pares) {
      porTribunal.set(`${sigla}|${data}`, await gravarIntimacao(ids.oabA, `tribunal ${sigla} ${data}`, data, sigla));
    }
    // Editar e remover prazo, cada um na sua intimação. TRF6 em 01/06/2026:
    // Corpus Christi (04/06) e 05/06 fecham o tribunal.
    ids.intimacaoEdicao = await gravarIntimacao(ids.oabA, 'edição de prazo', '2026-06-01', 'TRF-6');
    ids.intimacaoRemocao = await gravarIntimacao(ids.oabA, 'remoção de prazo', '2026-06-01', 'TJMG');
  });

  afterAll(async () => {
    // A OAB leva intimações e prazos em cascata; o cliente leva o processo.
    const oabs = [ids.oabA, ids.oabB, ids.oabUfInvalida].filter(Boolean);
    if (oabs.length) await adminParaLimpeza.from('oab_monitorada').delete().in('id', oabs);
    if (ids.cliente) await adminParaLimpeza.from('clientes').delete().eq('id', ids.cliente);
  });

  // ── GET /intimacoes ─────────────────────────────────────────────────────────

  describe('GET /intimacoes', () => {
    it('lista só as intimações da usuária, mais recentes primeiro, com o processo vinculado', async () => {
      // Arrange: A tem as comunicações 0 e 1; B tem a 2

      // Act
      const resposta = await como(a).get(`/intimacoes?porPagina=${100}`);

      // Assert
      expect(resposta.status).toBe(200);
      const { dados, temMais } = resposta.body;
      const idsDaA = dados.map((i: { id: string }) => i.id);
      expect(idsDaA).toEqual(expect.arrayContaining([ids.intimacao0, ids.intimacao1]));
      expect(idsDaA).not.toContain(ids.intimacaoB);
      expect(temMais).toBe(false);
      // Datas da mais recente para a mais antiga; a intimação sem data por último.
      const datas = dados.map((i: { data_disponibilizacao: string | null }) => i.data_disponibilizacao);
      const comData = datas.filter((d: string | null) => d !== null);
      expect(datas).toEqual([...[...comData].sort().reverse(), null]);
      expect(idsDaA.indexOf(ids.intimacao0)).toBeLessThan(idsDaA.indexOf(ids.intimacao1));
      expect(idsDaA.at(-1)).toBe(ids.intimacaoSemData);

      const comProcesso = dados.find((i: { id: string }) => i.id === ids.intimacao1);
      expect(comProcesso.processos).toEqual(expect.objectContaining({
        numero_processo: NUMERO_PA,
        clientes: { nome: `${MARCADOR} cliente das rotas` },
      }));
      expect(comProcesso).not.toHaveProperty('raw');
      const semProcesso = dados.find((i: { id: string }) => i.id === ids.intimacao0);
      expect(semProcesso.processos).toBeNull();
      expect(semProcesso.prazos).toEqual([]);
    });

    it('a outra usuária não vê as intimações da dona', async () => {
      // Act
      const resposta = await como(b).get('/intimacoes?porPagina=100');

      // Assert
      expect(resposta.status).toBe(200);
      const idsDaB = resposta.body.dados.map((i: { id: string }) => i.id);
      expect(idsDaB).toContain(ids.intimacaoB);
      expect(idsDaB).not.toContain(ids.intimacao0);
      expect(idsDaB).not.toContain(ids.intimacao1);
    });

    it('pagina a leitura e avisa se há próxima página', async () => {
      // Arrange: a lista inteira, com pelo menos as 2 intimações da A
      const tudo = (await como(a).get('/intimacoes?porPagina=100')).body.dados;
      const ultima = tudo.length;

      // Act
      const pagina1 = await como(a).get('/intimacoes?pagina=1&porPagina=1');
      const pagina2 = await como(a).get('/intimacoes?pagina=2&porPagina=1');
      const paginaFinal = await como(a).get(`/intimacoes?pagina=${ultima}&porPagina=1`);

      // Assert
      expect(pagina1.body).toMatchObject({ pagina: 1, porPagina: 1, temMais: true });
      expect(pagina1.body.dados.map((i: { id: string }) => i.id)).toEqual([tudo[0].id]);
      expect(pagina2.body.dados.map((i: { id: string }) => i.id)).toEqual([tudo[1].id]);
      expect(paginaFinal.body).toMatchObject({ temMais: false, dados: [expect.objectContaining({ id: tudo[ultima - 1].id })] });
    });

    it('página além do fim devolve lista vazia', async () => {
      // Act
      const resposta = await como(a).get('/intimacoes?pagina=1000');

      // Assert
      expect(resposta.status).toBe(200);
      expect(resposta.body).toMatchObject({ dados: [], temMais: false, pagina: 1000 });
    });

    it.each([
      { query: 'pagina=0', caso: 'página zero' },
      { query: 'porPagina=101', caso: 'mais de 100 por página' },
      { query: 'pagina=abc', caso: 'página não numérica' },
    ])('recusa $caso com 400', async ({ query }) => {
      // Act
      const resposta = await como(a).get(`/intimacoes?${query}`);

      // Assert
      expect(resposta.status).toBe(400);
    });

    it('sem token responde 401', async () => {
      expect((await request(app).get('/intimacoes')).status).toBe(401);
    });
  });

  // ── POST /intimacoes/:id/prazo ──────────────────────────────────────────────

  describe('POST /intimacoes/:id/prazo', () => {
    it('a dona cria o prazo com as datas do motor e a contagem em dias úteis por padrão', async () => {
      // Arrange: comunicação 0, disponibilizada em 2026-12-11
      const esperado = await prazoDoMotor(a, '2026-12-11', 15, 'uteis');

      // Act
      const resposta = await como(a).post(`/intimacoes/${ids.intimacao0}/prazo`, {
        dias: 15, descricao: `${MARCADOR} contestação`, responsavel: 'Fulana',
      });

      // Assert
      expect(resposta.status).toBe(201);
      ids.prazoA = resposta.body.id;
      expect(resposta.body).toMatchObject({
        intimacao_id: ids.intimacao0,
        dias: 15,
        tipo_contagem: 'uteis',
        data_inicio: esperado.dataInicio,
        data_fim: esperado.dataVencimento,
        status: 'aberto',
        descricao: `${MARCADOR} contestação`,
        responsavel: 'Fulana',
      });
      expect(resposta.body).toMatchObject({ data_inicio: '2026-12-15', data_fim: '2027-02-04' });
      // TJMG, mas o prazo encosta em 2027, ano sem calendário oficial: preliminar.
      expect(resposta.body).toMatchObject({ tribunal: 'TJMG', calendario_confirmado: false });
      expect(await prazosReais(ids.intimacao0)).toEqual([
        expect.objectContaining({ id: ids.prazoA, tribunal: 'TJMG', calendario_confirmado: false }),
      ]);
    });

    it('conta em dias corridos quando pedido', async () => {
      // Arrange: comunicação 1, disponibilizada em 2026-12-03
      const esperado = await prazoDoMotor(a, '2026-12-03', 10, 'corridos');

      // Act
      const resposta = await como(a).post(`/intimacoes/${ids.intimacao1}/prazo`, { dias: 10, tipoContagem: 'corridos' });

      // Assert: publicação 04/12, sexta; 07/12 e 08/12 fecham o TJMG, início
      // 09/12, quarta; dia 10 em 18/12. Todo em 2026, com calendário oficial.
      expect(resposta.status).toBe(201);
      expect(resposta.body).toMatchObject({
        tipo_contagem: 'corridos',
        data_inicio: esperado.dataInicio,
        data_fim: esperado.dataVencimento,
      });
      expect(resposta.body).toMatchObject({
        data_inicio: '2026-12-09', data_fim: '2026-12-18', tribunal: 'TJMG', calendario_confirmado: true,
      });
    });

    it('intimação sem data de disponibilização responde 400, sem gravar', async () => {
      // Act
      const resposta = await como(a).post(`/intimacoes/${ids.intimacaoSemData}/prazo`, { dias: 5 });

      // Assert
      expect(resposta.status).toBe(400);
      expect(resposta.body.erro).toMatch(/não tem data de disponibilização/);
      expect(await prazosReais(ids.intimacaoSemData)).toEqual([]);
    });

    // Muda de ano junto com o teste de 2031 logo abaixo: os dois dependem de o
    // lawfy-test ter calendário até 2031 e não ter 2032. Cadastrar 2032 lá
    // exige atualizar os dois, senão o de 2031 para de proteger sem avisar.
    it('recusa com 503 o prazo que vence num ano sem calendário cadastrado, sem gravar', async () => {
      // Arrange: 2000 dias úteis a partir de 2026 vencem depois de 2031, o fim da semente

      // Act
      const resposta = await como(a).post(`/intimacoes/${ids.intimacao0}/prazo`, { dias: 2000 });

      // Assert
      expect(resposta.status).toBe(503);
      expect(resposta.body.erro).toMatch(/^Calendário de 2032 não cadastrado/);
      expect(await prazosReais(ids.intimacao0)).toEqual([expect.objectContaining({ id: ids.prazoA })]);
    });

    // Muda de ano junto com o teste do 503 logo acima. Só protege a conferência
    // até o vencimento enquanto 2032 não estiver cadastrado no lawfy-test:
    // cadastrar 2032 lá exige atualizar os dois.
    it('perto do fim da semente, o prazo que vence em 2031 é criado mesmo com a janela chegando a 2032', async () => {
      // Arrange: a semente vai até 2031; a janela de leitura de 15 dias a partir
      // de 2031-10-06 vai até 2032-12-31, mas o vencimento fica em 2031
      const esperado = await prazoDoMotor(a, '2031-10-06', 15, 'uteis');
      expect(janelaDoCalendario('2031-10-06', 15).fim).toBe('2032-12-31');

      // Act
      const resposta = await como(a).post(`/intimacoes/${ids.intimacaoFimDaSemente}/prazo`, { dias: 15 });

      // Assert
      expect(resposta.status).toBe(201);
      expect(resposta.body).toMatchObject({ data_inicio: esperado.dataInicio, data_fim: esperado.dataVencimento });
      expect(resposta.body.data_fim.slice(0, 4)).toBe('2031');
    });

    it('UF da OAB fora do padrão não impede o prazo: o cálculo é pelo tribunal', async () => {
      // Act: OAB com UF 'XX', intimação sem sigla de tribunal
      const resposta = await como(a).post(`/intimacoes/${ids.intimacaoUfInvalida}/prazo`, { dias: 15 });

      // Assert: mesma disponibilização da comunicação 0, mesmas datas; sem
      // tribunal, só com o nacional e preliminar
      expect(resposta.status).toBe(201);
      expect(resposta.body).toMatchObject({
        data_inicio: '2026-12-15', data_fim: '2027-02-04', tribunal: null, calendario_confirmado: false,
      });
      expect(await prazosReais(ids.intimacaoUfInvalida)).toHaveLength(1);
    });

    // ── Calendário forense por tribunal (migration 008) ──
    it.each([
      { data: '2026-06-01', tjmg: '2026-06-09', trf6: '2026-06-11', caso: 'Corpus Christi (04/06) fecha só o TRF6' },
      { data: '2026-08-05', tjmg: '2026-08-13', trf6: '2026-08-17', caso: '11/08 fecha só o TRF6' },
      { data: '2026-02-10', tjmg: '2026-02-23', trf6: '2026-02-23', caso: 'Cinzas (18/02) fecha os dois' },
    ])('TJMG e TRF6, 5 dias úteis a partir de $data: $caso', async ({ data, tjmg, trf6 }) => {
      // Act
      const noTjmg = await como(a).post(`/intimacoes/${porTribunal.get(`TJMG|${data}`)}/prazo`, { dias: 5 });
      const noTrf6 = await como(a).post(`/intimacoes/${porTribunal.get(`TRF-6|${data}`)}/prazo`, { dias: 5 });

      // Assert: todo em 2026, com o calendário oficial de cada um
      expect(noTjmg.status).toBe(201);
      expect(noTrf6.status).toBe(201);
      expect(noTjmg.body).toMatchObject({ data_fim: tjmg, tribunal: 'TJMG', calendario_confirmado: true });
      expect(noTrf6.body).toMatchObject({ data_fim: trf6, tribunal: 'TRF6', calendario_confirmado: true });
      expect(noTjmg.body.data_fim).toBe((await prazoDoMotor(a, data, 5, 'uteis', 'TJMG')).dataVencimento);
      expect(noTrf6.body.data_fim).toBe((await prazoDoMotor(a, data, 5, 'uteis', 'TRF6')).dataVencimento);
      expect(await prazosReais(porTribunal.get(`TRF-6|${data}`)!)).toEqual([
        expect.objectContaining({ id: noTrf6.body.id, tribunal: 'TRF6', calendario_confirmado: true }),
      ]);
    });

    it.each(['TRT3', 'Tribunal Qualquer', 'TRF 6a Regiao'])('sigla %j fora do calendário: conta só com o nacional, preliminar, com aviso no log', async (sigla) => {
      // Arrange: 10/02/2026, Carnaval e Cinzas no meio; só com o nacional, 16, 17 e 18/02 contam
      const intimacaoId = porTribunal.get(`${sigla}|2026-02-10`)!;
      const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {});

      // Act
      const resposta = await como(a).post(`/intimacoes/${intimacaoId}/prazo`, { dias: 5 });
      const avisos = aviso.mock.calls.map(([mensagem]) => String(mensagem));
      aviso.mockRestore();

      // Assert: o log leva a sigla crua, para saber o que o DJEN manda
      expect(avisos).toContainEqual(expect.stringContaining(`siglaTribunal sem calendário forense: ${JSON.stringify(sigla)}`));

      // Assert: vence antes do TJMG (23/02), o lado seguro, e grava tribunal nulo
      expect(resposta.status).toBe(201);
      expect(resposta.body).toMatchObject({ data_fim: '2026-02-18', tribunal: null, calendario_confirmado: false });
      expect(resposta.body.data_fim < '2026-02-23').toBe(true);
      expect(await prazosReais(intimacaoId)).toEqual([
        expect.objectContaining({ tribunal: null, calendario_confirmado: false }),
      ]);
    });

    it('a outra usuária recebe 404 na intimação da dona e nada é gravado', async () => {
      // Act
      const resposta = await como(b).post(`/intimacoes/${ids.intimacao0}/prazo`, { dias: 5 });

      // Assert
      expect(resposta.status).toBe(404);
      expect(await prazosReais(ids.intimacao0)).toEqual([expect.objectContaining({ id: ids.prazoA })]);
    });

    it('a outra usuária cria prazo na própria intimação', async () => {
      // Act
      const resposta = await como(b).post(`/intimacoes/${ids.intimacaoB}/prazo`, { dias: 5 });

      // Assert
      expect(resposta.status).toBe(201);
      ids.prazoB = resposta.body.id;
    });

    it.each([
      { corpo: {}, caso: 'sem dias' },
      { corpo: { dias: 0 }, caso: 'zero dias' },
      { corpo: { dias: 2.5 }, caso: 'dias fracionário' },
      { corpo: { dias: '15' }, caso: 'dias como texto' },
      { corpo: { dias: DIAS_MAXIMOS + 1 }, caso: 'acima do teto' },
      { corpo: { dias: 5, tipoContagem: 'semanas' }, caso: 'tipo de contagem desconhecido' },
    ])('recusa $caso com 400, sem gravar', async ({ corpo }) => {
      // Act
      const resposta = await como(a).post(`/intimacoes/${ids.intimacao0}/prazo`, corpo);

      // Assert
      expect(resposta.status).toBe(400);
      expect(await prazosReais(ids.intimacao0)).toHaveLength(1);
    });

    it('recusa id que não é uuid com 400', async () => {
      expect((await como(a).post('/intimacoes/abc/prazo', { dias: 5 })).status).toBe(400);
    });

    it('intimação inexistente responde 404', async () => {
      expect((await como(a).post('/intimacoes/00000000-0000-4000-8000-000000000000/prazo', { dias: 5 })).status).toBe(404);
    });

    it('o prazo aparece na intimação da listagem', async () => {
      // Act
      const { body } = await como(a).get('/intimacoes?porPagina=100');

      // Assert
      const intimacao = body.dados.find((i: { id: string }) => i.id === ids.intimacao0);
      expect(intimacao.prazos).toEqual([expect.objectContaining({ id: ids.prazoA, status: 'aberto', calendario_confirmado: false })]);
    });
  });

  // ── GET /prazos ─────────────────────────────────────────────────────────────

  describe('GET /prazos', () => {
    it('lista só os prazos da usuária, por vencimento, com a intimação e o processo', async () => {
      // Act
      const resposta = await como(a).get('/prazos?porPagina=100');

      // Assert
      expect(resposta.status).toBe(200);
      const { dados, temMais } = resposta.body;
      const idsDaA = dados.map((p: { id: string }) => p.id);
      expect(idsDaA).toContain(ids.prazoA);
      expect(idsDaA).not.toContain(ids.prazoB);
      expect(temMais).toBe(false);
      const vencimentos = dados.map((p: { data_fim: string }) => p.data_fim);
      expect(vencimentos).toEqual([...vencimentos].sort());

      const daIntimacao1 = dados.find((p: { intimacao_id: string }) => p.intimacao_id === ids.intimacao1);
      expect(daIntimacao1.calendario_confirmado).toBe(true);
      expect(daIntimacao1.intimacao).toMatchObject({
        id: ids.intimacao1,
        data_disponibilizacao: '2026-12-03',
        processos: { numero_processo: NUMERO_PA, clientes: { nome: `${MARCADOR} cliente das rotas` } },
      });
    });

    it('a outra usuária vê só o próprio prazo', async () => {
      // Act
      const resposta = await como(b).get('/prazos?porPagina=100');

      // Assert
      const idsDaB = resposta.body.dados.map((p: { id: string }) => p.id);
      expect(idsDaB).toContain(ids.prazoB);
      expect(idsDaB).not.toContain(ids.prazoA);
    });

    it('filtra por status', async () => {
      // Act
      const abertos = await como(a).get('/prazos?status=aberto&porPagina=100');
      const cumpridos = await como(a).get('/prazos?status=cumprido&porPagina=100');

      // Assert
      expect(abertos.body.dados.map((p: { id: string }) => p.id)).toContain(ids.prazoA);
      expect(cumpridos.body.dados.map((p: { id: string }) => p.id)).not.toContain(ids.prazoA);
      expect(abertos.body.dados.every((p: { status: string }) => p.status === 'aberto')).toBe(true);
    });

    it('recusa status desconhecido com 400', async () => {
      expect((await como(a).get('/prazos?status=suspenso')).status).toBe(400);
    });

    it('página além do fim devolve lista vazia', async () => {
      // Act
      const resposta = await como(a).get('/prazos?pagina=1000');

      // Assert
      expect(resposta.status).toBe(200);
      expect(resposta.body).toMatchObject({ dados: [], temMais: false });
    });
  });

  // ── PATCH /prazos/:id ───────────────────────────────────────────────────────

  describe('PATCH /prazos/:id', () => {
    it('a outra usuária recebe 404 e o prazo da dona não muda', async () => {
      // Act
      const resposta = await como(b).patch(`/prazos/${ids.prazoA}`, { status: 'perdido' });

      // Assert
      expect(resposta.status).toBe(404);
      expect(await prazosReais(ids.intimacao0)).toEqual([expect.objectContaining({ id: ids.prazoA, status: 'aberto' })]);
    });

    it('a dona marca o prazo como cumprido', async () => {
      // Act
      const resposta = await como(a).patch(`/prazos/${ids.prazoA}`, { status: 'cumprido' });

      // Assert
      expect(resposta.status).toBe(200);
      expect(resposta.body).toMatchObject({ id: ids.prazoA, status: 'cumprido' });
      expect(await prazosReais(ids.intimacao0)).toEqual([expect.objectContaining({ id: ids.prazoA, status: 'cumprido' })]);
      const cumpridos = await como(a).get('/prazos?status=cumprido&porPagina=100');
      expect(cumpridos.body.dados.map((p: { id: string }) => p.id)).toContain(ids.prazoA);
    });

    it.each([
      { corpo: { status: 'suspenso' }, caso: 'status desconhecido' },
      { corpo: {}, caso: 'sem status' },
    ])('recusa $caso com 400', async ({ corpo }) => {
      // Act
      const resposta = await como(a).patch(`/prazos/${ids.prazoA}`, corpo);

      // Assert
      expect(resposta.status).toBe(400);
      expect(await prazosReais(ids.intimacao0)).toEqual([expect.objectContaining({ status: 'cumprido' })]);
    });

    it('recusa id que não é uuid com 400', async () => {
      expect((await como(a).patch('/prazos/abc', { status: 'aberto' })).status).toBe(400);
    });
  });
  // ── PATCH /prazos/:id: edição ───────────────────────────────────────────────

  describe('PATCH /prazos/:id: edição', () => {
    let prazoId = '';
    const prazoReal = async () => (await prazosReais(ids.intimacaoEdicao)).find((p) => p.id === prazoId);

    beforeAll(async () => {
      const resposta = await como(a).post(`/intimacoes/${ids.intimacaoEdicao}/prazo`, {
        dias: 5, descricao: `${MARCADOR} réplica`, responsavel: 'Fulana',
      });
      if (resposta.status !== 201) throw new Error(`abrir prazo para editar: ${resposta.status}`);
      prazoId = resposta.body.id;
      // Ponto de partida: 5 dias úteis no TRF6 a partir de 01/06/2026.
      expect(resposta.body).toMatchObject({ data_fim: '2026-06-11', tribunal: 'TRF6', calendario_confirmado: true });
    });

    it('mudar os dias recalcula as datas pelo calendário do tribunal, como no criar', async () => {
      // Arrange
      const esperado = await prazoDoMotor(a, '2026-06-01', 15, 'uteis', 'TRF-6');

      // Act
      const resposta = await como(a).patch(`/prazos/${prazoId}`, { dias: 15 });

      // Assert: datas do motor, contagem mantida, texto intacto
      expect(resposta.status).toBe(200);
      expect(resposta.body).toMatchObject({
        id: prazoId, dias: 15, tipo_contagem: 'uteis', data_inicio: esperado.dataInicio, data_fim: esperado.dataVencimento,
        tribunal: 'TRF6', calendario_confirmado: true, descricao: `${MARCADOR} réplica`, responsavel: 'Fulana', status: 'aberto',
      });
      expect(await prazoReal()).toMatchObject({ dias: 15, data_fim: esperado.dataVencimento });
    });

    it('mudar a contagem recalcula com os dias atuais', async () => {
      // Arrange
      const esperado = await prazoDoMotor(a, '2026-06-01', 15, 'corridos', 'TRF-6');

      // Act
      const resposta = await como(a).patch(`/prazos/${prazoId}`, { tipoContagem: 'corridos' });

      // Assert
      expect(resposta.status).toBe(200);
      expect(resposta.body).toMatchObject({
        dias: 15, tipo_contagem: 'corridos', data_inicio: esperado.dataInicio, data_fim: esperado.dataVencimento,
      });
    });

    it('o selo recalcula: vencimento em 2027, ano sem calendário oficial, fica preliminar', async () => {
      // Arrange
      const esperado = await prazoDoMotor(a, '2026-06-01', 200, 'uteis', 'TRF-6');

      // Act
      const resposta = await como(a).patch(`/prazos/${prazoId}`, { dias: 200, tipoContagem: 'uteis' });

      // Assert
      expect(resposta.status).toBe(200);
      expect(resposta.body.data_fim.slice(0, 4)).toBe('2027');
      expect(resposta.body).toMatchObject({
        data_fim: esperado.dataVencimento, tribunal: 'TRF6', calendario_confirmado: false,
      });
      expect(await prazoReal()).toMatchObject({ dias: 200, calendario_confirmado: false });
    });

    it('vencimento num ano sem calendário cadastrado responde 503, como no criar, e nada muda', async () => {
      // Arrange: o mesmo caso do 503 do criar; muda de ano junto com ele
      const antes = await prazoReal();

      // Act
      const resposta = await como(a).patch(`/prazos/${prazoId}`, { dias: 2000 });

      // Assert
      expect(resposta.status).toBe(503);
      expect(resposta.body.erro).toMatch(/^Calendário de 2032 não cadastrado/);
      expect(await prazoReal()).toEqual(antes);
    });

    it('só descrição e responsável não mexem nas datas, nem com os mesmos dias reenviados', async () => {
      // Arrange: a dona grava um vencimento que o motor não daria, pelo próprio
      // JWT; se a edição recalculasse, ele voltaria ao do motor
      const { error } = await a.db.from('prazo').update({ data_fim: '2027-12-31' }).eq('id', prazoId);
      if (error) throw new Error(`preparar vencimento: ${error.message}`);
      const antes = await prazoReal();

      // Act
      const soTexto = await como(a).patch(`/prazos/${prazoId}`, { descricao: `${MARCADOR} tréplica`, responsavel: null });
      const mesmosDias = await como(a).patch(`/prazos/${prazoId}`, {
        dias: 200, tipoContagem: 'uteis', descricao: `${MARCADOR} tréplica`, responsavel: 'Beltrana',
      });

      // Assert
      expect(soTexto.status).toBe(200);
      expect(soTexto.body).toMatchObject({ descricao: `${MARCADOR} tréplica`, responsavel: null, data_fim: '2027-12-31' });
      expect(mesmosDias.status).toBe(200);
      expect(await prazoReal()).toEqual({ ...antes, descricao: `${MARCADOR} tréplica`, responsavel: 'Beltrana' });
    });

    it('a outra usuária recebe 404 e o prazo da dona não muda', async () => {
      // Arrange
      const antes = await prazoReal();

      // Act
      const resposta = await como(b).patch(`/prazos/${prazoId}`, { dias: 3, descricao: 'da B' });

      // Assert
      expect(resposta.status).toBe(404);
      expect(await prazoReal()).toEqual(antes);
    });

    it.each([
      { corpo: { status: 'cumprido', dias: 3 }, caso: 'situação e edição juntas', campo: undefined },
      { corpo: { dias: 0 }, caso: 'zero dias', campo: 'dias' },
      { corpo: { dias: DIAS_MAXIMOS + 1 }, caso: 'dias acima do teto', campo: 'dias' },
      { corpo: { tipoContagem: 'semanas' }, caso: 'contagem desconhecida', campo: 'tipoContagem' },
      { corpo: { descricao: 'x'.repeat(501) }, caso: 'descrição longa demais', campo: 'descricao' },
    ])('recusa $caso com 400, sem gravar', async ({ corpo, campo }) => {
      // Arrange
      const antes = await prazoReal();

      // Act
      const resposta = await como(a).patch(`/prazos/${prazoId}`, corpo);

      // Assert
      expect(resposta.status).toBe(400);
      if (campo) expect(resposta.body.details.map((d: { campo: string }) => d.campo)).toContain(campo);
      expect(await prazoReal()).toEqual(antes);
    });

    it('a situação continua sendo marcada pelo mesmo PATCH, sem mexer nas datas', async () => {
      // Arrange
      const antes = await prazoReal();

      // Act
      const resposta = await como(a).patch(`/prazos/${prazoId}`, { status: 'perdido' });

      // Assert
      expect(resposta.status).toBe(200);
      expect(await prazoReal()).toEqual({ ...antes, status: 'perdido' });
    });
  });

  // ── DELETE /prazos/:id ──────────────────────────────────────────────────────

  describe('DELETE /prazos/:id', () => {
    let prazoId = '';

    beforeAll(async () => {
      const resposta = await como(a).post(`/intimacoes/${ids.intimacaoRemocao}/prazo`, { dias: 5 });
      if (resposta.status !== 201) throw new Error(`abrir prazo para remover: ${resposta.status}`);
      prazoId = resposta.body.id;
    });

    it('a outra usuária recebe 404 e nada é apagado', async () => {
      // Act
      const resposta = await como(b).delete(`/prazos/${prazoId}`);

      // Assert
      expect(resposta.status).toBe(404);
      expect(await prazosReais(ids.intimacaoRemocao)).toEqual([expect.objectContaining({ id: prazoId })]);
    });

    it('recusa id que não é uuid com 400', async () => {
      expect((await como(a).delete('/prazos/abc')).status).toBe(400);
    });

    it('a dona apaga com 204; o prazo sai do banco e da agenda', async () => {
      // Act
      const resposta = await como(a).delete(`/prazos/${prazoId}`);

      // Assert
      expect(resposta.status).toBe(204);
      expect(resposta.text).toBe('');
      expect(await prazosReais(ids.intimacaoRemocao)).toEqual([]);
      const agenda = await como(a).get('/prazos?porPagina=100');
      expect(agenda.body.dados.map((p: { id: string }) => p.id)).not.toContain(prazoId);
    });

    it('apagar de novo responde 404', async () => {
      expect((await como(a).delete(`/prazos/${prazoId}`)).status).toBe(404);
    });
  });
});

import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../../src/app';
import {
  adminParaConferencia, adminParaLimpeza, clienteComo, compartilharPeloAdmin, cpfAleatorio, descompartilharPeloAdmin, type Sessao,
} from './helpers';
import { MARCADOR, USUARIA_A, USUARIA_B, senhaDeTeste } from './usuarias';

// Migration 009 no banco real do lawfy-test: compromisso, da usuária que o
// criou, com vínculo opcional a um processo ou a um cliente que ela enxerga.
//
// As rotas vão pelo app real (supertest), com o token de cada usuária. Cliente
// e processo de cada uma são semeados pelo JWT dela. As CHECK são provadas pelo
// cliente com o JWT da A, direto no banco, para o Zod da rota não as esconder.
// O admin só relê o estado real, limpa e, no caminho compartilhado, compartilha
// e revoga como o backend faz depois de conferir a dona.
//
// Datas em 2031, longe de qualquer outro dado das usuárias de teste.

const T = (titulo: string) => `${MARCADOR} ${titulo}`;

// 42501 é insufficient_privilege: sai tanto do RLS quanto de falta de GRANT.
// A mensagem separa os dois.
const recusaDoRls = { code: '42501', message: 'new row violates row-level security policy for table "compromisso"' };
const violaCheck = (constraint: string) => ({
  code: '23514',
  message: `new row for relation "compromisso" violates check constraint "${constraint}"`,
});

describe('compromissos (migration 009)', () => {
  let a: Sessao;
  let b: Sessao;
  const ids = {
    clienteA: 0, processoA: 0, processoAExcluir: 0, clienteAExcluir: 0, clienteACompartilhado: 0,
    clienteB: 0, processoB: 0, compromissoB: '',
  };

  const como = (s: Sessao) => ({
    get: (url: string) => request(app).get(url).set('Authorization', `Bearer ${s.token}`),
    post: (url: string, corpo: object) => request(app).post(url).set('Authorization', `Bearer ${s.token}`).send(corpo),
    patch: (url: string, corpo: object) => request(app).patch(url).set('Authorization', `Bearer ${s.token}`).send(corpo),
    delete: (url: string) => request(app).delete(url).set('Authorization', `Bearer ${s.token}`),
  });

  const compromissoReal = async (id: string) => {
    const { data, error } = await adminParaConferencia.from('compromisso').select('*').eq('id', id);
    if (error) throw new Error(`conferir compromisso: ${error.message}`);
    return data;
  };

  const porTitulo = async (titulo: string) => {
    const { data, error } = await adminParaConferencia.from('compromisso').select('id').eq('titulo', titulo);
    if (error) throw new Error(`conferir por título: ${error.message}`);
    return data;
  };

  // Cria pela rota, como a usuária faria, e devolve a linha gravada.
  const criar = async (s: Sessao, corpo: Record<string, unknown>) => {
    const r = await como(s).post('/compromissos', { tipo: 'reuniao', ...corpo });
    if (r.status !== 201) throw new Error(`criar compromisso: ${r.status} ${JSON.stringify(r.body)}`);
    return r.body as Record<string, unknown> & { id: string };
  };

  beforeAll(async () => {
    const senha = senhaDeTeste();
    a = await clienteComo(USUARIA_A, senha);
    b = await clienteComo(USUARIA_B, senha);

    const semearCliente = async (s: Sessao, nome: string) => {
      const { data, error } = await s.db.from('clientes')
        .insert([{ nome: T(nome), cpf_cnpj: cpfAleatorio(), user_id: s.userId }])
        .select().single();
      if (error) throw new Error(`semear cliente: ${error.message}`);
      return data.id as number;
    };
    const semearProcesso = async (s: Sessao, clienteId: number, partes: string) => {
      const { data, error } = await s.db.rpc('criar_processo_com_devedores', {
        p_cliente_id: clienteId,
        p_nome_partes: T(partes),
        p_tipo: 'judicial',
        p_devedor_ids: [],
      });
      if (error) throw new Error(`semear processo: ${error.message}`);
      return (data as { id: number }).id;
    };

    ids.clienteA = await semearCliente(a, 'cliente da agenda A');
    ids.processoA = await semearProcesso(a, ids.clienteA, 'processo da agenda A');
    ids.processoAExcluir = await semearProcesso(a, ids.clienteA, 'processo da agenda A, a excluir');
    ids.clienteAExcluir = await semearCliente(a, 'cliente da agenda A, a excluir');
    ids.clienteACompartilhado = await semearCliente(a, 'cliente da agenda A, compartilhado com a B');
    ids.clienteB = await semearCliente(b, 'cliente da agenda B');
    ids.processoB = await semearProcesso(b, ids.clienteB, 'processo da agenda B');
    ids.compromissoB = (await criar(b, { titulo: T('reunião da B'), data: '2031-03-10', horaInicio: '10:00' })).id;
  });

  afterAll(async () => {
    // Cliente leva o processo em cascata; compromisso só perde o vínculo.
    const usuarias = [a?.userId, b?.userId].filter(Boolean);
    if (usuarias.length) {
      await adminParaLimpeza.from('compromisso').delete().in('user_id', usuarias).like('titulo', `${MARCADOR}%`);
    }
    const clientes = [ids.clienteA, ids.clienteAExcluir, ids.clienteACompartilhado, ids.clienteB].filter(Boolean);
    if (clientes.length) await adminParaLimpeza.from('clientes').delete().in('id', clientes);
  });

  // ── Criar ───────────────────────────────────────────────────────────────────

  it('POST cria o compromisso mínimo, da usuária, sem horas e sem vínculo', async () => {
    // Act
    const r = await como(a).post('/compromissos', { tipo: 'audiencia', titulo: T('mínimo'), data: '2031-03-05' });

    // Assert: 201 com a linha gravada; o admin relê o dono
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({
      tipo: 'audiencia', titulo: T('mínimo'), data: '2031-03-05', hora_inicio: null, hora_fim: null,
      local: null, descricao: null, processo_id: null, cliente_id: null, lembrete_dias: null, user_id: a.userId,
    });
    expect(await compromissoReal(r.body.id)).toMatchObject([{ user_id: a.userId, data: '2031-03-05' }]);
  });

  it('POST grava todos os campos, com processo próprio, e com cliente próprio', async () => {
    // Act
    const comProcesso = await como(a).post('/compromissos', {
      tipo: 'audiencia', titulo: T('instrução'), data: '2031-03-18', horaInicio: '14:00', horaFim: '15:30',
      local: '2ª Vara Cível de Contagem', descricao: 'Preposto e duas testemunhas', processoId: ids.processoA, lembreteDias: 1,
    });
    const comCliente = await como(a).post('/compromissos', {
      tipo: 'reuniao', titulo: T('reunião com cliente'), data: '2031-03-19', clienteId: ids.clienteA,
    });

    // Assert
    expect(comProcesso.status).toBe(201);
    expect(comProcesso.body).toMatchObject({
      hora_inicio: '14:00', hora_fim: '15:30', local: '2ª Vara Cível de Contagem',
      descricao: 'Preposto e duas testemunhas', processo_id: ids.processoA, cliente_id: null, lembrete_dias: 1,
    });
    expect(comCliente.status).toBe(201);
    expect(comCliente.body).toMatchObject({ processo_id: null, cliente_id: ids.clienteA });
  });

  it('POST recusa vincular processo ou cliente da outra usuária, ou que não existe, e nada é gravado', async () => {
    // Act
    const processoAlheio = await como(a).post('/compromissos', { tipo: 'outro', titulo: T('processo da B'), data: '2031-03-20', processoId: ids.processoB });
    const clienteAlheio = await como(a).post('/compromissos', { tipo: 'outro', titulo: T('cliente da B'), data: '2031-03-20', clienteId: ids.clienteB });
    const inexistente = await como(a).post('/compromissos', { tipo: 'outro', titulo: T('processo inexistente'), data: '2031-03-20', processoId: 2147483647 });

    // Assert: a mesma recusa nos três, sem dizer se o id existe
    for (const r of [processoAlheio, clienteAlheio, inexistente]) {
      expect(r.status).toBe(403);
      expect(r.body).toEqual({ erro: 'Processo ou cliente não encontrado, ou sem permissão' });
    }
    expect(await porTitulo(T('processo da B'))).toEqual([]);
    expect(await porTitulo(T('cliente da B'))).toEqual([]);
    expect(await porTitulo(T('processo inexistente'))).toEqual([]);
  });

  it('POST valida antes de gravar: tipo, data, hora, par de horas e vínculo duplo', async () => {
    // Arrange
    const base = { tipo: 'reuniao', titulo: T('inválido'), data: '2031-03-21' };
    const casos = [
      { tipo: 'festa' },
      { data: '2031-02-29' },
      { data: '21/03/2031' },
      { horaInicio: '24:00' },
      { horaInicio: '15:00', horaFim: '14:00' },
      { processoId: ids.processoA, clienteId: ids.clienteA },
      { titulo: '   ' },
    ];

    // Act
    const respostas = await Promise.all(casos.map((c) => como(a).post('/compromissos', { ...base, ...c })));

    // Assert: 400 do Zod em todos, e nada no banco
    expect(respostas.map((r) => r.status)).toEqual(casos.map(() => 400));
    expect(await porTitulo(T('inválido'))).toEqual([]);
  });

  it('POST e PATCH recusam chave desconhecida, como a coluna em snake_case, em vez de descartá-la', async () => {
    // Arrange
    const c = await criar(a, { titulo: T('corpo estrito'), data: '2031-03-21', horaInicio: '09:00' });

    // Act
    const criacao = await como(a).post('/compromissos', {
      tipo: 'reuniao', titulo: T('snake no POST'), data: '2031-03-21', processo_id: ids.processoA,
    });
    const edicao = await como(a).patch(`/compromissos/${c.id}`, { titulo: T('snake no PATCH'), hora_inicio: '10:00' });

    // Assert: 400, nada gravado nem alterado
    expect(criacao.status).toBe(400);
    expect(edicao.status).toBe(400);
    expect(await porTitulo(T('snake no POST'))).toEqual([]);
    expect(await compromissoReal(c.id)).toMatchObject([{ titulo: T('corpo estrito'), hora_inicio: '09:00' }]);
  });

  it('POST grava local vazio como null', async () => {
    // Act
    const r = await como(a).post('/compromissos', { tipo: 'reuniao', titulo: T('local vazio'), data: '2031-03-21', local: '  ' });

    // Assert
    expect(r.status).toBe(201);
    expect(await compromissoReal(r.body.id)).toMatchObject([{ local: null }]);
  });

  // ── Listar ──────────────────────────────────────────────────────────────────

  it('GET devolve só o período, as pontas incluídas, por data e hora de início, sem hora por último', async () => {
    // Arrange: fora do período nas duas pontas, e três no mesmo dia fora de ordem
    const antes = await criar(a, { titulo: T('fim de fevereiro'), data: '2031-02-28', horaInicio: '23:59' });
    const semHora = await criar(a, { titulo: T('dia 1, sem hora'), data: '2031-04-01' });
    const tarde = await criar(a, { titulo: T('dia 1, tarde'), data: '2031-04-01', horaInicio: '15:00' });
    const manha = await criar(a, { titulo: T('dia 1, manhã'), data: '2031-04-01', horaInicio: '09:00' });
    const ultimo = await criar(a, { titulo: T('último dia'), data: '2031-04-30', horaInicio: '08:00' });
    const depois = await criar(a, { titulo: T('maio'), data: '2031-05-01', horaInicio: '00:00' });

    // Act
    const r = await como(a).get('/compromissos?inicio=2031-04-01&fim=2031-04-30');

    // Assert
    expect(r.status).toBe(200);
    expect(r.body.map((c: { id: string }) => c.id)).toEqual([manha.id, tarde.id, semHora.id, ultimo.id]);
    const devolvidos = r.body.map((c: { id: string }) => c.id);
    expect(devolvidos).not.toContain(antes.id);
    expect(devolvidos).not.toContain(depois.id);
  });

  it('GET exige o período válido', async () => {
    // Act
    const semPeriodo = await como(a).get('/compromissos');
    const soInicio = await como(a).get('/compromissos?inicio=2031-04-01');
    const invertido = await como(a).get('/compromissos?inicio=2031-04-30&fim=2031-04-01');
    const longoDemais = await como(a).get('/compromissos?inicio=2031-01-01&fim=2031-12-31');
    const inexistente = await como(a).get('/compromissos?inicio=2031-02-30&fim=2031-03-10');

    // Assert
    for (const r of [semPeriodo, soInicio, invertido, longoDemais, inexistente]) expect(r.status).toBe(400);
  });

  // ── Editar ──────────────────────────────────────────────────────────────────

  it('PATCH muda só os campos enviados, e null apaga os opcionais', async () => {
    // Arrange
    const c = await criar(a, {
      titulo: T('a editar'), data: '2031-03-22', horaInicio: '10:00', horaFim: '11:00', local: 'Escritório', lembreteDias: 2,
    });

    // Act
    const r = await como(a).patch(`/compromissos/${c.id}`, { titulo: T('editado'), horaFim: '12:00', local: null });

    // Assert: o resto fica como estava
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      titulo: T('editado'), data: '2031-03-22', hora_inicio: '10:00', hora_fim: '12:00', local: null, lembrete_dias: 2,
    });
    expect(await compromissoReal(c.id)).toMatchObject([{ titulo: T('editado'), hora_fim: '12:00', local: null }]);
  });

  it('PATCH confere com o que já está gravado: par de horas e vínculo duplo pela CHECK do banco', async () => {
    // Arrange
    const c = await criar(a, { titulo: T('checagem no PATCH'), data: '2031-03-23', horaInicio: '14:00', processoId: ids.processoA });

    const soFim = await criar(a, { titulo: T('checagem no PATCH, só o fim'), data: '2031-03-23', horaFim: '10:00' });

    // Act: cada corpo é válido sozinho; só a linha gravada o torna inválido
    const horaAntes = await como(a).patch(`/compromissos/${c.id}`, { horaFim: '13:00' });
    const inicioDepois = await como(a).patch(`/compromissos/${soFim.id}`, { horaInicio: '11:00' });
    const doisVinculos = await como(a).patch(`/compromissos/${c.id}`, { clienteId: ids.clienteA });

    // Assert
    expect(horaAntes.status).toBe(400);
    expect(horaAntes.body).toEqual({ erro: 'A hora final deve ser igual ou posterior à inicial' });
    expect(inicioDepois.status).toBe(400);
    expect(inicioDepois.body).toEqual({ erro: 'A hora final deve ser igual ou posterior à inicial' });
    expect(await compromissoReal(soFim.id)).toMatchObject([{ hora_inicio: null, hora_fim: '10:00' }]);
    expect(doisVinculos.status).toBe(400);
    expect(doisVinculos.body).toEqual({ erro: 'Vincule o compromisso a um processo ou a um cliente, não aos dois' });
    expect(await compromissoReal(c.id)).toMatchObject([{ hora_fim: null, processo_id: ids.processoA, cliente_id: null }]);
  });

  it('PATCH troca o vínculo de processo para cliente no mesmo pedido', async () => {
    // Arrange
    const c = await criar(a, { titulo: T('troca de vínculo'), data: '2031-03-24', processoId: ids.processoA });

    // Act
    const r = await como(a).patch(`/compromissos/${c.id}`, { processoId: null, clienteId: ids.clienteA });

    // Assert
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ processo_id: null, cliente_id: ids.clienteA });
  });

  it('PATCH recusa vincular o processo da outra usuária, e nada muda', async () => {
    // Arrange
    const c = await criar(a, { titulo: T('vínculo alheio no PATCH'), data: '2031-03-25' });

    // Act
    const r = await como(a).patch(`/compromissos/${c.id}`, { processoId: ids.processoB });

    // Assert
    expect(r.status).toBe(403);
    expect(await compromissoReal(c.id)).toMatchObject([{ processo_id: null }]);
  });

  it('PATCH e DELETE de id que não existe dão 404', async () => {
    // Arrange
    const inexistente = '00000000-0000-4000-8000-000000000000';

    // Act
    const edicao = await como(a).patch(`/compromissos/${inexistente}`, { titulo: T('fantasma') });
    const exclusao = await como(a).delete(`/compromissos/${inexistente}`);

    // Assert
    expect(edicao.status).toBe(404);
    expect(exclusao.status).toBe(404);
  });

  // ── Apagar ──────────────────────────────────────────────────────────────────

  it('DELETE apaga o próprio com 204, e repetir dá 404', async () => {
    // Arrange
    const c = await criar(a, { titulo: T('a apagar'), data: '2031-03-26' });

    // Act
    const primeira = await como(a).delete(`/compromissos/${c.id}`);
    const segunda = await como(a).delete(`/compromissos/${c.id}`);

    // Assert
    expect(primeira.status).toBe(204);
    expect(segunda.status).toBe(404);
    expect(await compromissoReal(c.id)).toEqual([]);
  });

  // ── Isolamento ──────────────────────────────────────────────────────────────

  it('a outra usuária não vê, não edita e não apaga o compromisso, pelas rotas', async () => {
    // Arrange: um da A no mesmo período do da B
    const daA = await criar(a, { titulo: T('só da A'), data: '2031-03-10', horaInicio: '09:00', local: 'Fórum' });

    // Act
    const listaDaB = await como(b).get('/compromissos?inicio=2031-03-01&fim=2031-03-31');
    const listaDaA = await como(a).get('/compromissos?inicio=2031-03-01&fim=2031-03-31');
    const edicao = await como(b).patch(`/compromissos/${daA.id}`, { titulo: T('tomado pela B') });
    const exclusao = await como(b).delete(`/compromissos/${daA.id}`);

    // Assert: cada uma só vê o seu; o admin relê a linha da A intacta
    expect(listaDaB.status).toBe(200);
    expect(listaDaB.body.map((c: { id: string }) => c.id)).toEqual([ids.compromissoB]);
    expect(listaDaA.body.map((c: { id: string }) => c.id)).toContain(daA.id);
    expect(listaDaA.body.map((c: { id: string }) => c.id)).not.toContain(ids.compromissoB);
    expect(edicao.status).toBe(404);
    expect(exclusao.status).toBe(404);
    expect(await compromissoReal(daA.id)).toMatchObject([{ titulo: T('só da A'), local: 'Fórum', user_id: a.userId }]);
  });

  it('pelo banco, com o JWT, a outra usuária não lê, não altera, não apaga e não grava em nome da dona', async () => {
    // Arrange
    const daA = await criar(a, { titulo: T('da A, direto no banco'), data: '2031-03-11' });

    // Act
    const leitura = await b.db.from('compromisso').select('*').eq('id', daA.id);
    const alteracao = await b.db.from('compromisso').update({ titulo: T('alterado pela B') }).eq('id', daA.id).select();
    const exclusao = await b.db.from('compromisso').delete().eq('id', daA.id).select();
    const emNomeDaA = await b.db.from('compromisso')
      .insert([{ tipo: 'outro', titulo: T('gravado pela B em nome da A'), data: '2031-03-11', user_id: a.userId }]);
    const passarParaB = await a.db.from('compromisso').update({ user_id: b.userId }).eq('id', daA.id).select();

    // Assert
    expect(leitura).toMatchObject({ error: null, data: [] });
    expect(alteracao).toMatchObject({ error: null, data: [] });
    expect(exclusao).toMatchObject({ error: null, data: [] });
    expect(emNomeDaA.error).toMatchObject(recusaDoRls);
    expect(passarParaB.error).toMatchObject(recusaDoRls);
    expect(await compromissoReal(daA.id)).toMatchObject([{ titulo: T('da A, direto no banco'), user_id: a.userId }]);
    expect(await porTitulo(T('gravado pela B em nome da A'))).toEqual([]);
  });

  it('cliente compartilhado: a B vincula; revogado o acesso, editar exige limpar o vínculo', async () => {
    // Arrange: a A compartilha o cliente com a B
    await compartilharPeloAdmin(ids.clienteACompartilhado, [b.userId]);

    // Act 1: com o acesso, a B vincula e edita
    const criacao = await como(b).post('/compromissos', {
      tipo: 'reuniao', titulo: T('da B com cliente compartilhado'), data: '2031-03-12', clienteId: ids.clienteACompartilhado,
    });
    const edicaoComAcesso = await como(b).patch(`/compromissos/${criacao.body.id}`, { local: 'Escritório da A' });

    // Assert 1
    expect(criacao.status).toBe(201);
    expect(criacao.body).toMatchObject({ user_id: b.userId, cliente_id: ids.clienteACompartilhado });
    expect(edicaoComAcesso.status).toBe(200);

    // Act 2: a A revoga; a B tenta editar só o título, depois limpando o vínculo
    await descompartilharPeloAdmin(ids.clienteACompartilhado);
    const soTitulo = await como(b).patch(`/compromissos/${criacao.body.id}`, { titulo: T('título novo da B') });
    const limpandoVinculo = await como(b).patch(`/compromissos/${criacao.body.id}`, { titulo: T('título novo da B'), clienteId: null });

    // Assert 2: recusado e intacto; limpando, passa
    expect(soTitulo.status).toBe(403);
    expect(soTitulo.body).toEqual({ erro: 'Processo ou cliente não encontrado, ou sem permissão' });
    expect(limpandoVinculo.status).toBe(200);
    expect(limpandoVinculo.body).toMatchObject({ titulo: T('título novo da B'), cliente_id: null, local: 'Escritório da A' });
    expect(await compromissoReal(criacao.body.id)).toMatchObject([{ user_id: b.userId, cliente_id: null }]);
  });

  // ── CHECK e chave estrangeira ───────────────────────────────────────────────

  it('as CHECK recusam tipo, título vazio, lembrete negativo, hora, par de horas e vínculo duplo, gravando direto com o JWT', async () => {
    // Arrange: cada linha passa pelo RLS e falha só na sua CHECK
    const base = { tipo: 'reuniao', titulo: T('check'), data: '2031-03-27' };
    const casos: [Record<string, unknown>, string][] = [
      [{ tipo: 'festa' }, 'compromisso_tipo_check'],
      [{ tipo: 'Audiencia' }, 'compromisso_tipo_check'],
      [{ titulo: '' }, 'compromisso_titulo_check'],
      [{ titulo: '   ' }, 'compromisso_titulo_check'],
      [{ lembrete_dias: -1 }, 'compromisso_lembrete_dias_check'],
      [{ hora_inicio: '24:00' }, 'compromisso_hora_inicio_check'],
      [{ hora_inicio: '9:30' }, 'compromisso_hora_inicio_check'],
      [{ hora_fim: '10:60' }, 'compromisso_hora_fim_check'],
      [{ hora_inicio: '15:00', hora_fim: '14:59' }, 'compromisso_horas_check'],
      [{ processo_id: ids.processoA, cliente_id: ids.clienteA }, 'compromisso_vinculo_check'],
    ];

    // Act
    const erros: unknown[] = [];
    for (const [campos] of casos) {
      const { error } = await a.db.from('compromisso').insert([{ ...base, ...campos }]);
      erros.push(error);
    }

    // Assert
    casos.forEach(([, constraint], i) => expect(erros[i]).toMatchObject(violaCheck(constraint)));
    expect(await porTitulo(T('check'))).toEqual([]);
  });

  it('a coluna date recusa dia que não existe e texto que não é data, gravando direto com o JWT', async () => {
    // Arrange: 22008 é valor fora da faixa; 22007, formato que não é data
    const casos: [string, string][] = [
      ['2031-02-30', '22008'],
      ['2030-02-29', '22008'],
      ['2031-04-31', '22008'],
      ['2031-13-01', '22008'],
      ['abc', '22007'],
    ];

    // Act
    const erros: unknown[] = [];
    for (const [data] of casos) {
      const { error } = await a.db.from('compromisso').insert([{ tipo: 'outro', titulo: T('data inválida'), data }]);
      erros.push(error);
    }

    // Assert
    casos.forEach(([, code], i) => expect(erros[i]).toMatchObject({ code }));
    expect(await porTitulo(T('data inválida'))).toEqual([]);
  });

  it('as CHECK aceitam os extremos: horas iguais, 00:00 e 23:59, só uma das horas, lembrete zero e 29/02 bissexto', async () => {
    // Act
    const { data, error } = await a.db.from('compromisso').insert([
      { tipo: 'outro', titulo: T('extremo, horas iguais'), data: '2031-03-28', hora_inicio: '10:00', hora_fim: '10:00' },
      { tipo: 'outro', titulo: T('extremo, dia inteiro'), data: '2031-12-31', hora_inicio: '00:00', hora_fim: '23:59' },
      { tipo: 'outro', titulo: T('extremo, só o fim'), data: '2031-03-28', hora_fim: '18:00' },
      { tipo: 'outro', titulo: T('extremo, bissexto e lembrete zero'), data: '2032-02-29', lembrete_dias: 0 },
    ]).select('titulo, data');

    // Assert: a data volta como o texto 'YYYY-MM-DD'
    expect(error).toBeNull();
    expect(data).toHaveLength(4);
    expect(data?.[3]).toEqual({ titulo: T('extremo, bissexto e lembrete zero'), data: '2032-02-29' });
  });

  it('excluir o cliente desfaz o vínculo e mantém o compromisso', async () => {
    // Arrange
    const c = await criar(a, { titulo: T('vínculo com cliente excluído'), data: '2031-03-30', clienteId: ids.clienteAExcluir });

    // Act: a dona exclui o próprio cliente pelo JWT
    const { error } = await a.db.from('clientes').delete().eq('id', ids.clienteAExcluir);

    // Assert
    expect(error).toBeNull();
    expect(await compromissoReal(c.id)).toMatchObject([{ titulo: T('vínculo com cliente excluído'), cliente_id: null }]);
  });

  it('excluir o processo desfaz o vínculo e mantém o compromisso', async () => {
    // Arrange
    const c = await criar(a, { titulo: T('vínculo com processo excluído'), data: '2031-03-29', processoId: ids.processoAExcluir });

    // Act: a dona exclui o próprio processo pelo JWT
    const { error } = await a.db.from('processos').delete().eq('id', ids.processoAExcluir);

    // Assert
    expect(error).toBeNull();
    expect(await compromissoReal(c.id)).toMatchObject([{ titulo: T('vínculo com processo excluído'), processo_id: null }]);
  });
});

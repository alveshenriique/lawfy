import { describe, expect, it } from 'vitest';
import {
  atualizarCompromissoSchema,
  criarCompromissoSchema,
  listarCompromissosSchema,
  PERIODO_MAXIMO_DIAS,
} from './compromissoSchema';

const ID = '3f2b8c1e-6a4d-4e8b-9c2a-1d5e7f9a0b3c';
const minimo = { tipo: 'audiencia', titulo: 'Audiência de conciliação', data: '2027-03-16' };

const mensagens = (r: { success: boolean; error?: { issues: { message: string }[] } }) =>
  r.success ? [] : r.error!.issues.map((i) => i.message);
const criar = (body: object) => criarCompromissoSchema.safeParse({ body });
const listar = (query: object) => listarCompromissosSchema.safeParse({ query });
const atualizar = (body: object, id = ID) => atualizarCompromissoSchema.safeParse({ params: { id }, body });

describe('criarCompromissoSchema', () => {
  it('aceita o mínimo, só tipo, título e data', () => {
    expect(criar(minimo).success).toBe(true);
  });

  it('aceita todos os campos, com as horas e um vínculo', () => {
    const r = criar({
      ...minimo, horaInicio: '09:30', horaFim: '10:30', local: 'CEJUSC', descricao: 'Levar procuração',
      processoId: 12, lembreteDias: 1,
    });
    expect(r.success).toBe(true);
  });

  it.each(['audiencia', 'reuniao', 'pericia', 'sustentacao', 'outro'])('aceita o tipo %s', (tipo) => {
    expect(criar({ ...minimo, tipo }).success).toBe(true);
  });

  it.each(['Audiencia', 'audiência', 'festa', ''])('recusa o tipo %j', (tipo) => {
    expect(criar({ ...minimo, tipo }).success).toBe(false);
  });

  it('recusa sem título, título só com espaços e título acima de 200', () => {
    const { titulo: _, ...semTitulo } = minimo;
    expect(criar(semTitulo).success).toBe(false);
    expect(mensagens(criar({ ...minimo, titulo: '   ' }))).toEqual(['Informe o título']);
    expect(criar({ ...minimo, titulo: 'x'.repeat(201) }).success).toBe(false);
  });

  it('apara o título', () => {
    const r = criar({ ...minimo, titulo: '  Perícia  ' });
    expect(r.success && r.data.body.titulo).toBe('Perícia');
  });

  it.each([
    ['2027-02-29', 'ano não bissexto'],
    ['2028-02-30', 'fevereiro de ano bissexto'],
    ['2027-04-31', 'abril tem 30'],
    ['2027-13-01', 'mês 13'],
    ['2027-00-10', 'mês zero'],
    ['16/03/2027', 'formato brasileiro'],
    ['2027-3-16', 'sem zero à esquerda'],
    ['2027-03-16T10:00', 'com hora'],
    ['0202-01-10', 'ano "202" digitado no Chrome'],
    ['0000-01-01', 'ano zero, que o Postgres recusa'],
    ['1899-12-31', 'antes de 1900'],
    ['2101-01-01', 'depois de 2100'],
    ['20266-01-10', 'ano de 5 dígitos'],
  ])('recusa a data %s (%s)', (data) => {
    expect(mensagens(criar({ ...minimo, data }))).toEqual(['Data inválida, use AAAA-MM-DD, com o ano de 1900 a 2100']);
  });

  it('aceita 29 de fevereiro em ano bissexto, a virada do ano e as pontas da faixa', () => {
    expect(criar({ ...minimo, data: '2028-02-29' }).success).toBe(true);
    expect(criar({ ...minimo, data: '2027-12-31' }).success).toBe(true);
    expect(criar({ ...minimo, data: '1900-01-01' }).success).toBe(true);
    expect(criar({ ...minimo, data: '2100-12-31' }).success).toBe(true);
  });

  it.each(['24:00', '9:30', '09:60', '09:30:00', '0930', ''])('recusa a hora %j', (hora) => {
    expect(mensagens(criar({ ...minimo, horaInicio: hora }))).toEqual(['Hora inválida, use HH:MM']);
  });

  it('aceita os extremos do dia, 00:00 e 23:59', () => {
    expect(criar({ ...minimo, horaInicio: '00:00', horaFim: '23:59' }).success).toBe(true);
  });

  it('recusa a hora final antes da inicial, e só com essa mensagem', () => {
    expect(mensagens(criar({ ...minimo, horaInicio: '15:00', horaFim: '14:59' })))
      .toEqual(['A hora final deve ser igual ou posterior à inicial']);
  });

  it('aceita as horas iguais e uma só das duas', () => {
    expect(criar({ ...minimo, horaInicio: '14:00', horaFim: '14:00' }).success).toBe(true);
    expect(criar({ ...minimo, horaInicio: '14:00' }).success).toBe(true);
    expect(criar({ ...minimo, horaFim: '14:00' }).success).toBe(true);
  });

  it('hora malformada não dispara também a mensagem do par', () => {
    expect(mensagens(criar({ ...minimo, horaInicio: '25:00', horaFim: '10:00' }))).toEqual(['Hora inválida, use HH:MM']);
  });

  it('recusa processo e cliente juntos, e aceita um deles com o outro null', () => {
    expect(mensagens(criar({ ...minimo, processoId: 1, clienteId: 2 })))
      .toEqual(['Vincule o compromisso a um processo ou a um cliente, não aos dois']);
    expect(criar({ ...minimo, processoId: 1, clienteId: null }).success).toBe(true);
  });

  it.each([0, -1, 1.5, '3'])('recusa o id de vínculo %j', (processoId) => {
    expect(criar({ ...minimo, processoId }).success).toBe(false);
  });

  it('lembrete de 0 a 365 dias, inteiro', () => {
    expect(criar({ ...minimo, lembreteDias: 0 }).success).toBe(true);
    expect(criar({ ...minimo, lembreteDias: 365 }).success).toBe(true);
    expect(criar({ ...minimo, lembreteDias: -1 }).success).toBe(false);
    expect(criar({ ...minimo, lembreteDias: 366 }).success).toBe(false);
    expect(criar({ ...minimo, lembreteDias: 1.5 }).success).toBe(false);
  });

  it('recusa chave fora do schema, como user_id ou o snake_case da coluna', () => {
    expect(criar({ ...minimo, user_id: ID }).success).toBe(false);
    expect(criar({ ...minimo, processo_id: 5 }).success).toBe(false);
    expect(criar({ ...minimo, hora_inicio: '10:00' }).success).toBe(false);
  });
});

describe('listarCompromissosSchema', () => {
  it('aceita um mês e um dia só', () => {
    expect(listar({ inicio: '2027-03-01', fim: '2027-03-31' }).success).toBe(true);
    expect(listar({ inicio: '2027-03-16', fim: '2027-03-16' }).success).toBe(true);
  });

  it('exige as duas pontas', () => {
    expect(listar({}).success).toBe(false);
    expect(listar({ inicio: '2027-03-01' }).success).toBe(false);
    expect(listar({ fim: '2027-03-31' }).success).toBe(false);
  });

  it('recusa o início depois do fim', () => {
    expect(mensagens(listar({ inicio: '2027-04-01', fim: '2027-03-31' })))
      .toEqual(['A data inicial deve ser igual ou anterior à final']);
  });

  it(`aceita até ${PERIODO_MAXIMO_DIAS} dias, contando as duas pontas, e recusa um a mais`, () => {
    // 2026-12-01 + 91 dias = 2027-03-02, atravessando a virada do ano e fevereiro.
    expect(listar({ inicio: '2026-12-01', fim: '2027-03-02' }).success).toBe(true);
    expect(mensagens(listar({ inicio: '2026-12-01', fim: '2027-03-03' })))
      .toEqual([`O período deve ter no máximo ${PERIODO_MAXIMO_DIAS} dias`]);
  });

  it('ano fora de 1900 a 2100 é erro de validação, nas duas pontas', () => {
    expect(mensagens(listar({ inicio: '0000-01-01', fim: '2027-03-01' }))).toEqual(['Data inicial inválida, use AAAA-MM-DD, com o ano de 1900 a 2100']);
    expect(mensagens(listar({ inicio: '2027-03-01', fim: '2101-01-01' }))).toEqual(['Data final inválida, use AAAA-MM-DD, com o ano de 1900 a 2100']);
    expect(listar({ inicio: '2100-10-01', fim: '2100-12-31' }).success).toBe(true);
  });

  it('data inexistente é erro de validação, não exceção', () => {
    expect(mensagens(listar({ inicio: '2027-02-30', fim: '2027-03-01' }))).toEqual(['Data inicial inválida, use AAAA-MM-DD, com o ano de 1900 a 2100']);
    expect(mensagens(listar({ inicio: 'abc', fim: '2027-03-01' }))).toEqual(['Data inicial inválida, use AAAA-MM-DD, com o ano de 1900 a 2100']);
  });
});

describe('atualizarCompromissoSchema', () => {
  it('aceita um campo só', () => {
    expect(atualizar({ titulo: 'Novo título' }).success).toBe(true);
  });

  it('aceita null para apagar os opcionais', () => {
    const r = atualizar({ horaInicio: null, horaFim: null, local: null, descricao: null, processoId: null, clienteId: null, lembreteDias: null });
    expect(r.success).toBe(true);
  });

  it.each(['0202-01-10', '0000-01-01', '1899-12-31', '2101-01-01', '20266-01-10', '2027-02-29', 'amanhã'])('recusa a data %j ao editar', (data) => {
    expect(mensagens(atualizar({ data }))).toEqual(['Data inválida, use AAAA-MM-DD, com o ano de 1900 a 2100']);
  });

  it('aceita as pontas da faixa ao editar', () => {
    expect(atualizar({ data: '1900-01-01' }).success).toBe(true);
    expect(atualizar({ data: '2100-12-31' }).success).toBe(true);
  });

  it('recusa null nos obrigatórios', () => {
    expect(atualizar({ tipo: null }).success).toBe(false);
    expect(atualizar({ titulo: null }).success).toBe(false);
    expect(atualizar({ data: null }).success).toBe(false);
  });

  it('recusa o corpo vazio', () => {
    expect(mensagens(atualizar({}))).toEqual(['Nada para atualizar no compromisso']);
  });

  it('recusa chave fora do schema, mesmo junto de um campo válido', () => {
    expect(atualizar({ user_id: ID }).success).toBe(false);
    expect(atualizar({ titulo: 'y', hora_inicio: '10:00' }).success).toBe(false);
  });

  it('confere o par de horas e o vínculo quando vêm no mesmo corpo', () => {
    expect(atualizar({ horaInicio: '10:00', horaFim: '09:00' }).success).toBe(false);
    expect(atualizar({ processoId: 1, clienteId: 2 }).success).toBe(false);
    expect(atualizar({ processoId: 1, clienteId: null }).success).toBe(true);
  });

  it('recusa id que não é uuid', () => {
    expect(mensagens(atualizar({ titulo: 'x' }, '123'))).toEqual(['ID do compromisso inválido']);
  });
});

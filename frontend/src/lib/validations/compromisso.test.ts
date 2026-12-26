import { describe, expect, expectTypeOf, it } from 'vitest';
import { compromissoSchema, type CompromissoValidado } from './compromisso';
import type { DadosDoCompromisso } from '../../types/compromisso';
import { COMPROMISSO_VAZIO } from '../../utils/compromisso';

const valido = { ...COMPROMISSO_VAZIO, tipo: 'audiencia', titulo: 'Audiência', data: '2027-01-10' };

function errosDe(entrada: Record<string, unknown>) {
  const r = compromissoSchema.safeParse(entrada);
  return r.success ? {} : Object.fromEntries(r.error.issues.map(i => [i.path[0], i.message]));
}

describe('compromissoSchema', () => {
  it('a saída é o corpo que a API recebe', () => {
    expectTypeOf<CompromissoValidado>().toEqualTypeOf<DadosDoCompromisso>();
  });

  it('só com os obrigatórios: os opcionais vazios saem como null', () => {
    expect(compromissoSchema.parse(valido)).toEqual({
      tipo: 'audiencia', titulo: 'Audiência', data: '2027-01-10', horaInicio: null, horaFim: null, local: null,
      descricao: null, processoId: null, clienteId: null, lembreteDias: null,
    });
  });

  it('completo: apara os textos e converte o vínculo e o lembrete para número', () => {
    expect(compromissoSchema.parse({
      tipo: 'pericia', titulo: '  Perícia médica ', data: ' 2027-03-05 ', horaInicio: '08:00', horaFim: '09:15',
      local: '  IML  ', descricao: ' Levar exames ', processoId: '12', clienteId: '', lembreteDias: ' 3 ',
    })).toEqual({
      tipo: 'pericia', titulo: 'Perícia médica', data: '2027-03-05', horaInicio: '08:00', horaFim: '09:15',
      local: 'IML', descricao: 'Levar exames', processoId: 12, clienteId: null, lembreteDias: 3,
    });
  });

  describe('obrigatórios', () => {
    it('tipo, título e data vazios dão uma mensagem para cada um', () => {
      expect(errosDe(COMPROMISSO_VAZIO)).toEqual({
        tipo: 'Escolha o tipo do compromisso',
        titulo: 'Informe o título',
        data: 'Informe a data',
      });
    });

    it('título só com espaços conta como vazio', () => {
      expect(errosDe({ ...valido, titulo: '   ' })).toEqual({ titulo: 'Informe o título' });
    });

    it.each(['audiencia', 'reuniao', 'pericia', 'sustentacao', 'outro'])('aceita o tipo %s', (tipo) => {
      expect(errosDe({ ...valido, tipo })).toEqual({});
    });

    it.each(['Audiencia', 'prazo', ' audiencia'])('recusa o tipo "%s"', (tipo) => {
      expect(errosDe({ ...valido, tipo })).toEqual({ tipo: 'Escolha o tipo do compromisso' });
    });
  });

  describe('data', () => {
    it.each(['2027-01-01', '2026-12-31', '2028-02-29', '2027-02-28', '1900-01-01', '2100-12-31'])('aceita %s', (data) => {
      expect(errosDe({ ...valido, data })).toEqual({});
    });

    it.each([
      '2027-02-29', '2027-04-31', '2027-13-01', '2027-00-10', '10/01/2027', '2027-1-10', 'amanhã',
      '0202-01-10', '0000-01-01', '1899-12-31', '2101-01-01', '20266-01-10', '202601-01-10', '2027-01-10T00:00',
    ])(
      'recusa %s',
      (data) => {
        expect(errosDe({ ...valido, data })).toEqual({ data: 'Informe uma data válida, com o ano de 1900 a 2100' });
      },
    );
  });

  describe('horas', () => {
    it.each(['00:00', '09:05', '23:59'])('aceita %s', (hora) => {
      expect(errosDe({ ...valido, horaInicio: hora, horaFim: hora })).toEqual({});
    });

    it.each(['24:00', '9:00', '09:60', '09:00:00', '0900', 'nove'])('recusa %s, só com a mensagem do formato', (hora) => {
      expect(errosDe({ ...valido, horaInicio: hora })).toEqual({ horaInicio: 'Hora inválida, use HH:MM' });
      expect(errosDe({ ...valido, horaInicio: '10:00', horaFim: hora })).toEqual({ horaFim: 'Hora inválida, use HH:MM' });
    });

    it('fim igual ao início vale; fim antes do início é recusado no campo do fim', () => {
      expect(errosDe({ ...valido, horaInicio: '14:00', horaFim: '14:00' })).toEqual({});
      expect(errosDe({ ...valido, horaInicio: '14:00', horaFim: '13:59' }))
        .toEqual({ horaFim: 'A hora final deve ser igual ou posterior à inicial' });
      expect(errosDe({ ...valido, horaInicio: '09:00', horaFim: '00:00' }))
        .toEqual({ horaFim: 'A hora final deve ser igual ou posterior à inicial' });
    });

    it('só uma das horas vale, como no servidor', () => {
      expect(errosDe({ ...valido, horaInicio: '14:00' })).toEqual({});
      expect(errosDe({ ...valido, horaFim: '14:00' })).toEqual({});
    });

    it('outro campo com erro não esconde o das horas em ordem', () => {
      expect(errosDe({ ...valido, titulo: '', horaInicio: '14:00', horaFim: '13:00' })).toEqual({
        titulo: 'Informe o título',
        horaFim: 'A hora final deve ser igual ou posterior à inicial',
      });
    });
  });

  describe('vínculo', () => {
    it('nenhum, só o processo ou só o cliente valem', () => {
      expect(compromissoSchema.parse(valido)).toMatchObject({ processoId: null, clienteId: null });
      expect(compromissoSchema.parse({ ...valido, processoId: '7' })).toMatchObject({ processoId: 7, clienteId: null });
      expect(compromissoSchema.parse({ ...valido, clienteId: '3' })).toMatchObject({ processoId: null, clienteId: 3 });
    });

    it('os dois juntos são recusados, no campo do cliente, como no servidor', () => {
      expect(errosDe({ ...valido, processoId: '7', clienteId: '3' }))
        .toEqual({ clienteId: 'Vincule o compromisso a um processo ou a um cliente, não aos dois' });
    });

    it('id inválido junto com o outro vínculo: só a mensagem do id, sem a de "não aos dois" em dobro', () => {
      expect(errosDe({ ...valido, processoId: 'abc', clienteId: '3' })).toEqual({ processoId: 'Vínculo inválido' });
      expect(errosDe({ ...valido, processoId: '7', clienteId: '0' })).toEqual({ clienteId: 'Vínculo inválido' });
    });

    it.each(['0', '-1', '1.5', 'abc'])('recusa o id "%s"', (id) => {
      expect(errosDe({ ...valido, processoId: id })).toEqual({ processoId: 'Vínculo inválido' });
    });
  });

  describe('lembrete', () => {
    it.each([['0', 0], ['1', 1], ['365', 365], [' 7 ', 7]])('aceita "%s"', (lembreteDias, esperado) => {
      expect(compromissoSchema.parse({ ...valido, lembreteDias }).lembreteDias).toBe(esperado);
    });

    it.each([
      ['-1', 'O lembrete não pode ser negativo'],
      ['366', 'O lembrete deve ser de no máximo 365 dias'],
      ['1.5', 'O lembrete deve ser um número inteiro de dias'],
      ['1,5', 'O lembrete deve ser um número inteiro de dias'],
      ['dois', 'O lembrete deve ser um número inteiro de dias'],
    ])('recusa "%s"', (lembreteDias, mensagem) => {
      expect(errosDe({ ...valido, lembreteDias })).toEqual({ lembreteDias: mensagem });
    });
  });

  it('título até 200, local até 300 e descrição até 2000 caracteres, contados depois de aparar', () => {
    expect(errosDe({ ...valido, titulo: ` ${'t'.repeat(200)} `, local: 'l'.repeat(300), descricao: 'd'.repeat(2000) })).toEqual({});
    expect(errosDe({ ...valido, titulo: 't'.repeat(201), local: 'l'.repeat(301), descricao: 'd'.repeat(2001) })).toEqual({
      titulo: 'O título deve ter no máximo 200 caracteres',
      local: 'O local deve ter no máximo 300 caracteres',
      descricao: 'A descrição deve ter no máximo 2000 caracteres',
    });
  });
});

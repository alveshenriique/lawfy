import { describe, expect, it } from 'vitest';
import type { Compromisso } from '../types/compromisso';
import { compromissoSchema } from '../lib/validations/compromisso';
import {
  COMPROMISSO_VAZIO, erroAoSalvarCompromisso, horarioDoCompromisso, MSG_HORA_FINAL, MSG_HORA_INVALIDA, ROTULO_DO_TIPO, textoDoLembrete,
  TIPOS_DE_COMPROMISSO, valoresDoCompromisso,
} from './compromisso';

function compromisso(id: string, data: string, horaInicio: string | null = null): Compromisso {
  return {
    id, tipo: 'reuniao', titulo: `C ${id}`, data, horaInicio, horaFim: null, local: null, descricao: null,
    processoId: null, clienteId: null, lembreteDias: null, criadoEm: '2026-12-20T13:00:00Z',
  };
}

describe('tipos de compromisso', () => {
  it('a lista do form e os rótulos cobrem os mesmos tipos, na ordem do backend', () => {
    expect(TIPOS_DE_COMPROMISSO).toEqual(['audiencia', 'reuniao', 'pericia', 'sustentacao', 'outro']);
    expect(Object.keys(ROTULO_DO_TIPO)).toEqual([...TIPOS_DE_COMPROMISSO]);
  });
});

describe('valores do form', () => {
  it('o compromisso vira texto para o form, com nulo como vazio', () => {
    expect(valoresDoCompromisso(compromisso('a', '2027-01-10'))).toEqual({
      ...COMPROMISSO_VAZIO, tipo: 'reuniao', titulo: 'C a', data: '2027-01-10',
    });
    expect(valoresDoCompromisso({
      ...compromisso('a', '2027-01-10', '09:00'), horaFim: '10:00', local: 'Fórum', descricao: 'Pauta',
      processoId: 7, lembreteDias: 0,
    })).toEqual({
      tipo: 'reuniao', titulo: 'C a', data: '2027-01-10', horaInicio: '09:00', horaFim: '10:00', local: 'Fórum',
      descricao: 'Pauta', processoId: '7', clienteId: '', lembreteDias: '0',
    });
  });

  it('ida e volta pelo form devolve o mesmo compromisso, sem perder o lembrete zero nem o vínculo', () => {
    const original = { ...compromisso('a', '2027-01-10', '09:00'), horaFim: '10:00', clienteId: 4, lembreteDias: 0 };
    expect(compromissoSchema.parse(valoresDoCompromisso(original))).toEqual({
      tipo: 'reuniao', titulo: 'C a', data: '2027-01-10', horaInicio: '09:00', horaFim: '10:00', local: null,
      descricao: null, processoId: null, clienteId: 4, lembreteDias: 0,
    });
  });
});

describe('erroAoSalvarCompromisso', () => {
  const comCliente = { clienteId: 99, processoId: null };
  const comProcesso = { processoId: 7, clienteId: null };
  const semVinculo = { processoId: null, clienteId: null };
  const CONFIRA = 'Confira a agenda antes de tentar de novo, para não duplicar o compromisso.';

  describe('criar sem confirmação do servidor: pode ter gravado', () => {
    it('sem resposta avisa que pode ter sido salvo e pede para conferir a agenda', () => {
      expect(erroAoSalvarCompromisso('criar', null, semVinculo)).toEqual({
        mensagem: `Sem resposta do servidor, e o compromisso pode ter sido salvo mesmo assim. ${CONFIRA}`,
        campos: {},
      });
    });

    it.each([0, 500, 502, 503, 504])('status %s também: o servidor não confirmou', (status) => {
      expect(erroAoSalvarCompromisso('criar', { status, corpo: null }, semVinculo)).toEqual({
        mensagem: `O servidor não confirmou o compromisso, e ele pode ter sido salvo mesmo assim. ${CONFIRA}`,
        campos: {},
      });
    });

    it('editar é idempotente: sem resposta, só pede para tentar de novo', () => {
      for (const resposta of [null, { status: 0, corpo: null }, { status: 504, corpo: null }]) {
        expect(erroAoSalvarCompromisso('editar', resposta, semVinculo))
          .toEqual({ mensagem: 'Não foi possível confirmar a edição agora. Tente de novo.', campos: {} });
      }
    });
  });

  describe('400', () => {
    it('com o campo apontado pela validação da rota, marca o campo com texto daqui, nunca o do servidor', () => {
      const corpo = { error: 'Erro de validação nos dados enviados', details: [
        { campo: 'horaFim', mensagem: 'A hora final deve ser igual ou posterior à inicial' },
        { campo: 'lembreteDias', mensagem: 'detalhe cru' },
      ] };
      expect(erroAoSalvarCompromisso('criar', { status: 400, corpo }, semVinculo)).toEqual({
        mensagem: 'O compromisso não foi salvo. Confira os campos destacados.',
        campos: {
          horaFim: MSG_HORA_FINAL,
          lembreteDias: 'O lembrete deve ser um número inteiro de 0 a 365 dias',
        },
      });
    });

    it('horaFim pela ordem leva a mesma mensagem do form; pelo formato, a do formato', () => {
      const pela = (mensagem: string) => erroAoSalvarCompromisso('criar', {
        status: 400, corpo: { error: 'Erro de validação', details: [{ campo: 'horaFim', mensagem }] },
      }, semVinculo).campos.horaFim;
      expect(pela('A hora final deve ser igual ou posterior à inicial')).toBe(MSG_HORA_FINAL);
      expect(pela('Hora inválida, use HH:MM')).toBe('Hora inválida, use HH:MM');
      expect(pela('')).toBe('Hora inválida, use HH:MM');
    });

    it('a mensagem da hora final é uma só: a do form e a da CHECK (a da rota está no teste acima)', () => {
      expect(compromissoSchema.safeParse({ ...COMPROMISSO_VAZIO, tipo: 'outro', titulo: 'T', data: '2027-01-10', horaInicio: '10:00', horaFim: '09:00' })
        .error?.issues[0].message).toBe(MSG_HORA_FINAL);
      const daCheck = erroAoSalvarCompromisso('editar', { status: 400, corpo: { erro: 'A hora final deve ser igual ou posterior à inicial' } }, semVinculo);
      expect(daCheck.campos.horaFim).toBe(MSG_HORA_FINAL);
    });

    it('a mensagem da hora em formato inválido é uma só: a do form e a do servidor', () => {
      const doForm = compromissoSchema.safeParse({ ...COMPROMISSO_VAZIO, tipo: 'outro', titulo: 'T', data: '2027-01-10', horaInicio: '25:00' })
        .error?.issues[0].message;
      const doServidor = erroAoSalvarCompromisso('criar', {
        status: 400, corpo: { error: 'Erro de validação', details: [{ campo: 'horaInicio', mensagem: 'Hora inválida, use HH:MM' }] },
      }, semVinculo).campos.horaInicio;
      expect(doForm).toBe(MSG_HORA_INVALIDA);
      expect(doServidor).toBe(MSG_HORA_INVALIDA);
    });

    it('campo desconhecido não vira campo do form', () => {
      const corpo = { details: [{ campo: 'processo_id', mensagem: 'x' }, { campo: 'body', mensagem: 'y' }, null] };
      expect(erroAoSalvarCompromisso('editar', { status: 400, corpo }, semVinculo)).toEqual({
        mensagem: 'O compromisso não foi alterado: o servidor recusou os dados. Confira e tente de novo.',
        campos: {},
      });
    });

    it('a CHECK das horas, pelo texto do controller, marca a hora final', () => {
      const corpo = { erro: 'A hora final deve ser igual ou posterior à inicial' };
      expect(erroAoSalvarCompromisso('editar', { status: 400, corpo }, semVinculo).campos)
        .toEqual({ horaFim: MSG_HORA_FINAL });
    });

    it('a CHECK do vínculo duplo marca o cliente', () => {
      const corpo = { erro: 'Vincule o compromisso a um processo ou a um cliente, não aos dois' };
      expect(erroAoSalvarCompromisso('editar', { status: 400, corpo }, comCliente).campos)
        .toEqual({ clienteId: 'Escolha um cliente válido, e só um vínculo' });
    });

    it('sem campo nem caso conhecido, mensagem geral', () => {
      expect(erroAoSalvarCompromisso('criar', { status: 400, corpo: { erro: 'detalhe interno do banco' } }, semVinculo)).toEqual({
        mensagem: 'O compromisso não foi salvo: o servidor recusou os dados. Confira e tente de novo.',
        campos: {},
      });
    });
  });

  describe('403 do vínculo', () => {
    const corpo = { erro: 'Processo ou cliente não encontrado, ou sem permissão' };

    it('com cliente: marca o cliente e orienta trocar para "Nenhum"', () => {
      expect(erroAoSalvarCompromisso('editar', { status: 403, corpo }, comCliente)).toEqual({
        mensagem: 'O compromisso não foi alterado: o processo ou o cliente vinculado não está mais disponível para você. Troque o vínculo para "Nenhum" ou escolha outro, e salve de novo.',
        campos: { clienteId: 'Este cliente não está mais disponível para você; troque o vínculo para "Nenhum" ou escolha outro' },
      });
    });

    it('com processo: marca o processo', () => {
      expect(erroAoSalvarCompromisso('criar', { status: 403, corpo }, comProcesso)).toEqual({
        mensagem: 'O compromisso não foi salvo: o processo ou o cliente vinculado não está mais disponível para você. Troque o vínculo para "Nenhum" ou escolha outro, e salve de novo.',
        campos: { processoId: 'Este processo não está mais disponível para você; troque o vínculo para "Nenhum" ou escolha outro' },
      });
    });

    it('PATCH sem o vínculo no corpo (o gravado foi revogado): só a mensagem geral', () => {
      expect(erroAoSalvarCompromisso('editar', { status: 403, corpo }, { titulo: 'Novo' }).campos).toEqual({});
    });
  });

  it.each([
    [401, 'Sua sessão expirou. Entre de novo para salvar o compromisso.'],
    [404, 'Este compromisso não foi encontrado. Ele pode ter sido excluído; recarregue a agenda.'],
    [409, 'Não foi possível salvar o compromisso. Tente de novo.'],
  ])('%s → mensagem própria, sem o corpo cru', (status, mensagem) => {
    expect(erroAoSalvarCompromisso('editar', { status, corpo: { erro: 'detalhe interno do banco' } }, semVinculo))
      .toEqual({ mensagem, campos: {} });
  });

  it('404 no criar é a rota fora do ar (deploy desencontrado): serviço indisponível, nada de "excluído"', () => {
    expect(erroAoSalvarCompromisso('criar', { status: 404, corpo: { erro: 'Not Found' } }, semVinculo)).toEqual({
      mensagem: 'O serviço de compromissos não está disponível agora. O compromisso não foi salvo; tente de novo em instantes.',
      campos: {},
    });
  });
});

describe('exibição na agenda', () => {
  it('horário: início e fim, só um deles, ou sem hora', () => {
    expect(horarioDoCompromisso({ horaInicio: '09:30', horaFim: '10:30' })).toBe('09:30 às 10:30');
    expect(horarioDoCompromisso({ horaInicio: '09:30', horaFim: null })).toBe('09:30');
    expect(horarioDoCompromisso({ horaInicio: null, horaFim: '18:00' })).toBe('Até 18:00');
    expect(horarioDoCompromisso({ horaInicio: null, horaFim: null })).toBe('Sem hora');
  });

  it('lembrete: sem, no dia, um dia e vários dias antes', () => {
    expect(textoDoLembrete(null)).toBe('Sem lembrete');
    expect(textoDoLembrete(0)).toBe('No dia');
    expect(textoDoLembrete(1)).toBe('1 dia antes');
    expect(textoDoLembrete(365)).toBe('365 dias antes');
  });
});

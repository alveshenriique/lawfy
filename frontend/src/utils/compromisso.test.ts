import { describe, expect, it } from 'vitest';
import type { Compromisso } from '../types/compromisso';
import { compromissoSchema } from '../lib/validations/compromisso';
import {
  COMPROMISSO_VAZIO, erroAoRemoverCompromisso, erroAoSalvarCompromisso, horarioDoCompromisso, MSG_HORA_FINAL, MSG_HORA_INVALIDA, ROTULO_DO_TIPO, textoDoLembrete,
  opcoesDeClientes, opcoesDeProcessos, TIPOS_DE_COMPROMISSO, valoresDoCompromisso,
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

describe('erroAoRemoverCompromisso', () => {
  const PODE_NAO_TER = 'o compromisso pode não ter sido excluído. Confira a agenda antes de tentar de novo.';

  it('sem resposta, ou erro fora do HTTP: pode não ter sido excluído, confira a agenda', () => {
    expect(erroAoRemoverCompromisso(null)).toBe(`Sem resposta do servidor, e ${PODE_NAO_TER}`);
    expect(erroAoRemoverCompromisso({ status: 0, corpo: null })).toBe(`Sem resposta do servidor, e ${PODE_NAO_TER}`);
  });

  it.each([500, 502, 503])('%i: o servidor não confirmou, e pode não ter sido excluído', status => {
    expect(erroAoRemoverCompromisso({ status, corpo: { erro: 'connection reset' } }))
      .toBe(`O servidor não confirmou a exclusão, e ${PODE_NAO_TER}`);
  });

  it('404: já não existe, recarregue a agenda', () => {
    expect(erroAoRemoverCompromisso({ status: 404, corpo: { erro: 'Compromisso não encontrado' } }))
      .toBe('Este compromisso já não existe. Recarregue a agenda.');
  });

  it('403: sem permissão', () => {
    expect(erroAoRemoverCompromisso({ status: 403, corpo: null })).toBe('Você não tem permissão para excluir este compromisso.');
  });

  it.each([400, 401, 409, 422])('%i e o resto: mensagem geral, nunca o texto do servidor', status => {
    const mensagem = erroAoRemoverCompromisso({ status, corpo: { erro: 'violates row-level security policy' } });
    expect(mensagem).toBe('Não foi possível excluir o compromisso. Tente de novo.');
    expect(mensagem).not.toMatch(/row-level/);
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

describe('opções de vínculo', () => {
  const cliente = (id: number, nome: string, extra: Partial<Parameters<typeof opcoesDeClientes>[0][number]> = {}) => ({
    id, nome, cpf_cnpj: '', criado_em: '2026-11-10T15:00:00Z', ...extra,
  });

  it('clientes pelo nome, em ordem alfabética do português', () => {
    expect(opcoesDeClientes([cliente(3, 'Zélia'), cliente(1, 'Álvaro'), cliente(2, 'Bruna')])).toEqual([
      { id: 1, rotulo: 'Álvaro' }, { id: 2, rotulo: 'Bruna' }, { id: 3, rotulo: 'Zélia' },
    ]);
  });

  it('dois clientes de mesmo nome: o CPF ou CNPJ os distingue', () => {
    expect(opcoesDeClientes([
      cliente(1, 'Ana Souza', { cpf_cnpj: '52998224725' }),
      cliente(2, 'Ana Souza', { cpf_cnpj: '11222333000181' }),
      cliente(3, 'Bruno Dias', { cpf_cnpj: '39053344705' }),
    ])).toEqual([
      { id: 2, rotulo: 'Ana Souza · CNPJ 11.222.333/0001-81' },
      { id: 1, rotulo: 'Ana Souza · CPF 529.982.247-25' },
      // Nome que não se repete fica só com o nome.
      { id: 3, rotulo: 'Bruno Dias' },
    ]);
  });

  it('documento já mascarado ou fora do tamanho ainda distingue', () => {
    expect(opcoesDeClientes([
      cliente(1, 'Ana', { cpf_cnpj: '529.982.247-25' }), cliente(2, 'Ana', { cpf_cnpj: '12345' }),
    ]).map(o => o.rotulo)).toEqual(['Ana · CPF 529.982.247-25', 'Ana · documento 12345']);
  });

  it('o mesmo CPF gravado com e sem máscara (o banco aceita os dois): a data do cadastro distingue', () => {
    expect(opcoesDeClientes([
      cliente(1, 'Ana', { cpf_cnpj: '52998224725', criado_em: '2026-11-10T15:00:00Z' }),
      cliente(2, 'Ana', { cpf_cnpj: '529.982.247-25', criado_em: '2026-11-12T15:00:00Z' }),
    ]).map(o => o.rotulo)).toEqual([
      'Ana · CPF 529.982.247-25 · cadastrado em 10/11/2026',
      'Ana · CPF 529.982.247-25 · cadastrado em 12/11/2026',
    ]);
  });

  it('mesmo nome sem documento: a data do cadastro, e a hora se a data também se repete', () => {
    expect(opcoesDeClientes([
      cliente(1, 'Ana', { criado_em: '2026-11-10T15:00:00Z' }),
      cliente(2, 'Ana', { criado_em: '2026-11-10T18:30:00Z' }),
      cliente(3, 'Ana', { criado_em: '2026-11-12T15:00:00Z' }),
    ]).map(o => o.rotulo)).toEqual([
      'Ana · cadastrado em 10/11/2026 às 12:00',
      'Ana · cadastrado em 10/11/2026 às 15:30',
      'Ana · cadastrado em 12/11/2026',
    ]);
  });

  type ProcessoDeTeste = Parameters<typeof opcoesDeProcessos>[0][number];
  const processo = (id: number, extra: Partial<ProcessoDeTeste> = {}): ProcessoDeTeste => ({
    id, numero_processo: null, nome_partes: null, tipo: 'extrajudicial', status: 'ativo',
    criado_em: '2026-11-10T15:00:00Z', clientes: { nome: 'Bruna' }, devedores: [], ...extra,
  });
  const rotulos = (lista: ProcessoDeTeste[]) => opcoesDeProcessos(lista).map(o => o.rotulo);

  it('processos pelo nome do cliente, o número e a situação, em ordem do cliente', () => {
    expect(opcoesDeProcessos([
      processo(9, { numero_processo: '0002-00.2026.8.13.0024', tipo: 'judicial', clientes: { nome: 'Zélia' } }),
      processo(4, { numero_processo: '0001-00.2026.8.13.0024', tipo: 'judicial', status: 'encerrado', clientes: { nome: 'Álvaro' } }),
    ])).toEqual([
      { id: 4, rotulo: 'Álvaro · 0001-00.2026.8.13.0024 · Encerrado' },
      { id: 9, rotulo: 'Zélia · 0002-00.2026.8.13.0024 · Ativo' },
    ]);
  });

  it('a situação fica no rótulo: ativo, arquivado e encerrado, sem esconder nenhum', () => {
    expect(rotulos([
      processo(1, { numero_processo: 'A' }), processo(2, { numero_processo: 'B', status: 'arquivado' }),
      processo(3, { numero_processo: 'C', status: 'encerrado' }),
    ])).toEqual(['Bruna · A · Ativo', 'Bruna · B · Arquivado', 'Bruna · C · Encerrado']);
  });

  it('dois processos do mesmo cliente sem número: a parte contrária os distingue', () => {
    expect(rotulos([
      processo(1, { devedores: [{ nome: 'Construtora Alfa' }] }),
      processo(2, { devedores: [{ nome: 'Banco Beta' }] }),
    ])).toEqual([
      'Bruna · Extrajudicial, contra Banco Beta · Ativo',
      'Bruna · Extrajudicial, contra Construtora Alfa · Ativo',
    ]);
  });

  it('muitas partes contrárias: as duas primeiras em ordem alfabética e quantas mais', () => {
    expect(rotulos([processo(1, { devedores: [{ nome: 'Dora' }, { nome: 'Carla' }, { nome: 'Álvaro' }, { nome: 'Bia' }] })]))
      .toEqual(['Bruna · Extrajudicial, contra Álvaro, Bia e mais 2 · Ativo']);
  });

  it('o rótulo não depende da ordem em que as partes vêm da API', () => {
    const partes = [{ nome: 'Carla' }, { nome: 'Álvaro' }, { nome: 'Bia' }];
    expect(rotulos([processo(1, { devedores: partes })])).toEqual(rotulos([processo(1, { devedores: [...partes].reverse() })]));
  });

  it('sem parte contrária visível, a observação sobre as partes, encurtada', () => {
    expect(rotulos([
      processo(1, { nome_partes: 'Cobrança do aluguel do imóvel da rua das Flores, número 120, apartamento 3' }),
      processo(2, { nome_partes: 'Acordo com o síndico' }),
    ])).toEqual([
      'Bruna · Extrajudicial, Acordo com o síndico · Ativo',
      'Bruna · Extrajudicial, Cobrança do aluguel do imóvel da rua da… · Ativo',
    ]);
  });

  it('sem número, parte nem observação: os iguais ganham a data do cadastro, no dia de São Paulo', () => {
    expect(rotulos([
      processo(1, { criado_em: '2026-11-09T15:00:00Z' }),
      // 01h30 de 11/11 em UTC ainda é 10/11 em São Paulo.
      processo(2, { criado_em: '2026-11-11T01:30:00Z' }),
      processo(3, { criado_em: '2026-11-12T15:00:00Z' }),
    ])).toEqual([
      'Bruna · Extrajudicial, sem número · Ativo · cadastrado em 09/11/2026',
      'Bruna · Extrajudicial, sem número · Ativo · cadastrado em 10/11/2026',
      'Bruna · Extrajudicial, sem número · Ativo · cadastrado em 12/11/2026',
    ]);
  });

  it('dois processos iguais cadastrados no mesmo dia: a hora do cadastro, de São Paulo, os distingue; o id não aparece', () => {
    const r = rotulos([
      processo(1, { criado_em: '2026-11-10T13:05:00Z' }),
      processo(2, { criado_em: '2026-11-10T19:40:00Z' }),
    ]);
    expect(r).toEqual([
      'Bruna · Extrajudicial, sem número · Ativo · cadastrado em 10/11/2026 às 10:05',
      'Bruna · Extrajudicial, sem número · Ativo · cadastrado em 10/11/2026 às 16:40',
    ]);
    expect(r.some(x => x.includes('código'))).toBe(false);
  });

  it('o rótulo que não se repete não ganha data', () => {
    expect(rotulos([processo(1), processo(2, { status: 'arquivado' })]))
      .toEqual(['Bruna · Extrajudicial, sem número · Arquivado', 'Bruna · Extrajudicial, sem número · Ativo']);
  });

  it('combinações ruins ainda dão opções únicas, se o cadastro foi em minutos diferentes', () => {
    const lista = [
      processo(1, { criado_em: '2026-11-10T13:00:00Z' }), processo(2, { criado_em: '2026-11-10T13:01:00Z' }),
      processo(5, { devedores: [{ nome: 'X' }], criado_em: '2026-11-10T13:00:00Z' }),
      processo(6, { devedores: [{ nome: 'X' }], criado_em: '2026-11-11T13:00:00Z' }),
      processo(7, { numero_processo: 'N', criado_em: '2026-11-10T13:00:00Z' }),
      processo(8, { numero_processo: 'N', criado_em: '2026-12-10T13:00:00Z' }),
      processo(9, { clientes: undefined }),
    ];
    expect(new Set(rotulos(lista)).size).toBe(lista.length);
  });

  it('sem data de cadastro válida, os iguais ficam iguais: não se inventa diferença', () => {
    expect(rotulos([processo(1, { criado_em: 'inválido' }), processo(2, { criado_em: 'inválido' })]))
      .toEqual(['Bruna · Extrajudicial, sem número · Ativo', 'Bruna · Extrajudicial, sem número · Ativo']);
  });

  it('processo com o cliente fora do alcance ainda aparece', () => {
    expect(rotulos([processo(2, { numero_processo: '0003-00.2026.8.13.0024', tipo: 'judicial', clientes: undefined })]))
      .toEqual(['Cliente não visível · 0003-00.2026.8.13.0024 · Ativo']);
  });

  it('rótulo idêntico até no minuto do cadastro (o resto que não se distingue): o menor id primeiro', () => {
    expect(opcoesDeClientes([cliente(7, 'Ana'), cliente(2, 'Ana')]).map(o => o.id)).toEqual([2, 7]);
  });

  it('sem nada carregado, nenhuma opção', () => {
    expect(opcoesDeClientes([])).toEqual([]);
    expect(opcoesDeProcessos([])).toEqual([]);
  });
});

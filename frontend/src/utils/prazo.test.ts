import { AxiosError, AxiosHeaders, type AxiosResponse } from 'axios';
import { describe, expect, it } from 'vitest';
import type { PrazoDaIntimacao, StatusPrazo, TipoContagem } from '../types/intimacao';
import {
  DIAS_MAXIMOS, erroAoAbrirPrazo, erroAoEditarPrazo, erroAoRemoverPrazo, paraEdicaoDePrazo, paraNovoPrazo, respostaDoErro,
  resumoDoPrazo, situacaoDoPrazo, valoresDoPrazo,
} from './prazo';

function prazo(extra: Partial<PrazoDaIntimacao> = {}): PrazoDaIntimacao {
  return {
    id: 'p1', descricao: null, dias: 15, tipo_contagem: 'uteis',
    data_inicio: '2026-12-22', data_fim: '2027-01-29', status: 'aberto', responsavel: null, calendario_confirmado: false,
    ...extra,
  };
}

describe('resumoDoPrazo', () => {
  it.each([
    { dias: 15, tipo: 'uteis', detalhe: 'Início em 22/12/2026 · 15 dias úteis' },
    { dias: 1, tipo: 'uteis', detalhe: 'Início em 22/12/2026 · 1 dia útil' },
    { dias: 30, tipo: 'corridos', detalhe: 'Início em 22/12/2026 · 30 dias corridos' },
    { dias: 1, tipo: 'corridos', detalhe: 'Início em 22/12/2026 · 1 dia corrido' },
  ] as { dias: number; tipo: TipoContagem; detalhe: string }[])('$dias $tipo', ({ dias, tipo, detalhe }) => {
    expect(resumoDoPrazo(prazo({ dias, tipo_contagem: tipo }))).toEqual({ vencimento: 'Vence em 29/01/2027', detalhe });
  });

  it('formata o vencimento na virada de ano e o início no fim do mês', () => {
    expect(resumoDoPrazo(prazo({ data_inicio: '2026-12-31', data_fim: '2027-01-01' })))
      .toEqual({ vencimento: 'Vence em 01/01/2027', detalhe: 'Início em 31/12/2026 · 15 dias úteis' });
  });
});

describe('situacaoDoPrazo', () => {
  const HOJE = '2026-12-23';
  it.each([
    { status: 'aberto', data_fim: '2027-01-10', esperado: { tipo: 'aberto', rotulo: 'Aberto' } },
    { status: 'aberto', data_fim: '2026-12-23', esperado: { tipo: 'aberto', rotulo: 'Aberto' } },
    { status: 'aberto', data_fim: '2026-12-22', esperado: { tipo: 'vencido', rotulo: 'Vencido' } },
    { status: 'cumprido', data_fim: '2026-12-01', esperado: { tipo: 'cumprido', rotulo: 'Cumprido' } },
    { status: 'perdido', data_fim: '2026-12-01', esperado: { tipo: 'perdido', rotulo: 'Perdido' } },
  ] as { status: StatusPrazo; data_fim: string; esperado: object }[])('$status com vencimento $data_fim', ({ status, data_fim, esperado }) => {
    expect(situacaoDoPrazo(prazo({ status, data_fim }), HOJE)).toEqual(esperado);
  });
});

describe('paraNovoPrazo', () => {
  it('manda descrição e responsável quando preenchidos', () => {
    expect(paraNovoPrazo({ dias: 15, tipoContagem: 'uteis', descricao: 'Contestação', responsavel: 'Ana' }))
      .toEqual({ dias: 15, tipoContagem: 'uteis', descricao: 'Contestação', responsavel: 'Ana' });
  });

  it('não manda descrição nem responsável vazios', () => {
    expect(paraNovoPrazo({ dias: 5, tipoContagem: 'corridos', descricao: '', responsavel: '' }))
      .toEqual({ dias: 5, tipoContagem: 'corridos' });
  });
});

describe('erroAoAbrirPrazo', () => {
  const INCERTO_SEM_RESPOSTA = 'Sem resposta do servidor, e o prazo pode ter sido aberto mesmo assim. '
    + 'Recarregue a página antes de tentar de novo, para não duplicar o prazo.';
  const INCERTO_COM_STATUS = 'O servidor não confirmou o prazo, e ele pode ter sido aberto mesmo assim. '
    + 'Recarregue a página antes de tentar de novo, para não duplicar o prazo.';

  it('sem resposta (rede, timeout): incerto, pede para recarregar', () => {
    expect(erroAoAbrirPrazo(null)).toEqual({ mensagem: INCERTO_SEM_RESPOSTA, campos: {} });
  });

  it.each([502, 504, 501, 599, 0])('status %i: incerto, o insert pode ter gravado', (status) => {
    expect(erroAoAbrirPrazo({ status, corpo: '<html>Bad Gateway</html>' })).toEqual({ mensagem: INCERTO_COM_STATUS, campos: {} });
  });

  it.each([400, 401, 404, 500, 503])('status %i é definitivo: diz que o prazo não foi aberto e não pede recarga', (status) => {
    const { mensagem } = erroAoAbrirPrazo({ status, corpo: { erro: 'Calendário de 2032 não cadastrado' } });
    expect(mensagem).not.toContain('pode ter sido aberto');
    expect(mensagem).not.toContain('Recarregue a página');
  });

  it('400 de validação aponta os campos conhecidos, com texto daqui', () => {
    const corpo = {
      error: 'Erro de validação nos dados enviados',
      details: [
        { campo: 'dias', mensagem: 'Too big: expected number to be <=3650' },
        { campo: 'descricao', mensagem: 'Too big: expected string to have <=500 characters' },
      ],
    };
    expect(erroAoAbrirPrazo({ status: 400, corpo })).toEqual({
      mensagem: 'O prazo não foi aberto. Confira os campos destacados.',
      campos: {
        dias: `O prazo deve ser um número inteiro de 1 a ${DIAS_MAXIMOS} dias.`,
        descricao: 'A descrição deve ter no máximo 500 caracteres.',
      },
    });
  });

  it.each([
    { campo: 'tipoContagem', esperado: 'Escolha a contagem em dias úteis ou corridos.' },
    { campo: 'responsavel', esperado: 'O responsável deve ter no máximo 200 caracteres.' },
  ])('400 no campo $campo', ({ campo, esperado }) => {
    expect(erroAoAbrirPrazo({ status: 400, corpo: { details: [{ campo, mensagem: 'x' }] } }).campos)
      .toEqual({ [campo]: esperado });
  });

  it('400 só em campo desconhecido, como o id da rota, vira mensagem geral sem campo', () => {
    expect(erroAoAbrirPrazo({ status: 400, corpo: { details: [{ campo: 'id', mensagem: 'ID da intimação inválido' }] } }))
      .toEqual({ mensagem: 'O prazo não foi aberto: o servidor recusou os dados. Confira e tente de novo.', campos: {} });
  });

  it('400 de campo que nem é texto não quebra', () => {
    expect(erroAoAbrirPrazo({ status: 400, corpo: { details: [null, 7, { campo: 3 }] } }).campos).toEqual({});
  });

  it.each(['constructor', 'toString', '__proto__', 'hasOwnProperty'])('400 com campo "%s", chave do protótipo, não vira campo', (campo) => {
    expect(erroAoAbrirPrazo({ status: 400, corpo: { details: [{ campo, mensagem: 'x' }] } })).toEqual({
      mensagem: 'O prazo não foi aberto: o servidor recusou os dados. Confira e tente de novo.',
      campos: {},
    });
  });

  it('400 de intimação sem data', () => {
    const corpo = { erro: 'A intimação não tem data de disponibilização; o prazo não pode ser calculado' };
    expect(erroAoAbrirPrazo({ status: 400, corpo }).mensagem)
      .toBe('Esta intimação chegou do DJEN sem data de disponibilização, então o prazo não pode ser calculado.');
  });

  it('400 de UF inválida', () => {
    const corpo = { erro: 'A UF da OAB desta intimação é inválida; corrija o cadastro da OAB para calcular o prazo' };
    expect(erroAoAbrirPrazo({ status: 400, corpo }).mensagem)
      .toBe('A UF da OAB desta intimação é inválida. Corrija o cadastro da OAB para calcular o prazo.');
  });

  it('400 com erro cru do banco não mostra o corpo', () => {
    const corpo = { erro: 'new row violates row-level security policy for table "prazo"' };
    const { mensagem } = erroAoAbrirPrazo({ status: 400, corpo });
    expect(mensagem).toBe('O prazo não foi aberto: o servidor recusou os dados. Confira e tente de novo.');
    expect(mensagem).not.toContain('row-level');
  });

  it('401: sessão expirada', () => {
    expect(erroAoAbrirPrazo({ status: 401, corpo: { erro: 'Token inválido' } }).mensagem)
      .toBe('Sua sessão expirou. Entre de novo para abrir o prazo.');
  });

  it('404: intimação não encontrada', () => {
    expect(erroAoAbrirPrazo({ status: 404, corpo: { erro: 'Intimação não encontrada' } }).mensagem)
      .toBe('Intimação não encontrada. Ela pode ter sido removida; recarregue a página.');
  });

  it('503 diz o ano do calendário que falta', () => {
    const corpo = { erro: 'Calendário de 2032 não cadastrado; o prazo não foi calculado' };
    expect(erroAoAbrirPrazo({ status: 503, corpo }).mensagem).toBe(
      'O calendário de feriados de 2032 ainda não foi cadastrado, então o vencimento não pode ser calculado. O prazo não foi aberto.',
    );
  });

  it.each([
    { caso: 'página HTML da borda (deploy)', corpo: '<html>Service Unavailable</html>' },
    { caso: 'JSON sem o texto do calendário', corpo: { erro: 'Serviço indisponível' } },
    { caso: 'sem corpo', corpo: null },
  ])('503 que não é do calendário cai na mensagem genérica: $caso', ({ corpo }) => {
    const { mensagem } = erroAoAbrirPrazo({ status: 503, corpo });
    expect(mensagem).toBe('Não foi possível abrir o prazo. Tente de novo.');
    expect(mensagem).not.toMatch(/calendário/i);
  });

  it.each([
    { caso: 'calendário incompleto', corpo: { erro: 'O calendário de feriados veio incompleto; o prazo não foi calculado' } },
    { caso: 'vencimento fora da janela', corpo: { erro: 'O vencimento passou da janela do calendário; o prazo não foi calculado' } },
    { caso: 'corpo que não é JSON', corpo: '<html>Internal Server Error</html>' },
  ])('500 dos guards: $caso', ({ corpo }) => {
    expect(erroAoAbrirPrazo({ status: 500, corpo })).toEqual({
      mensagem: 'O vencimento não pôde ser calculado com segurança agora. O prazo não foi aberto; tente de novo em instantes.',
      campos: {},
    });
  });

  it.each([403, 409, 429])('status %i sem regra própria cai na mensagem genérica', (status) => {
    expect(erroAoAbrirPrazo({ status, corpo: { erro: 'qualquer coisa crua' } }).mensagem)
      .toBe('Não foi possível abrir o prazo. Tente de novo.');
  });
});

describe('respostaDoErro', () => {
  function respostaHttp(status: number, data: unknown): AxiosResponse {
    return { status, statusText: '', data, headers: {}, config: { headers: new AxiosHeaders() } };
  }

  it('erro do axios com resposta: status e corpo', () => {
    const erro = new AxiosError('falhou', 'ERR_BAD_REQUEST', undefined, undefined, respostaHttp(503, { erro: 'Calendário de 2032 não cadastrado' }));
    expect(respostaDoErro(erro)).toEqual({ status: 503, corpo: { erro: 'Calendário de 2032 não cadastrado' } });
  });

  it.each([
    { caso: 'sem conexão', codigo: AxiosError.ERR_NETWORK },
    { caso: 'timeout', codigo: AxiosError.ECONNABORTED },
    { caso: 'timeout do navegador', codigo: AxiosError.ETIMEDOUT },
  ])('erro do axios sem resposta ($caso): null, falha incerta', ({ codigo }) => {
    expect(respostaDoErro(new AxiosError('sem resposta', codigo))).toBeNull();
  });

  it.each([
    { caso: 'Error comum', erro: new Error('bug') },
    { caso: 'texto', erro: 'falhou' },
    { caso: 'undefined', erro: undefined },
  ])('falha que não veio do HTTP ($caso): status 0', ({ erro }) => {
    expect(respostaDoErro(erro)).toEqual({ status: 0, corpo: null });
  });

  it('ponta a ponta: sem conexão e status 0 dão mensagem incerta, 503 dá mensagem definitiva', () => {
    expect(erroAoAbrirPrazo(respostaDoErro(new AxiosError('x', AxiosError.ERR_NETWORK))).mensagem).toContain('pode ter sido aberto');
    expect(erroAoAbrirPrazo(respostaDoErro(new Error('bug'))).mensagem).toContain('pode ter sido aberto');
    const erro503 = new AxiosError('x', 'ERR_BAD_RESPONSE', undefined, undefined, respostaHttp(503, { erro: 'Calendário de 2032 não cadastrado' }));
    expect(erroAoAbrirPrazo(respostaDoErro(erro503)).mensagem).toContain('O prazo não foi aberto');
  });
});

describe('paraEdicaoDePrazo e valoresDoPrazo', () => {
  it('manda todos os campos, com texto vazio como null para apagar', () => {
    expect(paraEdicaoDePrazo({ dias: 10, tipoContagem: 'corridos', descricao: '', responsavel: 'Fulana' }))
      .toEqual({ dias: 10, tipoContagem: 'corridos', descricao: null, responsavel: 'Fulana' });
  });

  it('o prazo vira os valores do form, com null como texto vazio', () => {
    const prazo: PrazoDaIntimacao = {
      id: 'p1', descricao: null, dias: 15, tipo_contagem: 'uteis', data_inicio: '2026-12-02', data_fim: '2026-12-22',
      status: 'aberto', responsavel: 'Fulana', calendario_confirmado: false,
    };
    expect(valoresDoPrazo(prazo)).toEqual({ dias: '15', tipoContagem: 'uteis', descricao: '', responsavel: 'Fulana' });
  });
});

describe('erroAoEditarPrazo', () => {
  const REPETIR = 'Não foi possível confirmar a edição agora. Tente de novo.';

  it.each([null, { status: 0, corpo: null }, { status: 502, corpo: '<html/>' }, { status: 504, corpo: null }])(
    'sem resposta ou falha da borda (%j): repetir é seguro, a edição é idempotente',
    (resposta) => {
      expect(erroAoEditarPrazo(resposta)).toEqual({ mensagem: REPETIR, campos: {} });
    },
  );

  it('400 de validação aponta os campos conhecidos, com texto daqui', () => {
    const { mensagem, campos } = erroAoEditarPrazo({
      status: 400, corpo: { error: 'x', details: [{ campo: 'dias', mensagem: 'cru' }, { campo: 'body', mensagem: 'cru' }] },
    });
    expect(mensagem).toBe('O prazo não foi alterado. Confira os campos destacados.');
    expect(campos).toEqual({ dias: `O prazo deve ser um número inteiro de 1 a ${DIAS_MAXIMOS} dias.` });
  });

  it('400 sem campo conhecido: mensagem geral, sem o corpo cru', () => {
    const { mensagem, campos } = erroAoEditarPrazo({ status: 400, corpo: { erro: 'detalhe interno do banco' } });
    expect(mensagem).toBe('O prazo não foi alterado: o servidor recusou os dados. Confira e tente de novo.');
    expect(mensagem).not.toContain('detalhe interno');
    expect(campos).toEqual({});
  });

  it.each([
    [401, 'Sua sessão expirou. Entre de novo para editar o prazo.'],
    [404, 'Este prazo não foi encontrado. Ele pode ter sido excluído; recarregue a página.'],
    [500, 'O novo vencimento não pôde ser calculado com segurança agora. O prazo não foi alterado; tente de novo em instantes.'],
    [418, 'Não foi possível editar o prazo. Tente de novo.'],
  ])('status %i', (status, esperado) => {
    expect(erroAoEditarPrazo({ status, corpo: { erro: 'cru' } }).mensagem).toBe(esperado);
  });

  it('503 diz o ano do calendário que falta; sem o texto do calendário, cai na genérica', () => {
    expect(erroAoEditarPrazo({ status: 503, corpo: { erro: 'Calendário de 2032 não cadastrado; o prazo não foi calculado' } }).mensagem)
      .toBe('O calendário de feriados de 2032 ainda não foi cadastrado, então o novo vencimento não pode ser calculado. O prazo não foi alterado.');
    expect(erroAoEditarPrazo({ status: 503, corpo: '<html/>' }).mensagem).toBe('Não foi possível editar o prazo. Tente de novo.');
  });
});

describe('erroAoRemoverPrazo', () => {
  it.each([
    [null, 'Não foi possível confirmar a exclusão agora. Tente de novo.'],
    [{ status: 0, corpo: null }, 'Não foi possível confirmar a exclusão agora. Tente de novo.'],
    [{ status: 500, corpo: { erro: 'cru' } }, 'Não foi possível confirmar a exclusão agora. Tente de novo.'],
    [{ status: 401, corpo: null }, 'Sua sessão expirou. Entre de novo para excluir o prazo.'],
    [{ status: 404, corpo: null }, 'Este prazo não foi encontrado. Ele pode já ter sido excluído; recarregue a página.'],
    [{ status: 400, corpo: { erro: 'cru' } }, 'Não foi possível excluir o prazo. Tente de novo.'],
  ])('%j', (resposta, esperado) => {
    expect(erroAoRemoverPrazo(resposta)).toBe(esperado);
  });
});

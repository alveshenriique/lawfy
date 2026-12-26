import { describe, expect, it } from 'vitest';
import type { Compromisso } from '../types/compromisso';
import type { PrazoDaAgenda } from '../types/intimacao';
import { agruparPorUrgencia, contagemDoGrupo, somarDias } from './agenda';
import {
  diaDaBusca,
  DIAS_DA_LISTA, diaDaSemana, itensDaAgenda, itensNoPeriodo, itensPorDia, mesDe, periodoDaLista, periodoDoMes,
  PODE_HAVER_PRAZOS, prazosCompletosAte, resumoDoDia, rotuloDoDia, rotuloDoMes, semanasDoMes, somarMeses, vencidosEmAberto,
  type ItemDaAgenda,
} from './calendario';
import { hojeEmSaoPaulo } from './formatters';

function prazo(id: string, dataFim: string, descricao: string | null = `Prazo ${id}`, comIntimacao = true): PrazoDaAgenda {
  return {
    id, intimacao_id: `int-${id}`, criado_em: '2026-12-01T12:00:00Z', descricao, dias: 15,
    tipo_contagem: 'uteis', data_inicio: '2026-12-01', data_fim: dataFim, status: 'aberto', responsavel: null,
    calendario_confirmado: false,
    intimacao: comIntimacao
      ? {
        id: `int-${id}`, numero_processo: null, numero_processo_mascara: `000${id}-00.2026.8.13.0024`, sigla_tribunal: 'TJMG',
        nome_orgao: null, tipo_comunicacao: 'Intimação', data_disponibilizacao: '2026-12-01', processos: null,
      }
      : null,
  };
}

function compromisso(id: string, data: string, horaInicio: string | null = null, titulo = `Compromisso ${id}`): Compromisso {
  return {
    id, tipo: 'reuniao', titulo, data, horaInicio, horaFim: null, local: null, descricao: null,
    processoId: null, clienteId: null, lembreteDias: null, criadoEm: '2026-12-20T13:00:00Z',
  };
}

const chaves = (itens: ItemDaAgenda[]) => itens.map(i => i.chave);
const HOJE = '2026-12-23';

describe('itensDaAgenda: juntar prazos e compromissos', () => {
  it('as duas fontes viram um item só, com tipo, data, hora, título, urgência e destino', () => {
    const [p, c] = itensDaAgenda([prazo('1', '2026-12-24')], [compromisso('a', '2026-12-25', '09:30', 'Audiência')], HOJE);
    expect(p).toMatchObject({
      tipo: 'prazo', chave: 'prazo:1', data: '2026-12-24', hora: null, titulo: 'Prazo 1', urgencia: 'semana',
      destino: '/intimacoes?intimacao=int-1',
    });
    expect(c).toMatchObject({
      tipo: 'compromisso', chave: 'compromisso:a', data: '2026-12-25', hora: '09:30', titulo: 'Audiência', urgencia: null,
      destino: null,
    });
  });

  it('a chave separa prazo e compromisso de mesmo id', () => {
    expect(chaves(itensDaAgenda([prazo('7', '2026-12-24')], [compromisso('7', '2026-12-24')], HOJE)))
      .toEqual(['prazo:7', 'compromisso:7']);
  });

  it('sem fontes, nenhum item', () => {
    expect(itensDaAgenda([], [], HOJE)).toEqual([]);
  });

  it('só prazos ou só compromissos também servem', () => {
    expect(chaves(itensDaAgenda([prazo('1', '2026-12-24')], [], HOJE))).toEqual(['prazo:1']);
    expect(chaves(itensDaAgenda([], [compromisso('a', '2026-12-24')], HOJE))).toEqual(['compromisso:a']);
  });

  it('a urgência do prazo vem do hoje recebido', () => {
    const urgencias = itensDaAgenda(
      [prazo('v', '2026-12-22'), prazo('h', '2026-12-23'), prazo('s', '2026-12-30'), prazo('d', '2026-12-31')], [], HOJE,
    ).map(i => [i.chave, i.urgencia]);
    expect(urgencias).toEqual([['prazo:v', 'vencidos'], ['prazo:h', 'hoje'], ['prazo:s', 'semana'], ['prazo:d', 'depois']]);
  });

  it('prazo sem descrição leva o número do processo; sem intimação visível, só "Prazo"', () => {
    const [comNumero, semIntimacao, emBranco] = itensDaAgenda(
      [prazo('1', '2026-12-24', null), prazo('2', '2026-12-25', null, false), prazo('3', '2026-12-26', '   ')], [], HOJE,
    );
    expect(comNumero.titulo).toBe('Prazo do processo 0001-00.2026.8.13.0024');
    expect(semIntimacao.titulo).toBe('Prazo');
    expect(emBranco.titulo).toBe('Prazo do processo 0003-00.2026.8.13.0024');
  });

  it('prazo sem intimação visível leva à agenda de prazos', () => {
    expect(itensDaAgenda([prazo('1', '2026-12-24', 'P', false)], [], HOJE)[0].destino).toBe('/prazos');
  });

  it('o id da intimação vai codificado na rota', () => {
    const p = { ...prazo('1', '2026-12-24'), intimacao_id: 'a b&c' };
    expect(itensDaAgenda([p], [], HOJE)[0].destino).toBe('/intimacoes?intimacao=a%20b%26c');
  });
});

describe('itensDaAgenda: ordem', () => {
  it('entre dias, pela data, virando mês e ano', () => {
    const itens = itensDaAgenda(
      [prazo('3', '2027-01-02'), prazo('1', '2026-11-30')],
      [compromisso('b', '2026-12-31', '08:00'), compromisso('a', '2026-12-01', '23:00')],
      HOJE,
    );
    expect(itens.map(i => i.data)).toEqual(['2026-11-30', '2026-12-01', '2026-12-31', '2027-01-02']);
  });

  it('no dia: prazo, compromisso sem hora e depois os com hora, pela hora', () => {
    const itens = itensDaAgenda(
      [prazo('p', '2026-12-24')],
      [
        compromisso('tarde', '2026-12-24', '14:30'),
        compromisso('sem-hora', '2026-12-24'),
        compromisso('manha', '2026-12-24', '08:00'),
        compromisso('meio-dia', '2026-12-24', '12:00'),
      ],
      HOJE,
    );
    expect(chaves(itens)).toEqual([
      'prazo:p', 'compromisso:sem-hora', 'compromisso:manha', 'compromisso:meio-dia', 'compromisso:tarde',
    ]);
  });

  it('empate na faixa e na hora: pelo título, em português, e depois pela chave', () => {
    const itens = itensDaAgenda(
      [prazo('2', '2026-12-24', 'Recurso'), prazo('1', '2026-12-24', 'Apelação')],
      [
        compromisso('z', '2026-12-24', '10:00', 'Ética'),
        compromisso('y', '2026-12-24', '10:00', 'Embargos'),
        compromisso('x2', '2026-12-24', '10:00', 'Fórum'),
        compromisso('x1', '2026-12-24', '10:00', 'Fórum'),
      ],
      HOJE,
    );
    expect(chaves(itens)).toEqual([
      'prazo:1', 'prazo:2', 'compromisso:y', 'compromisso:z', 'compromisso:x1', 'compromisso:x2',
    ]);
  });

  it('a ordem não depende da ordem das fontes', () => {
    const prazos = [prazo('1', '2026-12-24'), prazo('2', '2026-12-24'), prazo('3', '2026-12-26')];
    const compromissos = [compromisso('a', '2026-12-24', '09:00'), compromisso('b', '2026-12-24'), compromisso('c', '2026-12-25', '07:00')];
    const esperado = chaves(itensDaAgenda(prazos, compromissos, HOJE));
    expect(chaves(itensDaAgenda([...prazos].reverse(), [...compromissos].reverse(), HOJE))).toEqual(esperado);
    expect(esperado).toEqual(['prazo:1', 'prazo:2', 'compromisso:b', 'compromisso:a', 'compromisso:c', 'prazo:3']);
  });

  it('não altera as listas recebidas', () => {
    const prazos = [prazo('2', '2026-12-25'), prazo('1', '2026-12-24')];
    const compromissos = [compromisso('b', '2026-12-25'), compromisso('a', '2026-12-24')];
    itensDaAgenda(prazos, compromissos, HOJE);
    expect(prazos.map(p => p.id)).toEqual(['2', '1']);
    expect(compromissos.map(c => c.id)).toEqual(['b', 'a']);
  });
});

describe('itensPorDia', () => {
  it('vários itens no mesmo dia ficam juntos, na ordem da agenda, e os dias em ordem', () => {
    const porDia = itensPorDia(itensDaAgenda(
      [prazo('1', '2026-12-24'), prazo('2', '2026-12-26')],
      [compromisso('a', '2026-12-24', '15:00'), compromisso('b', '2026-12-24', '09:00'), compromisso('c', '2026-12-26')],
      HOJE,
    ));
    expect([...porDia.keys()]).toEqual(['2026-12-24', '2026-12-26']);
    expect(chaves(porDia.get('2026-12-24')!)).toEqual(['prazo:1', 'compromisso:b', 'compromisso:a']);
    expect(chaves(porDia.get('2026-12-26')!)).toEqual(['prazo:2', 'compromisso:c']);
  });

  it('dia sem item não tem entrada', () => {
    const porDia = itensPorDia(itensDaAgenda([prazo('1', '2026-12-24')], [compromisso('a', '2026-12-26')], HOJE));
    expect(porDia.has('2026-12-25')).toBe(false);
    expect(porDia.get('2026-12-25')).toBeUndefined();
  });

  it('sem itens, nenhum dia', () => {
    expect(itensPorDia([]).size).toBe(0);
  });
});

describe('itensNoPeriodo', () => {
  const itens = itensDaAgenda(
    [prazo('antes', '2026-11-30'), prazo('primeiro', '2026-12-01'), prazo('ultimo', '2026-12-31'), prazo('depois', '2027-01-01')],
    [compromisso('meio', '2026-12-15')],
    HOJE,
  );

  it('inclui o primeiro e o último dia, e nada fora deles', () => {
    expect(chaves(itensNoPeriodo(itens, periodoDoMes('2026-12')))).toEqual(['prazo:primeiro', 'compromisso:meio', 'prazo:ultimo']);
  });

  it('mês sem item: nenhum', () => {
    expect(itensNoPeriodo(itens, periodoDoMes('2027-03'))).toEqual([]);
  });
});

describe('meses', () => {
  it('mesDe tira o mês da data', () => {
    expect(mesDe('2026-12-24')).toBe('2026-12');
    expect(mesDe('2027-01-01')).toBe('2027-01');
  });

  it.each([
    ['2026-12', 1, '2027-01'],
    ['2027-01', -1, '2026-12'],
    ['2026-05', 0, '2026-05'],
    ['2026-01', -13, '2024-12'],
    ['2026-11', 26, '2029-01'],
    ['2026-06', -6, '2025-12'],
  ])('somarMeses(%s, %i) = %s', (mes, n, esperado) => {
    expect(somarMeses(mes, n)).toBe(esperado);
  });

  it.each([
    ['2026-12', '2026-12-01', '2026-12-31'],
    ['2026-04', '2026-04-01', '2026-04-30'],
    ['2027-02', '2027-02-01', '2027-02-28'],
    ['2028-02', '2028-02-01', '2028-02-29'],
    ['2100-02', '2100-02-01', '2100-02-28'],
    ['2000-02', '2000-02-01', '2000-02-29'],
  ])('periodoDoMes(%s) vai de %s a %s', (mes, inicio, fim) => {
    expect(periodoDoMes(mes)).toEqual({ inicio, fim });
  });

  it('entrada malformada é erro, não um mês inventado', () => {
    for (const mes of ['2026-13', '2026-00', '2026-1', '26-12', '', '2026-12-01']) {
      expect(() => somarMeses(mes, 1)).toThrow();
      expect(() => periodoDoMes(mes)).toThrow();
    }
    expect(() => somarMeses('2026-12', 1.5)).toThrow();
    for (const data of ['2026-02-30', '2026-13-01', '2026-12', '24/12/2026']) {
      expect(() => mesDe(data)).toThrow();
      expect(() => diaDaSemana(data)).toThrow();
    }
  });

  it('rótulos em português', () => {
    expect(rotuloDoMes('2026-12')).toBe('dezembro de 2026');
    expect(rotuloDoMes('2027-03')).toBe('março de 2027');
    expect(rotuloDoDia('2026-12-24')).toBe('quinta-feira, 24 de dezembro');
    expect(rotuloDoDia('2027-01-03')).toBe('domingo, 3 de janeiro');
  });
});

describe('diaDaSemana e a grade do mês', () => {
  it.each([
    ['2026-12-24', 4],
    ['2026-12-01', 2],
    ['2027-01-01', 5],
    ['2028-02-29', 2],
    ['2000-01-01', 6],
    ['2100-03-01', 1],
  ])('%s cai no dia %i (0 é domingo)', (data, esperado) => {
    expect(diaDaSemana(data)).toBe(esperado);
  });

  // Conferência contra o calendário do JS em UTC, só no teste: dez anos, dia a dia.
  it('bate com o calendário em todos os dias de 2024 a 2033', () => {
    for (let dia = '2024-01-01'; dia <= '2033-12-31'; dia = somarDias(dia, 1)) {
      const [a, m, d] = dia.split('-').map(Number);
      expect(diaDaSemana(dia), dia).toBe(new Date(Date.UTC(a, m - 1, d)).getUTCDay());
    }
  });

  it('dezembro de 2026: começa na terça, cinco semanas, casas de fora vazias', () => {
    const semanas = semanasDoMes('2026-12');
    expect(semanas).toHaveLength(5);
    expect(semanas[0]).toEqual([null, null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
    expect(semanas[4]).toEqual(['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', null, null]);
  });

  it('fevereiro de 2026 cabe em quatro semanas exatas; o de 2027, em cinco', () => {
    const fev2026 = semanasDoMes('2026-02');
    expect(fev2026).toHaveLength(4);
    expect(fev2026[0][0]).toBe('2026-02-01');
    expect(fev2026[3][6]).toBe('2026-02-28');
    expect(semanasDoMes('2027-02')).toHaveLength(5);
  });

  it('mês que começa no sábado e tem 31 dias ocupa seis semanas', () => {
    const semanas = semanasDoMes('2026-08');
    expect(semanas).toHaveLength(6);
    expect(semanas[0][6]).toBe('2026-08-01');
    expect(semanas[5][1]).toBe('2026-08-31');
  });

  it('toda grade tem semanas de sete casas com cada dia do mês uma vez, em ordem', () => {
    for (let mes = '2026-01'; mes <= '2028-12'; mes = somarMeses(mes, 1)) {
      const semanas = semanasDoMes(mes);
      expect(semanas.every(s => s.length === 7)).toBe(true);
      const dias = semanas.flat().filter((d): d is string => d !== null);
      const { inicio, fim } = periodoDoMes(mes);
      expect(dias[0]).toBe(inicio);
      expect(dias.at(-1)).toBe(fim);
      expect(dias.every((d, i) => i === 0 || d === somarDias(dias[i - 1], 1))).toBe(true);
    }
  });
});

describe('contas de data no hoje de São Paulo', () => {
  // 23h30 de 31/12 em São Paulo já é 1º de janeiro em UTC.
  const virada = new Date('2027-01-01T02:30:00Z');

  it('a virada do ano em UTC ainda é 31 de dezembro em São Paulo', () => {
    const hoje = hojeEmSaoPaulo(virada);
    expect(hoje).toBe('2026-12-31');
    expect(mesDe(hoje)).toBe('2026-12');
  });

  it('o prazo de 31/12 ainda vence hoje, e o de 1º/01 é da semana', () => {
    const hoje = hojeEmSaoPaulo(virada);
    const itens = itensDaAgenda([prazo('a', '2026-12-31'), prazo('b', '2027-01-01')], [], hoje);
    expect(itens.map(i => i.urgencia)).toEqual(['hoje', 'semana']);
  });

  it('a lista começa no hoje de São Paulo e cobre os próximos 30 dias, virando o ano', () => {
    expect(periodoDaLista(hojeEmSaoPaulo(virada))).toEqual({ inicio: '2026-12-31', fim: '2027-01-30' });
    expect(periodoDaLista('2026-12-15')).toEqual({ inicio: '2026-12-15', fim: somarDias('2026-12-15', DIAS_DA_LISTA) });
    expect(periodoDaLista('2028-02-10').fim).toBe('2028-03-11');
  });

  it('o mês de abertura é o de São Paulo, não o de UTC', () => {
    expect(mesDe(hojeEmSaoPaulo(new Date('2026-12-01T02:59:00Z')))).toBe('2026-11');
    expect(mesDe(hojeEmSaoPaulo(new Date('2026-12-01T03:00:00Z')))).toBe('2026-12');
  });
});

describe('prazosCompletosAte', () => {
  it('lista inteira: qualquer período está completo', () => {
    expect(prazosCompletosAte('2099-12-31', false, '2026-12-24')).toBe(true);
    expect(prazosCompletosAte('2026-12-31', false, null)).toBe(true);
  });

  it('lista cortada: completo só o período que termina antes da fronteira', () => {
    expect(prazosCompletosAte('2026-12-23', true, '2026-12-24')).toBe(true);
    expect(prazosCompletosAte('2026-12-24', true, '2026-12-24')).toBe(false);
    expect(prazosCompletosAte('2026-12-31', true, '2026-12-24')).toBe(false);
  });

  it('lista cortada sem fronteira: nada se sabe', () => {
    expect(prazosCompletosAte('2026-01-01', true, null)).toBe(false);
  });
});

describe('resumoDoDia', () => {
  it('conta prazos e compromissos do dia, no singular e no plural', () => {
    const itens = (prazos: number, compromissos: number) => itensDaAgenda(
      Array.from({ length: prazos }, (_, i) => prazo(`p${i}`, '2026-12-24')),
      Array.from({ length: compromissos }, (_, i) => compromisso(`c${i}`, '2026-12-24')),
      HOJE,
    );
    expect(resumoDoDia([])).toBe('sem itens');
    expect(resumoDoDia(itens(1, 0))).toBe('1 prazo');
    expect(resumoDoDia(itens(0, 1))).toBe('1 compromisso');
    expect(resumoDoDia(itens(2, 3))).toBe('2 prazos e 3 compromissos');
  });
});

describe('itensDaAgenda: dado velho com data inválida', () => {
  const INVALIDAS = ['20266-01-10', '0202-01-10 BC', '-infinity', 'infinity', '2026-12-32', '1899-12-31', ''];

  it('prazo ou compromisso com a data fora do formato ou da faixa fica de fora, sem derrubar', () => {
    const itens = itensDaAgenda(
      [prazo('ok', '2026-12-24'), ...INVALIDAS.map((d, i) => prazo(`p${i}`, d))],
      [compromisso('ok', '2026-12-25'), ...INVALIDAS.map((d, i) => compromisso(`c${i}`, d))],
      HOJE,
    );
    expect(chaves(itens)).toEqual(['prazo:ok', 'compromisso:ok']);
    // O que sobra pode ir para o rótulo do dia, que recusa data inválida.
    expect(() => itens.map(i => rotuloDoDia(i.data))).not.toThrow();
  });
});

describe('vencidosEmAberto', () => {
  // A Agenda só recebe abertos (GET /prazos?status=aberto): o filtro é de data.
  const vencidos = (prazos: PrazoDaAgenda[], hoje = HOJE, truncada = false, fronteira?: string | null) =>
    vencidosEmAberto(prazos, hoje, truncada, fronteira);

  it('o prazo que venceu antes de hoje entra, na ordem da agenda', () => {
    const { itens } = vencidos([prazo('b', '2026-12-22'), prazo('a', '2026-11-30'), prazo('c', '2026-12-22', 'Apelação')]);
    expect(chaves(itens)).toEqual(['prazo:a', 'prazo:c', 'prazo:b']);
    expect(itens.every(i => i.urgencia === 'vencidos')).toBe(true);
  });

  it('prazo com data inválida antes de hoje (ano antes de Cristo, -infinity) não entra, nem na contagem', () => {
    const r = vencidos([prazo('a', '2026-11-30'), prazo('bc', '0202-01-10 BC'), prazo('inf', '-infinity')]);
    expect(chaves(r.itens)).toEqual(['prazo:a']);
    expect(r.contagem.visivel).toBe('1');
  });

  it('o que vence hoje ou depois não é vencido', () => {
    expect(vencidos([prazo('hoje', HOJE), prazo('amanha', '2026-12-24')]).itens).toEqual([]);
  });

  it('o hoje é o de São Paulo: às 23h30 de 31/12, o prazo de 31/12 ainda não venceu', () => {
    const hoje = hojeEmSaoPaulo(new Date('2027-01-01T02:30:00Z'));
    expect(chaves(vencidos([prazo('a', '2026-12-30'), prazo('b', '2026-12-31')], hoje).itens)).toEqual(['prazo:a']);
  });

  it('sem prazos, nenhum vencido, e a contagem é exata', () => {
    expect(vencidos([])).toEqual({ itens: [], completo: true, contagem: { visivel: '0', leitor: '0 prazos' } });
  });

  it('sem corte, a contagem é exata', () => {
    const resultado = vencidos([prazo('a', '2026-12-20'), prazo('b', '2026-12-21'), prazo('c', '2026-12-28')]);
    expect(resultado.completo).toBe(true);
    expect(resultado.contagem).toEqual({ visivel: '2', leitor: '2 prazos' });
  });

  it('cortada com o último prazo carregado antes de hoje: "N+" e a ressalva, como na página Prazos', () => {
    const prazos = [prazo('a', '2026-12-20'), prazo('b', '2026-12-21')];
    const resultado = vencidos(prazos, HOJE, true, '2026-12-21');
    expect(resultado.completo).toBe(false);
    expect(resultado.contagem).toEqual({ visivel: '2+', leitor: '2 prazos na agenda, pode haver mais' });
    // A mesma conta da página Prazos, com os mesmos dados.
    const grupoDaPaginaPrazos = agruparPorUrgencia(prazos, HOJE, true, '2026-12-21').find(g => g.urgencia === 'vencidos')!;
    expect(resultado.contagem).toEqual(contagemDoGrupo(grupoDaPaginaPrazos));
  });

  it('cortada com o último prazo carregado em hoje ou depois: os vencidos estão todos ali, contagem exata', () => {
    const prazos = [prazo('a', '2026-12-20'), prazo('h', HOJE)];
    expect(vencidos(prazos, HOJE, true, HOJE).contagem).toEqual({ visivel: '1', leitor: '1 prazo' });
    expect(vencidos(prazos, HOJE, true, '2027-02-01').completo).toBe(true);
  });

  it('cortada sem fronteira da API: vale a do que veio na lista', () => {
    expect(vencidos([prazo('a', '2026-12-20')], HOJE, true).completo).toBe(false);
    expect(vencidos([prazo('a', '2026-12-20'), prazo('d', '2026-12-30')], HOJE, true).completo).toBe(true);
  });
});

describe('resumoDoDia com os prazos do dia incompletos', () => {
  it('não diz "sem itens": diz o que tem e que pode haver prazo', () => {
    expect(resumoDoDia([], false)).toBe(`nenhum compromisso, e ${PODE_HAVER_PRAZOS}`);
    expect(resumoDoDia(itensDaAgenda([prazo('1', '2026-12-24')], [], HOJE), false)).toBe(`1 prazo, e ${PODE_HAVER_PRAZOS}`);
    expect(resumoDoDia(itensDaAgenda([], [compromisso('a', '2026-12-24')], HOJE), false)).toBe(`1 compromisso, e ${PODE_HAVER_PRAZOS}`);
  });

  it('completo, que é o padrão, segue como antes', () => {
    expect(resumoDoDia([], true)).toBe('sem itens');
    expect(resumoDoDia([])).toBe('sem itens');
  });
});

describe('diaDaBusca', () => {
  it.each([
    ['2026-12-30', '2026-12-30'],
    ['2028-02-29', '2028-02-29'],
    [null, null],
    ['', null],
    ['2027-02-29', null],
    ['2026-13-01', null],
    ['30/12/2026', null],
    ['2026-12-30T00:00', null],
    ['0999-12-31', null],
    ['1000-01-01', '1000-01-01'],
  ])('%s → %s', (valor, dia) => {
    expect(diaDaBusca(valor)).toBe(dia);
  });
});

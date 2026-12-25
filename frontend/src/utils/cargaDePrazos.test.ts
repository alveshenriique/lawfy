import { describe, expect, it } from 'vitest';
import type { PrazoDaAgenda } from '../types/intimacao';
import { somarDias } from './agenda';
import {
  cargaDePrazos, contagemDaSemana, descricaoDaSemana, nomeCurtoDoFeriado, rotuloCurtoDaSemana, SEMANAS_DA_CARGA,
  segundaDaSemana, tituloDaCarga,
} from './cargaDePrazos';

function prazo(id: string, dataFim: string, status: PrazoDaAgenda['status'] = 'aberto'): PrazoDaAgenda {
  return {
    id, intimacao_id: `int-${id}`, criado_em: '2027-01-01T12:00:00Z', descricao: null, dias: 5, tipo_contagem: 'uteis',
    data_inicio: '2027-01-01', data_fim: dataFim, status, responsavel: null, calendario_confirmado: false, intimacao: null,
  };
}

const contagens = (prazos: PrazoDaAgenda[], hoje: string, truncada = false, fronteira?: string | null) =>
  cargaDePrazos(prazos, hoje, truncada, fronteira).semanas.map(s => s.prazos);

describe('segundaDaSemana', () => {
  it.each([
    ['2027-03-15', '2027-03-15'], // segunda: ela mesma
    ['2027-03-16', '2027-03-15'], // terça
    ['2027-03-21', '2027-03-15'], // domingo fecha a semana: volta 6 dias
    ['2027-03-22', '2027-03-22'], // a segunda seguinte abre outra
    ['2027-03-02', '2027-03-01'],
    ['2026-03-01', '2026-02-23'], // domingo: volta para fevereiro
    ['2024-03-03', '2024-02-26'], // ano bissexto
    ['2028-03-01', '2028-02-28'], // bissexto: 29/02 existe no meio
    ['2027-01-01', '2026-12-28'], // virada de ano
    ['2027-01-03', '2026-12-28'],
  ])('%s → %s', (data, segunda) => {
    expect(segundaDaSemana(data)).toBe(segunda);
  });
});

describe('cargaDePrazos: semanas de segunda a domingo a partir da semana de hoje', () => {
  const hoje = '2027-03-16'; // terça

  it(`são ${SEMANAS_DA_CARGA} semanas, a primeira é a de hoje`, () => {
    const { semanas } = cargaDePrazos([], hoje);

    expect(semanas.map(s => [s.inicio, s.fim])).toEqual([
      ['2027-03-15', '2027-03-21'],
      ['2027-03-22', '2027-03-28'],
      ['2027-03-29', '2027-04-04'],
      ['2027-04-05', '2027-04-11'],
      ['2027-04-12', '2027-04-18'],
      ['2027-04-19', '2027-04-25'],
    ]);
    expect(semanas.map(s => s.atual)).toEqual([true, false, false, false, false, false]);
  });

  it('segunda e domingo entram na mesma semana; a segunda seguinte, na próxima', () => {
    expect(contagens([prazo('seg', '2027-03-15'), prazo('dom', '2027-03-21'), prazo('seg2', '2027-03-22')], hoje))
      .toEqual([2, 1, 0, 0, 0, 0]);
  });

  it('fora da janela não conta: antes da segunda de hoje e depois do último domingo', () => {
    expect(contagens([prazo('antes', '2027-03-14'), prazo('ultimo', '2027-04-25'), prazo('depois', '2027-04-26')], hoje))
      .toEqual([0, 0, 0, 0, 0, 1]);
  });

  it('o vencido desta semana (segunda, com hoje na terça) conta na semana atual', () => {
    expect(contagens([prazo('ontem', '2027-03-15')], hoje)[0]).toBe(1);
  });

  it('só os abertos', () => {
    expect(contagens([prazo('a', '2027-03-17'), prazo('c', '2027-03-17', 'cumprido'), prazo('p', '2027-03-17', 'perdido')], hoje))
      .toEqual([1, 0, 0, 0, 0, 0]);
  });

  it('hoje no domingo: a semana atual é a que termina hoje', () => {
    const { semanas } = cargaDePrazos([prazo('hoje', '2027-03-21')], '2027-03-21');
    expect([semanas[0].inicio, semanas[0].prazos]).toEqual(['2027-03-15', 1]);
  });

  it('virada de mês e de ano', () => {
    const { semanas } = cargaDePrazos(
      [prazo('dez', '2026-12-31'), prazo('jan3', '2027-01-03'), prazo('jan4', '2027-01-04'), prazo('fev1', '2027-02-01')],
      '2026-12-30',
    );

    expect(semanas.map(s => s.inicio)).toEqual(['2026-12-28', '2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25', '2027-02-01']);
    expect(semanas.map(s => s.prazos)).toEqual([2, 1, 0, 0, 0, 1]);
  });

  it('virada de fevereiro em ano bissexto', () => {
    const { semanas } = cargaDePrazos([prazo('29', '2028-02-29'), prazo('05', '2028-03-05'), prazo('06', '2028-03-06')], '2028-02-28');
    expect(semanas.slice(0, 2).map(s => [s.inicio, s.fim, s.prazos])).toEqual([
      ['2028-02-28', '2028-03-05', 2],
      ['2028-03-06', '2028-03-12', 1],
    ]);
  });
});

describe('cargaDePrazos: semana de pico', () => {
  const hoje = '2027-03-16';

  it('a de maior contagem', () => {
    const prazos = [
      prazo('a', '2027-03-17'),
      ...Array.from({ length: 3 }, (_, i) => prazo(`b${i}`, '2027-04-06')),
      prazo('c', '2027-04-20'),
    ];
    expect(cargaDePrazos(prazos, hoje).pico?.inicio).toBe('2027-04-05');
  });

  it('no empate, a primeira', () => {
    const prazos = [prazo('a', '2027-03-23'), prazo('b', '2027-03-24'), prazo('c', '2027-04-13'), prazo('d', '2027-04-14')];
    expect(cargaDePrazos(prazos, hoje).pico?.inicio).toBe('2027-03-22');
  });

  it('nenhum prazo na janela: sem pico', () => {
    expect(cargaDePrazos([prazo('longe', '2027-06-01')], hoje).pico).toBeNull();
  });
});

describe('cargaDePrazos: feriados nacionais da semana', () => {
  it('Sexta-feira Santa e Tiradentes de 2027 nas suas semanas', () => {
    const { semanas } = cargaDePrazos([], '2027-03-16');
    const nomes = semanas.map(s => s.feriados.map(f => f.nome));

    // Páscoa de 2027 em 28/03: a Sexta-feira Santa é 26/03. Tiradentes, quarta 21/04.
    expect(nomes).toEqual([[], ['Sexta-feira Santa'], [], [], [], ['Tiradentes']]);
  });

  it('feriado no domingo fica na semana que ele fecha', () => {
    // 25/12/2033 e 01/01/2034 são domingos: cada um fecha a sua semana, e o
    // Ano Novo fica na semana que começa em dezembro.
    const { semanas } = cargaDePrazos([], '2033-12-19');
    expect(semanas.slice(0, 3).map(s => [s.inicio, s.feriados.map(f => f.nome)])).toEqual([
      ['2033-12-19', ['Natal']],
      ['2033-12-26', ['Confraternização Universal']],
      ['2034-01-02', []],
    ]);
  });

  it('ponto facultativo não é feriado nacional: Carnaval fica de fora', () => {
    // Carnaval de 2027 em 09/02.
    expect(cargaDePrazos([], '2027-02-08').semanas[0].feriados).toEqual([]);
  });

  it('dois feriados no mesmo dia: os dois, como em 21/04/2000', () => {
    const nomes = cargaDePrazos([], '2000-04-17').semanas[0].feriados.map(f => f.nome);
    expect([...nomes].sort()).toEqual(['Sexta-feira Santa', 'Tiradentes']);
  });

  it('feriado não muda a contagem', () => {
    expect(contagens([prazo('santa', '2027-03-26')], '2027-03-16')).toEqual([0, 1, 0, 0, 0, 0]);
  });
});

describe('cargaDePrazos: lista cortada em 100', () => {
  const hoje = '2027-03-16';
  // 100 prazos, os que vencem primeiro: os 50 primeiros na semana atual e os
  // outros 50 na segunda semana, até 24/03 (quarta). A API disse temMais.
  const cem = [
    ...Array.from({ length: 50 }, (_, i) => prazo(`a${i}`, '2027-03-17')),
    ...Array.from({ length: 50 }, (_, i) => prazo(`b${i}`, '2027-03-24')),
  ];

  it('a semana da fronteira e as seguintes ficam incompletas; as anteriores, completas', () => {
    const carga = cargaDePrazos(cem, hoje, true, '2027-03-24');

    expect(carga.semanas.map(s => s.completa)).toEqual([true, false, false, false, false, false]);
    expect(carga.semanas.map(contagemDaSemana)).toEqual(['50', '50+', '0+', '0+', '0+', '0+']);
    expect(carga.completa).toBe(false);
  });

  it('pico antes do corte, com semana incompleta depois: não afirma o pico, diz o mínimo', () => {
    // 60 nesta semana, 40 na seguinte até quarta (a fronteira): uma semana mais
    // à frente pode ter mais do que 60 além do corte.
    const prazos = [
      ...Array.from({ length: 60 }, (_, i) => prazo(`a${i}`, '2027-03-17')),
      ...Array.from({ length: 40 }, (_, i) => prazo(`b${i}`, '2027-03-24')),
    ];
    const carga = cargaDePrazos(prazos, hoje, true, '2027-03-24');

    expect(carga.pico?.inicio).toBe('2027-03-15');
    expect(carga.pico?.completa).toBe(true);
    expect(carga.picoCerto).toBe(false);
    // 60 é exato para a semana de 15/03; a dúvida é só sobre as seguintes.
    expect(tituloDaCarga(carga)).toBe('60 prazos na semana de 15 de março, a maior até onde a agenda mostra');
  });

  it('pico na semana da fronteira, com semanas depois: também incerto, e com "+" porque ela mesma pode ter mais', () => {
    const carga = cargaDePrazos([...cem.slice(0, 40), ...cem.slice(50)], hoje, true, '2027-03-24');

    expect(carga.picoCerto).toBe(false);
    expect(tituloDaCarga(carga)).toBe('50+ prazos na semana de 22 de março, a maior até onde a agenda mostra');
  });

  it('pico incompleto na última semana: nada depois dele, então é o pico, com "+"', () => {
    // Fronteira na quarta da sexta semana: as cinco primeiras estão completas.
    const prazos = [prazo('a', '2027-03-17'), ...Array.from({ length: 5 }, (_, i) => prazo(`f${i}`, '2027-04-21'))];
    const carga = cargaDePrazos(prazos, hoje, true, '2027-04-21');

    expect(carga.semanas.map(s => s.completa)).toEqual([true, true, true, true, true, false]);
    expect(carga.picoCerto).toBe(true);
    expect(tituloDaCarga(carga)).toBe('Semana de 19 de abril concentra 5+ prazos');
  });

  it('"1+" vai no plural: pode ser mais de um', () => {
    const carga = cargaDePrazos([prazo('f', '2027-04-21')], hoje, true, '2027-04-21');
    expect(tituloDaCarga(carga)).toBe('Semana de 19 de abril concentra 1+ prazos');
  });

  it('pico incerto de um prazo exato fica no singular', () => {
    const carga = cargaDePrazos([prazo('a', '2027-03-17'), prazo('b', '2027-03-24')], hoje, true, '2027-03-24');
    expect(tituloDaCarga(carga)).toBe('1 prazo na semana de 15 de março, a maior até onde a agenda mostra');
  });

  it('fronteira depois da última semana: todas completas, sem "+" e o pico certo', () => {
    const carga = cargaDePrazos([prazo('a', '2027-03-17'), prazo('longe', '2027-06-01')], hoje, true, '2027-06-01');

    expect(carga.completa).toBe(true);
    expect(carga.semanas.map(contagemDaSemana)).toEqual(['1', '0', '0', '0', '0', '0']);
    expect(carga.picoCerto).toBe(true);
  });

  it('fronteira no último domingo deixa a última semana incompleta; na segunda seguinte, tudo completo', () => {
    expect(cargaDePrazos(cem, hoje, true, '2027-04-25').semanas.map(s => s.completa)).toEqual([true, true, true, true, true, false]);
    expect(cargaDePrazos(cem, hoje, true, '2027-04-26').completa).toBe(true);
  });

  it('fronteira no domingo: a semana dele fica incompleta (pode haver mais no próprio dia)', () => {
    expect(cargaDePrazos(cem, hoje, true, '2027-03-21').semanas.map(s => s.completa)).toEqual([false, false, false, false, false, false]);
  });

  it('fronteira na segunda seguinte: a semana anterior está completa', () => {
    expect(cargaDePrazos(cem, hoje, true, '2027-03-22').semanas.map(s => s.completa)).toEqual([true, false, false, false, false, false]);
  });

  it('fronteira antes da semana atual (100 vencidos antigos): nada se sabe da janela', () => {
    const vencidos = Array.from({ length: 100 }, (_, i) => prazo(`v${i}`, '2027-01-10'));
    const carga = cargaDePrazos(vencidos, hoje, true, '2027-01-10');

    expect(carga.semanas.every(s => !s.completa && s.prazos === 0)).toBe(true);
    expect(carga.pico).toBeNull();
    expect(carga.picoCerto).toBe(false);
    expect(tituloDaCarga(carga)).toBe('Pode haver prazos nas próximas semanas além dos que a agenda mostra');
  });

  it('sem fronteira da API, vale a maior data da lista', () => {
    expect(cargaDePrazos(cem, hoje, true).semanas.map(s => s.completa)).toEqual([true, false, false, false, false, false]);
  });

  it('truncada com fronteira nula: tudo incompleto', () => {
    expect(cargaDePrazos([], hoje, true, null).completa).toBe(false);
  });

  it('não truncada: tudo completo e o pico certo, qualquer que seja a fronteira', () => {
    const carga = cargaDePrazos(cem, hoje, false, '2027-03-24');
    expect(carga.completa).toBe(true);
    expect(carga.picoCerto).toBe(true);
  });
});

describe('textos do painel', () => {
  const hoje = '2027-03-16';

  it('título com a semana de pico, no singular e no plural', () => {
    const nove = Array.from({ length: 9 }, (_, i) => prazo(`p${i}`, '2027-04-07'));
    expect(tituloDaCarga(cargaDePrazos(nove, hoje))).toBe('Semana de 5 de abril concentra 9 prazos');
    expect(tituloDaCarga(cargaDePrazos([prazo('um', '2027-03-17')], hoje))).toBe('Semana de 15 de março concentra 1 prazo');
  });

  it('título sem prazo na janela', () => {
    expect(tituloDaCarga(cargaDePrazos([], hoje))).toBe(`Nenhum prazo aberto nas próximas ${SEMANAS_DA_CARGA} semanas`);
  });

  it('rótulo do eixo: o início da semana em DD/MM', () => {
    expect(cargaDePrazos([], '2026-12-30').semanas.map(rotuloCurtoDaSemana)).toEqual(['28/12', '04/01', '11/01', '18/01', '25/01', '01/02']);
  });

  it('nome curto do feriado sob a barra; o que já é curto fica', () => {
    expect(nomeCurtoDoFeriado({ nome: 'Sexta-feira Santa', tipo: 'feriado' })).toBe('Semana Santa');
    expect(nomeCurtoDoFeriado({ nome: 'Tiradentes', tipo: 'feriado' })).toBe('Tiradentes');
    expect(nomeCurtoDoFeriado({ nome: 'Dia do Trabalho', tipo: 'feriado' })).toBe('1º de Maio');
  });

  it('descrição para o leitor de tela', () => {
    const { semanas } = cargaDePrazos([prazo('a', '2027-03-17'), prazo('b', '2027-03-26'), prazo('c', '2027-03-26')], hoje, true, '2027-03-26');
    expect(descricaoDaSemana(semanas[0])).toBe('Semana de 15 de março, esta semana, 1 prazo');
    expect(descricaoDaSemana(semanas[1])).toBe('Semana de 22 de março, 2 prazos, pode haver mais, com Sexta-feira Santa');
  });

  it('as seis semanas andam de 7 em 7 dias', () => {
    const { semanas } = cargaDePrazos([], hoje);
    semanas.slice(1).forEach((s, i) => expect(s.inicio).toBe(somarDias(semanas[i].inicio, 7)));
  });
});

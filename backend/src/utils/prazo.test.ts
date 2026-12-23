import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { somarDias } from './financeiro';
import {
  DIAS_MAXIMOS,
  calcularPrazo,
  diaDaSemana,
  ehDiaUtil,
  ehRecesso,
  anosSemFeriadoNacional,
  janelaDoCalendario,
  feriadosNacionais,
  montarNaoUteis,
  anosSemCoberturaForense,
  normalizarTribunal,
  pascoa,
  proximoDiaUtil,
  proximoDiaUtilEstrito,
  somarDiasUteis,
  type FeriadoDoCalendario,
} from './prazo';

const VAZIO: ReadonlySet<string> = new Set();
const ANOS = [2026, 2027, 2028, 2029];

/**
 * Calendário forense FICTÍCIO e denso, só para exercitar a mecânica do motor
 * em vários anos: Carnaval (inclusive em fevereiro bissexto), Quinta e Sexta
 * Santa, Corpus Christi, 08/12 e fórum fechado de 20/12 a 06/01, com a virada
 * de ano. Não é dado de tribunal; o calendário real é o da migration 008.
 */
function forenseFicticio(ano: number): FeriadoDoCalendario[] {
  const domingoDePascoa = pascoa(ano);
  const doAno = (mesDia: string) => `${ano}-${mesDia}`;
  const datas = [
    somarDias(domingoDePascoa, -48), somarDias(domingoDePascoa, -47), somarDias(domingoDePascoa, -3),
    somarDias(domingoDePascoa, -2), somarDias(domingoDePascoa, 60), doAno('12-08'),
    ...[1, 2, 3, 4, 5, 6].map((dia) => doAno(`01-0${dia}`)),
    ...Array.from({ length: 12 }, (_, i) => doAno(`12-${20 + i}`)),
  ];
  return datas.map((data) => ({ data, abrangencia: 'forense', tribunal: 'TJMG', confirmado: true }));
}

/** Só os nacionais por lei federal, de 2026 a 2029. */
const CONFIRMADOS: ReadonlySet<string> = montarNaoUteis(ANOS.flatMap((ano) => feriadosNacionais(ano)), 'TJMG');

/** Os nacionais e o forense fictício, de 2026 a 2029. */
const COM_FORENSE_FICTICIO: ReadonlySet<string> = montarNaoUteis(
  ANOS.flatMap((ano) => [...feriadosNacionais(ano), ...forenseFicticio(ano)]), 'TJMG');

describe('diaDaSemana', () => {
  it.each([
    { data: '2026-12-22', esperado: 2, caso: 'terça' },
    { data: '2026-01-01', esperado: 4, caso: 'quinta, virada de ano' },
    { data: '2000-02-29', esperado: 2, caso: '29 de fevereiro de ano secular bissexto' },
    { data: '2024-02-29', esperado: 4, caso: '29 de fevereiro' },
    { data: '1900-01-01', esperado: 1, caso: 'ano secular não bissexto' },
    { data: '1583-01-01', esperado: 6, caso: 'primeiro ano aceito' },
    { data: '2026-06-14', esperado: 0, caso: 'domingo' },
    { data: '2026-12-19', esperado: 6, caso: 'sábado' },
  ])('$data é $caso', ({ data, esperado }) => {
    // Arrange: dados vêm da tabela

    // Act
    const resultado = diaDaSemana(data);

    // Assert
    expect(resultado).toBe(esperado);
  });

  it.each(['2025-02-29', '2026-13-01', '2026/01/01', '', '0000-01-01', '1582-12-31'])('rejeita %j com RangeError', (data) => {
    expect(() => diaDaSemana(data)).toThrow(RangeError);
  });
});

describe('ehDiaUtil', () => {
  it.each([
    { data: '2026-12-21', naoUteis: VAZIO, esperado: true, caso: 'segunda comum' },
    { data: '2026-12-19', naoUteis: VAZIO, esperado: false, caso: 'sábado' },
    { data: '2026-12-20', naoUteis: VAZIO, esperado: false, caso: 'domingo' },
    { data: '2026-12-25', naoUteis: CONFIRMADOS, esperado: false, caso: 'Natal' },
    { data: '2028-02-29', naoUteis: CONFIRMADOS, esperado: true, caso: '29 de fevereiro que é Carnaval não confirmado' },
    { data: '2028-02-29', naoUteis: COM_FORENSE_FICTICIO, esperado: false, caso: '29 de fevereiro que é Carnaval confirmado' },
    { data: '2026-12-21', naoUteis: CONFIRMADOS, esperado: true, caso: 'fórum fechado ainda não confirmado' },
    { data: '2026-12-21', naoUteis: COM_FORENSE_FICTICIO, esperado: false, caso: 'fórum fechado confirmado' },
    // A suspensão do art. 220 não fecha o fórum: de 07/01 a 20/01 há expediente.
    { data: '2027-01-15', naoUteis: COM_FORENSE_FICTICIO, esperado: true, caso: 'dia suspenso com expediente' },
  ])('$data: $caso', ({ data, naoUteis, esperado }) => {
    // Arrange: dados vêm da tabela

    // Act
    const resultado = ehDiaUtil(data, naoUteis);

    // Assert
    expect(resultado).toBe(esperado);
  });

  it('rejeita data inexistente com RangeError', () => {
    expect(() => ehDiaUtil('2026-02-30', VAZIO)).toThrow(RangeError);
  });
});

describe('proximoDiaUtil e proximoDiaUtilEstrito', () => {
  it.each([
    { data: '2026-12-15', naoUteis: VAZIO, proximo: '2026-12-15', estrito: '2026-12-16', caso: 'dia útil' },
    { data: '2026-12-18', naoUteis: VAZIO, proximo: '2026-12-18', estrito: '2026-12-21', caso: 'sexta pula o fim de semana' },
    { data: '2026-12-19', naoUteis: VAZIO, proximo: '2026-12-21', estrito: '2026-12-21', caso: 'sábado' },
    { data: '2026-12-18', naoUteis: COM_FORENSE_FICTICIO, proximo: '2026-12-18', estrito: '2027-01-07', caso: 'sexta antes do fórum fechado confirmado' },
    { data: '2028-12-29', naoUteis: COM_FORENSE_FICTICIO, proximo: '2029-01-08', estrito: '2029-01-08', caso: 'fórum fechado até 06/01, com 07/01 num domingo' },
    { data: '2026-12-31', naoUteis: CONFIRMADOS, proximo: '2026-12-31', estrito: '2027-01-04', caso: 'virada de ano com 1º de janeiro numa sexta' },
    { data: '2026-04-01', naoUteis: COM_FORENSE_FICTICIO, proximo: '2026-04-01', estrito: '2026-04-06', caso: 'quarta antes da Quinta e da Sexta-feira Santa' },
    { data: '2028-02-25', naoUteis: COM_FORENSE_FICTICIO, proximo: '2028-02-25', estrito: '2028-03-01', caso: 'Carnaval em 28 e 29 de fevereiro' },
    { data: '2026-02-28', naoUteis: VAZIO, proximo: '2026-03-02', estrito: '2026-03-02', caso: 'virada de fevereiro comum num sábado' },
  ])('$data: $caso', ({ data, naoUteis, proximo, estrito }) => {
    // Arrange: dados vêm da tabela

    // Act
    const resultado = { proximo: proximoDiaUtil(data, naoUteis), estrito: proximoDiaUtilEstrito(data, naoUteis) };

    // Assert
    expect(resultado).toEqual({ proximo, estrito });
  });
});

describe('somarDiasUteis', () => {
  it.each([
    { inicio: '2026-12-21', n: 0, naoUteis: VAZIO, esperado: '2026-12-21', caso: 'zero devolve a própria data' },
    { inicio: '2026-12-19', n: 0, naoUteis: VAZIO, esperado: '2026-12-19', caso: 'zero não ajusta dia não útil' },
    { inicio: '2026-12-21', n: 1, naoUteis: VAZIO, esperado: '2026-12-22', caso: 'não conta o próprio dia' },
    { inicio: '2026-12-18', n: 1, naoUteis: VAZIO, esperado: '2026-12-21', caso: 'pula o fim de semana' },
    { inicio: '2026-12-21', n: 5, naoUteis: VAZIO, esperado: '2026-12-28', caso: 'semana cheia' },
    { inicio: '2026-12-21', n: 5, naoUteis: CONFIRMADOS, esperado: '2026-12-29', caso: 'pula o Natal' },
    { inicio: '2026-12-30', n: 2, naoUteis: CONFIRMADOS, esperado: '2027-01-04', caso: 'virada de ano' },
    { inicio: '2026-12-07', n: 1, naoUteis: COM_FORENSE_FICTICIO, esperado: '2026-12-09', caso: 'pula o Dia da Justiça confirmado' },
    { inicio: '2026-12-07', n: 1, naoUteis: CONFIRMADOS, esperado: '2026-12-08', caso: 'Dia da Justiça não confirmado conta' },
    { inicio: '2028-02-25', n: 1, naoUteis: COM_FORENSE_FICTICIO, esperado: '2028-03-01', caso: 'Carnaval na virada de fevereiro bissexto' },
    { inicio: '2028-02-28', n: 1, naoUteis: VAZIO, esperado: '2028-02-29', caso: 'passa pelo 29 de fevereiro' },
  ])('$inicio + $n: $caso', ({ inicio, n, naoUteis, esperado }) => {
    // Arrange: dados vêm da tabela

    // Act
    const resultado = somarDiasUteis(inicio, n, naoUteis);

    // Assert
    expect(resultado).toBe(esperado);
  });

  it.each([
    { n: -1, caso: 'negativo' },
    { n: 1.5, caso: 'fracionário' },
    { n: Number.NaN, caso: 'NaN' },
  ])('rejeita n $caso com RangeError', ({ n }) => {
    expect(() => somarDiasUteis('2026-12-21', n, VAZIO)).toThrow(RangeError);
  });

  it('rejeita data inválida com RangeError', () => {
    expect(() => somarDiasUteis('2026-02-29', 1, VAZIO)).toThrow(RangeError);
  });
});

describe('pascoa', () => {
  it.each([
    { ano: 2000, esperado: '2000-04-23' },
    { ano: 2008, esperado: '2008-03-23' },
    { ano: 2011, esperado: '2011-04-24' },
    { ano: 2024, esperado: '2024-03-31' },
    { ano: 2025, esperado: '2025-04-20' },
    { ano: 2026, esperado: '2026-04-05' },
    { ano: 2027, esperado: '2027-03-28' },
    { ano: 2028, esperado: '2028-04-16' },
    { ano: 2030, esperado: '2030-04-21' },
    { ano: 2038, esperado: '2038-04-25' }, // a mais tardia possível
    { ano: 2285, esperado: '2285-03-22' }, // a mais cedo possível
  ])('$ano -> $esperado', ({ ano, esperado }) => {
    expect(pascoa(ano)).toBe(esperado);
  });

  it.each([1582, 10000, 2026.5, Number.NaN])('rejeita ano %s com RangeError', (ano) => {
    expect(() => pascoa(ano)).toThrow(RangeError);
  });
});

describe('feriadosNacionais', () => {
  it('só os nacionais por lei federal, todos confirmados e sem UF', () => {
    // Arrange
    const ano = 2026;

    // Act
    const feriados = feriadosNacionais(ano);

    // Assert
    expect(feriados.map((f) => f.data)).toEqual([
      '2026-01-01', '2026-04-21', '2026-05-01', '2026-09-07', '2026-10-12',
      '2026-11-02', '2026-11-15', '2026-11-20', '2026-12-25',
    ]);
    expect(feriados.every((f) => f.abrangencia === 'nacional' && f.uf === null && f.confirmado && f.fonte)).toBe(true);
  });

  it('Consciência Negra só a partir de 2024', () => {
    // Arrange
    const antes = feriadosNacionais(2023).map((f) => f.data);

    // Act
    const depois = feriadosNacionais(2024).map((f) => f.data);

    // Assert
    expect(antes).not.toContain('2023-11-20');
    expect(depois).toContain('2024-11-20');
  });

  it.each([1582, 2026.5])('rejeita ano %s com RangeError', (ano) => {
    expect(() => feriadosNacionais(ano)).toThrow(RangeError);
  });
});

describe('montarNaoUteis', () => {
  const linha = (data: string, abrangencia: string, tribunal: string | null, confirmado: boolean) =>
    ({ data, abrangencia, tribunal, confirmado });

  it('só entra feriado confirmado', () => {
    // Arrange
    const feriados = [
      linha('2026-12-25', 'nacional', null, true),
      linha('2026-12-08', 'forense', 'TJMG', false),
    ];

    // Act
    const naoUteis = montarNaoUteis(feriados, 'TJMG');

    // Assert
    expect([...naoUteis]).toEqual(['2026-12-25']);
  });

  it('o forense só vale para o próprio tribunal; o nacional vale para todos', () => {
    // Arrange: Corpus Christi fecha o TRF6 e não o TJMG; Cinzas fecha os dois
    const feriados = [
      linha('2026-12-25', 'nacional', null, true),
      linha('2026-02-18', 'forense', 'TJMG', true),
      linha('2026-02-18', 'forense', 'TRF6', true),
      linha('2026-06-04', 'forense', 'TRF6', true),
    ];

    // Act
    const doTjmg = montarNaoUteis(feriados, 'TJMG');
    const doTrf6 = montarNaoUteis(feriados, 'TRF6');

    // Assert
    expect([...doTjmg].sort()).toEqual(['2026-02-18', '2026-12-25']);
    expect([...doTrf6].sort()).toEqual(['2026-02-18', '2026-06-04', '2026-12-25']);
  });

  it('tribunal fora do calendário (null) conta só com o nacional', () => {
    // Arrange
    const feriados = [linha('2026-12-25', 'nacional', null, true), linha('2026-02-18', 'forense', 'TJMG', true)];

    // Act
    const naoUteis = montarNaoUteis(feriados, null);

    // Assert
    expect([...naoUteis]).toEqual(['2026-12-25']);
  });

  it('estadual não entra: o calendário é nacional mais o forense do tribunal', () => {
    // Arrange: a tabela aceita estadual, mas nenhum tem tribunal
    const feriados = [linha('2026-12-25', 'nacional', null, true), linha('2026-07-09', 'estadual', null, true)];

    // Act
    const naoUteis = montarNaoUteis(feriados, 'TJMG');

    // Assert
    expect([...naoUteis]).toEqual(['2026-12-25']);
  });

  it('sem linhas, conjunto vazio', () => {
    expect(montarNaoUteis([], 'TJMG').size).toBe(0);
    expect(montarNaoUteis([], null).size).toBe(0);
  });
});

describe('semente da migration 007', () => {
  it('os nacionais batem exatamente com feriadosNacionais, de 2026 a 2031', () => {
    // Arrange: as linhas nacionais do INSERT da 007. O forense dela era palpite
    // por UF e a 008 o apaga; não é mais conferido aqui.
    const sql = readFileSync(path.join(__dirname, '../../../database/007_prazos.sql'), 'utf8');
    const valores = sql.slice(sql.indexOf('INSERT INTO public.feriado'), sql.indexOf('ON CONFLICT ON CONSTRAINT'));
    const tuplas = valores.split('\n').filter((l) => /^\s*\('[^']*', 'nacional'/.test(l));
    const linha = /^\s*\('(\d{4}-\d{2}-\d{2})', 'nacional', NULL, '([^']*)', true\),?$/gm;
    const daSemente = [...valores.matchAll(linha)].map(([, data, descricao]) => `${data}|${descricao}`).sort();

    // Act
    const dasFuncoes = [2026, 2027, 2028, 2029, 2030, 2031]
      .flatMap((ano) => feriadosNacionais(ano))
      .map((f) => `${f.data}|${f.descricao}`)
      .sort();

    // Assert: toda tupla nacional do INSERT casou, para uma linha malformada não passar batida
    expect(daSemente).toHaveLength(tuplas.length);
    expect(daSemente).toHaveLength(54);
    expect(daSemente).toEqual(dasFuncoes);
  });
});


describe('ehRecesso, a suspensão do art. 220', () => {
  it.each([
    { data: '2026-12-19', esperado: false },
    { data: '2026-12-20', esperado: true },
    { data: '2026-12-31', esperado: true },
    { data: '2027-01-01', esperado: true },
    { data: '2027-01-20', esperado: true },
    { data: '2027-01-21', esperado: false },
  ])('ehRecesso($data) = $esperado', ({ data, esperado }) => {
    expect(ehRecesso(data)).toBe(esperado);
  });

  it('no ano bissexto inteiro, são 32 dias: 01/01 a 20/01 e 20/12 a 31/12', () => {
    // Arrange
    const todos = Array.from({ length: 366 }, (_, i) => somarDias('2028-01-01', i));

    // Act
    const suspensos = todos.filter(ehRecesso);

    // Assert
    expect(todos.at(-1)).toBe('2028-12-31');
    expect(suspensos).toHaveLength(32);
    expect([suspensos[0], suspensos[19], suspensos[20], suspensos.at(-1)])
      .toEqual(['2028-01-01', '2028-01-20', '2028-12-20', '2028-12-31']);
  });

  it('rejeita data inválida com RangeError', () => {
    expect(() => ehRecesso('2026-12-32')).toThrow(RangeError);
  });
});

describe('calcularPrazo: validação', () => {
  it.each([
    { dias: 0, caso: 'zero dias' },
    { dias: -5, caso: 'dias negativos' },
    { dias: 2.5, caso: 'dias fracionário' },
    { dias: DIAS_MAXIMOS + 1, caso: 'acima do teto' },
  ])('rejeita $caso com RangeError', ({ dias }) => {
    expect(() => calcularPrazo('2026-12-11', dias, 'uteis', VAZIO)).toThrow(RangeError);
  });

  it('aceita o teto', () => {
    expect(() => calcularPrazo('2026-01-01', DIAS_MAXIMOS, 'uteis', CONFIRMADOS)).not.toThrow();
  });

  it('rejeita tipo de contagem desconhecido com RangeError', () => {
    expect(() => calcularPrazo('2026-12-11', 5, 'semanas' as never, VAZIO)).toThrow(RangeError);
  });

  it('rejeita data de disponibilização inválida com RangeError', () => {
    expect(() => calcularPrazo('11/12/2026', 5, 'uteis', VAZIO)).toThrow(RangeError);
  });
});

describe('calcularPrazo: regras isoladas', () => {
  it('publicação é o dia útil seguinte à disponibilização, e o início o dia útil seguinte à publicação', () => {
    // Arrange: disponibilização numa terça comum

    // Act
    const prazo = calcularPrazo('2026-06-09', 1, 'uteis', VAZIO);

    // Assert
    expect(prazo).toEqual({ dataPublicacao: '2026-06-10', dataInicio: '2026-06-11', dataVencimento: '2026-06-11' });
  });

  it('disponibilização na sexta: publicação na segunda, início na terça', () => {
    // Arrange: 2026-12-11 é sexta

    // Act
    const prazo = calcularPrazo('2026-12-11', 1, 'uteis', VAZIO);

    // Assert
    expect(prazo).toMatchObject({ dataPublicacao: '2026-12-14', dataInicio: '2026-12-15' });
  });

  it('disponibilização num sábado: publicação na segunda', () => {
    // Arrange: 2026-12-12 é sábado

    // Act
    const prazo = calcularPrazo('2026-12-12', 1, 'uteis', VAZIO);

    // Assert
    expect(prazo.dataPublicacao).toBe('2026-12-14');
  });

  it('feriado forense não confirmado não altera o prazo; confirmado, altera', () => {
    // Arrange: disponibilização na sexta 2026-02-13, antes do Carnaval

    // Act
    const soConfirmados = calcularPrazo('2026-02-13', 5, 'uteis', CONFIRMADOS);
    const carnavalConfirmado = calcularPrazo('2026-02-13', 5, 'uteis', COM_FORENSE_FICTICIO);

    // Assert
    expect(soConfirmados).toEqual({ dataPublicacao: '2026-02-16', dataInicio: '2026-02-17', dataVencimento: '2026-02-23' });
    expect(carnavalConfirmado).toEqual({ dataPublicacao: '2026-02-18', dataInicio: '2026-02-19', dataVencimento: '2026-02-25' });
  });

  it('fórum fechado confirmado adia a publicação para o primeiro dia útil a partir de 07/01', () => {
    // Arrange: disponibilização na segunda 2026-12-21

    // Act
    const confirmado = calcularPrazo('2026-12-21', 5, 'uteis', COM_FORENSE_FICTICIO);
    const naoConfirmado = calcularPrazo('2026-12-21', 5, 'uteis', CONFIRMADOS);

    // Assert: a publicação muda; início e vencimento não, por causa da suspensão do art. 220
    expect(confirmado).toEqual({ dataPublicacao: '2027-01-07', dataInicio: '2027-01-21', dataVencimento: '2027-01-27' });
    expect(naoConfirmado).toEqual({ dataPublicacao: '2026-12-22', dataInicio: '2027-01-21', dataVencimento: '2027-01-27' });
  });

  it('fórum fechado confirmado com 07/01 num domingo: publicação em 08/01', () => {
    // Arrange: disponibilização em 2028-12-29; 07/01/2029 é domingo

    // Act
    const prazo = calcularPrazo('2028-12-29', 5, 'uteis', COM_FORENSE_FICTICIO);

    // Assert: 21/01/2029 também é domingo, e o início vai para 22/01
    expect(prazo).toEqual({ dataPublicacao: '2029-01-08', dataInicio: '2029-01-22', dataVencimento: '2029-01-26' });
  });

  it('a suspensão do art. 220 não adia a publicação feita com expediente, só o início', () => {
    // Arrange: 2027-01-15 é sexta, suspenso, com o fórum aberto

    // Act
    const prazo = calcularPrazo('2027-01-15', 1, 'uteis', COM_FORENSE_FICTICIO);

    // Assert
    expect(prazo).toEqual({ dataPublicacao: '2027-01-18', dataInicio: '2027-01-21', dataVencimento: '2027-01-21' });
  });

  it('a suspensão do art. 220 pausa a contagem no meio e ela retoma em 21/01', () => {
    // Arrange: publicação em 2026-12-17, quinta; início 18/12; dia 2 só em 21/01

    // Act
    const prazo = calcularPrazo('2026-12-16', 2, 'uteis', CONFIRMADOS);

    // Assert
    expect(prazo).toEqual({ dataPublicacao: '2026-12-17', dataInicio: '2026-12-18', dataVencimento: '2027-01-21' });
  });

  it('feriado na borda: vencimento que cairia no feriado passa para o próximo dia útil', () => {
    // Arrange: início em 2026-04-17, sexta; 3 dias úteis, o terceiro seria Tiradentes, terça 21/04

    // Act
    const comFeriado = calcularPrazo('2026-04-15', 3, 'uteis', CONFIRMADOS);
    const semFeriado = calcularPrazo('2026-04-15', 3, 'uteis', VAZIO);

    // Assert
    expect(semFeriado.dataVencimento).toBe('2026-04-21');
    expect(comFeriado.dataVencimento).toBe('2026-04-22');
  });

  it('feriado forense confirmado no meio da contagem não conta: Dia da Justiça', () => {
    // Arrange: publicação em 2026-12-04, início em 07/12

    // Act
    const confirmado = calcularPrazo('2026-12-03', 3, 'uteis', COM_FORENSE_FICTICIO);
    const naoConfirmado = calcularPrazo('2026-12-03', 3, 'uteis', CONFIRMADOS);

    // Assert
    expect(confirmado.dataVencimento).toBe('2026-12-10');
    expect(naoConfirmado.dataVencimento).toBe('2026-12-09');
  });

  it('feriado no dia do início: o início vai para o próximo dia útil', () => {
    // Arrange: 2026-06-02 é terça; Corpus Christi confirmado em 04/06

    // Act
    const prazo = calcularPrazo('2026-06-02', 1, 'uteis', COM_FORENSE_FICTICIO);

    // Assert
    expect(prazo).toEqual({ dataPublicacao: '2026-06-03', dataInicio: '2026-06-05', dataVencimento: '2026-06-05' });
  });

  it('corridos: vencimento num domingo é prorrogado para segunda', () => {
    // Arrange: início em 2026-06-03; 12 dias corridos terminam no domingo 14/06

    // Act
    const prazo = calcularPrazo('2026-06-01', 12, 'corridos', VAZIO);

    // Assert
    expect(prazo).toEqual({ dataPublicacao: '2026-06-02', dataInicio: '2026-06-03', dataVencimento: '2026-06-15' });
  });

  it('corridos: vencimento em feriado confirmado é prorrogado para o próximo dia útil', () => {
    // Arrange: início em 2026-12-02; 7 dias corridos terminam em 08/12, Dia da Justiça

    // Act
    const confirmado = calcularPrazo('2026-11-30', 7, 'corridos', COM_FORENSE_FICTICIO);
    const naoConfirmado = calcularPrazo('2026-11-30', 7, 'corridos', CONFIRMADOS);

    // Assert
    expect(confirmado.dataVencimento).toBe('2026-12-09');
    expect(naoConfirmado.dataVencimento).toBe('2026-12-08');
  });

  // Fora do escopo cível: a regra de suspensão em dias corridos não é afirmada.
  it.todo('corridos atravessando o recesso: regra penal (CPP, art. 798 e art. 798-A) não coberta');
});

// Ponta a ponta, da disponibilização ao vencimento, com o calendário real do
// v1: só os feriados confirmados. O termo inicial é crítico: cada caso precisa
// ser conferido por uma advogada antes de o motor ser usado para valer.
describe('calcularPrazo: ponta a ponta [a confirmar com a advogada]', () => {
  it.each([
    {
      caso: '15 dias úteis atravessando a suspensão de fim de ano',
      disponibilizacao: '2026-12-11', dias: 15, tipo: 'uteis' as const,
      esperado: { dataPublicacao: '2026-12-14', dataInicio: '2026-12-15', dataVencimento: '2027-02-04' },
    },
    {
      caso: '15 dias úteis com Tiradentes; Quinta e Sexta-feira Santa ainda não confirmadas',
      disponibilizacao: '2026-04-02', dias: 15, tipo: 'uteis' as const,
      esperado: { dataPublicacao: '2026-04-03', dataInicio: '2026-04-06', dataVencimento: '2026-04-27' },
    },
    {
      caso: '5 dias úteis com disponibilização suspensa e fórum aberto',
      disponibilizacao: '2027-01-15', dias: 5, tipo: 'uteis' as const,
      esperado: { dataPublicacao: '2027-01-18', dataInicio: '2027-01-21', dataVencimento: '2027-01-27' },
    },
    {
      caso: '5 dias úteis com disponibilização na véspera da suspensão',
      disponibilizacao: '2026-12-18', dias: 5, tipo: 'uteis' as const,
      esperado: { dataPublicacao: '2026-12-21', dataInicio: '2027-01-21', dataVencimento: '2027-01-27' },
    },
    {
      caso: '3 dias úteis passando pelo 29 de fevereiro de 2028',
      disponibilizacao: '2028-02-25', dias: 3, tipo: 'uteis' as const,
      esperado: { dataPublicacao: '2028-02-28', dataInicio: '2028-02-29', dataVencimento: '2028-03-02' },
    },
    {
      caso: '10 dias corridos',
      disponibilizacao: '2026-06-01', dias: 10, tipo: 'corridos' as const,
      esperado: { dataPublicacao: '2026-06-02', dataInicio: '2026-06-03', dataVencimento: '2026-06-12' },
    },
  ])('$caso', ({ disponibilizacao, dias, tipo, esperado }) => {
    // Arrange: só os feriados confirmados, de 2026 a 2029

    // Act
    const prazo = calcularPrazo(disponibilizacao, dias, tipo, CONFIRMADOS);

    // Assert
    expect(prazo).toEqual(esperado);
  });
});

describe('janelaDoCalendario', () => {
  it.each([
    { disponibilizacao: '2026-12-11', dias: 15, esperado: { inicio: '2026-01-01', fim: '2027-12-31' }, caso: '90 dias depois cai em 2027' },
    { disponibilizacao: '2026-06-01', dias: 15, esperado: { inicio: '2026-01-01', fim: '2026-12-31' }, caso: 'tudo dentro de 2026' },
    { disponibilizacao: '2026-10-02', dias: 1, esperado: { inicio: '2026-01-01', fim: '2026-12-31' }, caso: '62 dias depois ainda é 2026' },
    { disponibilizacao: '2026-11-01', dias: 1, esperado: { inicio: '2026-01-01', fim: '2027-12-31' }, caso: '62 dias depois já é 2027' },
  ])('anos inteiros até 2 × dias + 60 dias corridos depois: $caso', ({ disponibilizacao, dias, esperado }) => {
    expect(janelaDoCalendario(disponibilizacao, dias)).toEqual(esperado);
  });

  it('o vencimento cai dentro da janela mesmo com todo o calendário de MG confirmado', () => {
    // Arrange: pior caso, com o forense confirmado, de 2026 a 2045, para cobrir até o teto
    const anos = Array.from({ length: 20 }, (_, i) => 2026 + i);
    const naoUteis = montarNaoUteis(anos.flatMap((ano) => [...feriadosNacionais(ano), ...forenseFicticio(ano)]), 'TJMG');
    const disponibilizacoes = Array.from({ length: 53 }, (_, i) => somarDias('2026-01-02', i * 7)) // sextas de 2026
      .concat(['2026-12-18', '2026-12-19', '2026-12-31', '2027-01-06', '2027-01-20']);
    const prazos = [1, 2, 5, 15, 30, 60, 100, 365, 1000, DIAS_MAXIMOS];

    // Act
    const foraDaJanela = disponibilizacoes.flatMap((disponibilizacao) => prazos.flatMap((dias) =>
      (['uteis', 'corridos'] as const)
        .map((tipo) => ({ disponibilizacao, dias, tipo, vencimento: calcularPrazo(disponibilizacao, dias, tipo, naoUteis).dataVencimento }))
        .filter(({ disponibilizacao: d, vencimento }) => vencimento > janelaDoCalendario(d, dias).fim)));

    // Assert
    expect(foraDaJanela).toEqual([]);
  });

  it.each([
    { dias: 0, caso: 'zero dias' },
    { dias: 2.5, caso: 'dias fracionário' },
    { dias: DIAS_MAXIMOS + 1, caso: 'acima do teto' },
  ])('rejeita $caso com RangeError', ({ dias }) => {
    expect(() => janelaDoCalendario('2026-12-11', dias)).toThrow(RangeError);
  });

  it('rejeita data inválida com RangeError', () => {
    expect(() => janelaDoCalendario('2026-02-30', 15)).toThrow(RangeError);
  });
});

describe('anosSemFeriadoNacional', () => {
  const nacionaisDe = (...anos: number[]) => anos.flatMap((ano) => feriadosNacionais(ano));

  it('janela toda cadastrada: lista vazia', () => {
    expect(anosSemFeriadoNacional({ inicio: '2026-01-01', fim: '2027-12-31' }, nacionaisDe(2026, 2027))).toEqual([]);
  });

  it('aponta cada ano da janela sem nacional, inclusive no meio', () => {
    // Arrange: 2027 e 2029 sem linha
    const feriados = nacionaisDe(2026, 2028);

    // Act
    const faltando = anosSemFeriadoNacional({ inicio: '2026-01-01', fim: '2029-12-31' }, feriados);

    // Assert
    expect(faltando).toEqual([2027, 2029]);
  });

  it('forense ou nacional não confirmado não conta como ano cadastrado', () => {
    // Arrange: 2026 só com o forense confirmado da 008, 2027 com nacionais não confirmados
    const feriados = [
      ...sementeDa008(),
      ...feriadosNacionais(2027).map((f) => ({ ...f, confirmado: false })),
    ];

    // Act
    const faltando = anosSemFeriadoNacional({ inicio: '2026-01-01', fim: '2027-12-31' }, feriados);

    // Assert
    expect(faltando).toEqual([2026, 2027]);
  });

  it('com a semente de 2026 a 2031, um vencimento em 2032 é apontado', () => {
    // Arrange
    const semente = nacionaisDe(2026, 2027, 2028, 2029, 2030, 2031);

    // Act
    const faltando = anosSemFeriadoNacional({ inicio: '2031-10-06', fim: '2032-01-15' }, semente);

    // Assert
    expect(faltando).toEqual([2032]);
  });

  it('perto do fim da semente, um prazo que vence dentro dela não é recusado', () => {
    // Arrange: a janela com folga já toca 2032, mas o vencimento fica em 2031
    const semente = nacionaisDe(2026, 2027, 2028, 2029, 2030, 2031);
    const janela = janelaDoCalendario('2031-10-06', 15);
    const { dataVencimento } = calcularPrazo('2031-10-06', 15, 'uteis', montarNaoUteis(semente, 'TJMG'));

    // Act
    const faltando = anosSemFeriadoNacional({ inicio: '2031-10-06', fim: dataVencimento }, semente);

    // Assert
    expect(janela.fim).toBe('2032-12-31');
    expect(dataVencimento.slice(0, 4)).toBe('2031');
    expect(faltando).toEqual([]);
  });

  it('rejeita janela com data inválida', () => {
    expect(() => anosSemFeriadoNacional({ inicio: '2026-02-30', fim: '2026-12-31' }, [])).toThrow(RangeError);
  });
});

// ── Calendário forense por tribunal (migration 008) ──────────────────────────

/** As linhas de forense do INSERT da 008, lidas do próprio arquivo. */
function sementeDa008(): FeriadoDoCalendario[] {
  const sql = readFileSync(path.join(__dirname, '../../../database/008_calendario_forense.sql'), 'utf8');
  const valores = sql.slice(sql.indexOf('INSERT INTO public.feriado'), sql.indexOf('ON CONFLICT ON CONSTRAINT feriado_'));
  const tuplas = valores.split('\n').filter((l) => /^\s*\(/.test(l));
  const linha = /^\s*\('(\d{4}-\d{2}-\d{2})', 'forense', 'MG', '(TJMG|TRF6)', '[^']*', true, '[^']+'\),?$/gm;
  const linhas = [...valores.matchAll(linha)].map(([, data, tribunal]) => ({ data, abrangencia: 'forense', tribunal, confirmado: true }));
  // Toda tupla do INSERT casou, para uma linha malformada não passar batida.
  expect(linhas).toHaveLength(tuplas.length);
  return linhas;
}

describe('semente da migration 008', () => {
  // As datas de 2026 do pedido, conferidas nas portarias; aqui, o oráculo.
  const TJMG = ['01-02', '01-05', '01-06', '02-16', '02-17', '02-18', '04-01', '04-02', '04-03', '04-20', '10-30',
    '12-07', '12-08', '12-20', '12-21', '12-22', '12-23', '12-24', '12-28', '12-29', '12-30', '12-31'];
  const TRF6 = ['01-02', '01-05', '01-06', '02-16', '02-17', '02-18', '04-01', '04-02', '04-03', '04-20', '06-04', '06-05',
    '08-10', '08-11', '10-30', '12-07', '12-08', '12-20', '12-21', '12-22', '12-23', '12-24', '12-28', '12-29', '12-30', '12-31'];
  const datasDe = (tribunal: string) => sementeDa008().filter((f) => f.tribunal === tribunal).map((f) => f.data.slice(5)).sort();

  it('o TJMG tem exatamente as datas da Portaria Conjunta 1.798/PR/2026', () => {
    expect(datasDe('TJMG')).toEqual(TJMG);
  });

  it('o TRF6 tem exatamente as datas da Portaria PRESI 1/2026', () => {
    expect(datasDe('TRF6')).toEqual(TRF6);
  });

  it('só 2026, e sem os dias de comarca ou subseção', () => {
    const semente = sementeDa008();
    expect(semente.every((f) => f.data.startsWith('2026-'))).toBe(true);
    const tjmg = new Set(datasDe('TJMG'));
    const trf6 = new Set(datasDe('TRF6'));
    expect(tjmg.has('06-04')).toBe(false); // Corpus Christi no TJMG é de comarca
    expect(tjmg.has('08-15') || trf6.has('08-15')).toBe(false);
    expect(trf6.has('02-13')).toBe(false);
    expect(tjmg.has('01-07')).toBe(false); // não confirmado como suspensão; já cai no art. 220
  });
});

describe('prazo com o calendário do tribunal (semente da 008)', () => {
  const linhas: FeriadoDoCalendario[] = [...feriadosNacionais(2026), ...feriadosNacionais(2027), ...sementeDa008()];
  const doTjmg = montarNaoUteis(linhas, 'TJMG');
  const doTrf6 = montarNaoUteis(linhas, 'TRF6');

  it.each([
    { disponibilizacao: '2026-06-01', tjmg: '2026-06-09', trf6: '2026-06-11', caso: 'Corpus Christi (04/06) e 05/06 fecham só o TRF6' },
    { disponibilizacao: '2026-08-05', tjmg: '2026-08-13', trf6: '2026-08-17', caso: '10/08 e 11/08 fecham só o TRF6' },
  ])('5 dias úteis: $caso', ({ disponibilizacao, tjmg, trf6 }) => {
    // Act
    const noTjmg = calcularPrazo(disponibilizacao, 5, 'uteis', doTjmg);
    const noTrf6 = calcularPrazo(disponibilizacao, 5, 'uteis', doTrf6);

    // Assert
    expect(noTjmg.dataVencimento).toBe(tjmg);
    expect(noTrf6.dataVencimento).toBe(trf6);
  });

  it('a Quarta-feira de Cinzas (18/02) fecha os dois: mesmo vencimento', () => {
    // Arrange: início em 12/02; Carnaval 16 e 17/02 e Cinzas 18/02 fechados nos dois
    // Act
    const noTjmg = calcularPrazo('2026-02-10', 5, 'uteis', doTjmg);
    const noTrf6 = calcularPrazo('2026-02-10', 5, 'uteis', doTrf6);
    const soNacional = calcularPrazo('2026-02-10', 5, 'uteis', montarNaoUteis(linhas, null));

    // Assert: 12, 13, 19, 20, 23. Só com o nacional, 16, 17 e 18 contariam.
    expect(noTjmg.dataVencimento).toBe('2026-02-23');
    expect(noTrf6.dataVencimento).toBe('2026-02-23');
    expect(soNacional.dataVencimento).toBe('2026-02-18');
  });

  it('lado seguro: tirar qualquer dia forense do calendário nunca atrasa o vencimento', () => {
    // Arrange: cada disponibilização de 2026, de 3 em 3 dias, com prazos curtos e longos
    const violacoes: string[] = [];
    for (const tribunal of ['TJMG', 'TRF6']) {
      const completo = montarNaoUteis(linhas, tribunal);
      const forenses = sementeDa008().filter((f) => f.tribunal === tribunal);
      for (let d = '2026-01-01'; d <= '2026-12-31'; d = somarDias(d, 3)) {
        for (const dias of [1, 5, 15]) {
          for (const tipo of ['uteis', 'corridos'] as const) {
            const base = calcularPrazo(d, dias, tipo, completo).dataVencimento;
            for (const omitido of forenses) {
              // Act: o mesmo prazo com um dia forense a menos
              const semUm = new Set(completo);
              semUm.delete(omitido.data);
              const venc = calcularPrazo(d, dias, tipo, semUm).dataVencimento;
              if (venc > base) violacoes.push(`${tribunal} ${d} ${dias} ${tipo} sem ${omitido.data}: ${venc} > ${base}`);
            }
          }
        }
      }
    }

    // Assert
    expect(violacoes).toEqual([]);
  });
});

describe('anosSemCoberturaForense', () => {
  const cobertura = [{ tribunal: 'TJMG', ano: 2026 }, { tribunal: 'TRF6', ano: 2026 }];

  it('prazo todo em ano coberto: nenhum ano faltando', () => {
    expect(anosSemCoberturaForense({ inicio: '2026-03-02', fim: '2026-03-20' }, 'TJMG', cobertura)).toEqual([]);
  });

  it('prazo que encosta em 2027: aponta 2027', () => {
    expect(anosSemCoberturaForense({ inicio: '2026-12-11', fim: '2027-02-04' }, 'TJMG', cobertura)).toEqual([2027]);
  });

  it('a cobertura de outro tribunal não vale', () => {
    expect(anosSemCoberturaForense({ inicio: '2026-03-02', fim: '2026-03-20' }, 'TRT3', cobertura)).toEqual([2026]);
  });

  it('tribunal fora do calendário (null): todos os anos do intervalo', () => {
    expect(anosSemCoberturaForense({ inicio: '2026-12-11', fim: '2027-02-04' }, null, cobertura)).toEqual([2026, 2027]);
  });

  it('rejeita intervalo com data inválida', () => {
    expect(() => anosSemCoberturaForense({ inicio: '2026-02-30', fim: '2026-12-31' }, 'TJMG', [])).toThrow(RangeError);
  });
});

describe('normalizarTribunal', () => {
  it.each([
    ['TJMG', 'TJMG'], ['tjmg', 'TJMG'], [' TJ-MG ', 'TJMG'], ['TJ MG', 'TJMG'], ['TJ/MG', 'TJMG'], ['TJ.MG', 'TJMG'],
    ['TRF6', 'TRF6'], ['trf6', 'TRF6'], ['TRF-6', 'TRF6'], ['TRF 6', 'TRF6'],
  ])('%j vira %j', (sigla, esperado) => {
    expect(normalizarTribunal(sigla)).toBe(esperado);
  });

  // Lista conservadora: casar demais aplica o calendário do tribunal errado.
  it.each([
    'TRF6A', 'TRF 6a Regiao', 'TRF 6ª Região', 'TRF06', 'TRF6 REGIAO', 'TRF6 SJMG', 'TJMG2', 'TJMGX',
    'TRT3', 'TJSP', 'TRF1', 'TRF16', 'TRF60', 'STJ', 'TRF', '', '   ', null, undefined,
  ])('%j fica fora do calendário (null)', (sigla) => {
    expect(normalizarTribunal(sigla)).toBeNull();
  });
});

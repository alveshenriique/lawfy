import { describe, expect, it } from 'vitest';
import { feriadosDoAno, feriadosDoDia, pascoa, rotuloDoFeriado } from './feriados';

describe('pascoa', () => {
  // Datas publicadas do domingo de Páscoa, inclusive as pontas da faixa (22/03 e
  // 25/04) e os anos seculares, bissexto (2000) e não (2100).
  it.each([
    [2000, '2000-04-23'],
    [2008, '2008-03-23'],
    [2018, '2018-04-01'],
    [2019, '2019-04-21'],
    [2024, '2024-03-31'],
    [2025, '2025-04-20'],
    [2026, '2026-04-05'],
    [2027, '2027-03-28'],
    [2038, '2038-04-25'],
    [2079, '2079-04-23'],
    [2100, '2100-03-28'],
    [2285, '2285-03-22'],
  ])('%i: %s', (ano, esperado) => {
    expect(pascoa(ano)).toBe(esperado);
  });
});

// Todos os feriados do ano, um por linha, na ordem do mapa.
const linhas = (ano: number) => [...feriadosDoAno(ano)].flatMap(([data, doDia]) => doDia.map(f => [data, f.nome, f.tipo]));

describe('feriadosDoAno', () => {
  it('os fixos de 2026, todos feriado', () => {
    expect(linhas(2026).filter(([, nome]) => !['Carnaval', 'Sexta-feira Santa', 'Corpus Christi'].includes(nome))).toEqual([
      ['2026-01-01', 'Confraternização Universal', 'feriado'],
      ['2026-04-21', 'Tiradentes', 'feriado'],
      ['2026-05-01', 'Dia do Trabalho', 'feriado'],
      ['2026-09-07', 'Independência do Brasil', 'feriado'],
      ['2026-10-12', 'Nossa Senhora Aparecida', 'feriado'],
      ['2026-11-02', 'Finados', 'feriado'],
      ['2026-11-15', 'Proclamação da República', 'feriado'],
      ['2026-11-20', 'Dia Nacional de Zumbi e da Consciência Negra', 'feriado'],
      ['2026-12-25', 'Natal', 'feriado'],
    ]);
  });

  it.each([
    // Páscoa em 20/04: Carnaval em março.
    [2025, { carnaval: '2025-03-04', sexta: '2025-04-18', corpus: '2025-06-19' }],
    [2026, { carnaval: '2026-02-17', sexta: '2026-04-03', corpus: '2026-06-04' }],
    // Bissexto com Páscoa em março: o Carnaval passa pelo 29 de fevereiro.
    [2024, { carnaval: '2024-02-13', sexta: '2024-03-29', corpus: '2024-05-30' }],
    // Páscoa em 01/04: a Sexta-feira Santa vira o mês para trás, em março.
    [2018, { carnaval: '2018-02-13', sexta: '2018-03-30', corpus: '2018-05-31' }],
    // Secular bissexto, com a Sexta-feira Santa em 21/04.
    [2000, { carnaval: '2000-03-07', sexta: '2000-04-21', corpus: '2000-06-22' }],
    // Secular não bissexto: fevereiro de 28 dias no caminho do Carnaval.
    [2100, { carnaval: '2100-02-09', sexta: '2100-03-26', corpus: '2100-05-27' }],
    // Páscoa no primeiro dia possível.
    [2285, { carnaval: '2285-02-03', sexta: '2285-03-20', corpus: '2285-05-21' }],
  ])('os móveis de %i, a partir da Páscoa: Carnaval e Corpus Christi são ponto facultativo', (ano, { carnaval, sexta, corpus }) => {
    const f = feriadosDoAno(ano);
    expect(f.get(carnaval)).toContainEqual({ nome: 'Carnaval', tipo: 'facultativo' });
    expect(f.get(sexta)).toContainEqual({ nome: 'Sexta-feira Santa', tipo: 'feriado' });
    expect(f.get(corpus)).toContainEqual({ nome: 'Corpus Christi', tipo: 'facultativo' });
    // Doze no ano, mesmo quando dois caem no mesmo dia.
    expect(linhas(ano)).toHaveLength(12);
  });

  it.each([2000, 2079])('em %i, a Sexta-feira Santa cai em 21/04: o dia tem os dois, e o ano, um dia a menos', ano => {
    const f = feriadosDoAno(ano);
    expect(f.get(`${ano}-04-21`)).toEqual([
      { nome: 'Tiradentes', tipo: 'feriado' },
      { nome: 'Sexta-feira Santa', tipo: 'feriado' },
    ]);
    expect(f.size).toBe(11);
    expect(linhas(ano)).toHaveLength(12);
  });

  it('ano comum: doze dias com um feriado cada', () => {
    const f = feriadosDoAno(2026);
    expect(f.size).toBe(12);
    expect([...f.values()].every(doDia => doDia.length === 1)).toBe(true);
  });
});

describe('feriadosDoDia', () => {
  it('na virada do ano, o 31/12 não tem feriado e o 01/01 do ano seguinte tem', () => {
    expect(feriadosDoDia('2026-12-31')).toEqual([]);
    expect(feriadosDoDia('2027-01-01')).toEqual([{ nome: 'Confraternização Universal', tipo: 'feriado' }]);
    expect(feriadosDoDia('2026-12-25')).toEqual([{ nome: 'Natal', tipo: 'feriado' }]);
    expect(feriadosDoDia('2027-02-09')).toEqual([{ nome: 'Carnaval', tipo: 'facultativo' }]);
  });

  it('dia comum é vazio, e data malformada é erro', () => {
    expect(feriadosDoDia('2026-12-24')).toEqual([]);
    expect(() => feriadosDoDia('2026-02-30')).toThrow('Data inválida');
  });
});

describe('rotuloDoFeriado', () => {
  it('feriado e ponto facultativo com rótulos distintos', () => {
    expect(rotuloDoFeriado({ nome: 'Natal', tipo: 'feriado' })).toBe('Feriado: Natal');
    expect(rotuloDoFeriado({ nome: 'Carnaval', tipo: 'facultativo' })).toBe('Ponto facultativo: Carnaval');
  });
});

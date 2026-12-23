import { describe, expect, it } from 'vitest';
import {
  casarIntimacoes,
  indexarProcessosPorDigitos,
  janelaDeConsulta,
  somenteDigitos,
} from './intimacoes';

describe('somenteDigitos', () => {
  it.each([
    { texto: '0708976-16.2018.8.13.0024', esperado: '07089761620188130024', caso: 'número com máscara CNJ' },
    { texto: '07089761620188130024', esperado: '07089761620188130024', caso: 'número já só com dígitos' },
    { texto: ' 0708976 16 2018 ', esperado: '0708976162018', caso: 'espaços' },
    { texto: 'sem número', esperado: '', caso: 'nenhum dígito' },
    { texto: '', esperado: '', caso: 'vazio' },
    { texto: null, esperado: '', caso: 'nulo' },
    { texto: undefined, esperado: '', caso: 'indefinido' },
  ])('$caso', ({ texto, esperado }) => {
    // Arrange: dados vêm da tabela

    // Act
    const resultado = somenteDigitos(texto);

    // Assert
    expect(resultado).toBe(esperado);
  });
});

describe('janelaDeConsulta', () => {
  it.each([
    { hoje: '2026-12-15', inicio: '2026-12-01', caso: '15 dias dentro do mês, hoje incluído' },
    { hoje: '2026-03-10', inicio: '2026-02-24', caso: 'vira para fevereiro comum' },
    { hoje: '2028-03-10', inicio: '2028-02-25', caso: 'vira para fevereiro bissexto' },
    { hoje: '2027-01-05', inicio: '2026-12-22', caso: 'vira o ano' },
  ])('$hoje -> $inicio a $hoje ($caso)', ({ hoje, inicio }) => {
    // Arrange: dados vêm da tabela

    // Act
    const janela = janelaDeConsulta(hoje);

    // Assert
    expect(janela).toEqual({ inicio, fim: hoje });
  });

  it('com 1 dia a janela é só hoje', () => {
    // Arrange
    const hoje = '2026-12-15';

    // Act
    const janela = janelaDeConsulta(hoje, 1);

    // Assert
    expect(janela).toEqual({ inicio: hoje, fim: hoje });
  });

  it.each([
    { hoje: '2026-12-15', dias: 0, caso: 'zero dias' },
    { hoje: '2026-12-15', dias: -3, caso: 'dias negativos' },
    { hoje: '2026-12-15', dias: 2.5, caso: 'dias fracionário' },
    { hoje: '15/12/2026', dias: 15, caso: 'hoje fora do formato' },
  ])('rejeita $caso com RangeError', ({ hoje, dias }) => {
    // Arrange: dados vêm da tabela

    // Act
    const chamar = () => janelaDeConsulta(hoje, dias);

    // Assert
    expect(chamar).toThrow(RangeError);
  });
});

describe('indexarProcessosPorDigitos', () => {
  it('indexa pelos dígitos, com ou sem máscara no cadastro', () => {
    // Arrange
    const processos = [
      { id: 1, numero_processo: '0708976-16.2018.8.13.0024' },
      { id: 2, numero_processo: '18236482520158130024' },
    ];

    // Act
    const indice = indexarProcessosPorDigitos(processos);

    // Assert
    expect([...indice]).toEqual([
      ['07089761620188130024', 1],
      ['18236482520158130024', 2],
    ]);
  });

  it('ignora processo sem número ou sem dígitos', () => {
    // Arrange
    const processos = [
      { id: 1, numero_processo: null },
      { id: 2, numero_processo: '' },
      { id: 3, numero_processo: '---' },
    ];

    // Act
    const indice = indexarProcessosPorDigitos(processos);

    // Assert
    expect(indice.size).toBe(0);
  });

  it('deixa de fora número ambíguo, que dá os mesmos dígitos em dois processos', () => {
    // Arrange
    const processos = [
      { id: 1, numero_processo: '0708976-16.2018.8.13.0024' },
      { id: 2, numero_processo: '07089761620188130024' },
      { id: 3, numero_processo: '0708976-16.2018.8.13.0024' }, // terceiro com os mesmos dígitos
      { id: 4, numero_processo: '18236482520158130024' },
    ];

    // Act
    const indice = indexarProcessosPorDigitos(processos);

    // Assert
    expect([...indice]).toEqual([['18236482520158130024', 4]]);
  });

  it('o mesmo processo repetido não é ambíguo', () => {
    // Arrange
    const processos = [
      { id: 1, numero_processo: '0708976-16.2018.8.13.0024' },
      { id: 1, numero_processo: '0708976-16.2018.8.13.0024' },
    ];

    // Act
    const indice = indexarProcessosPorDigitos(processos);

    // Assert
    expect([...indice]).toEqual([['07089761620188130024', 1]]);
  });
});

describe('casarIntimacoes', () => {
  const indice = new Map([
    ['07089761620188130024', 10],
    ['18236482520158130024', 20],
  ]);

  it('agrupa por processo as intimações que casam pelos dígitos', () => {
    // Arrange
    const intimacoes = [
      { id: 'a', numero_processo: '07089761620188130024' },
      { id: 'b', numero_processo: '0708976-16.2018.8.13.0024' },
      { id: 'c', numero_processo: '18236482520158130024' },
    ];

    // Act
    const porProcesso = casarIntimacoes(intimacoes, indice);

    // Assert
    expect([...porProcesso]).toEqual([
      [10, ['a', 'b']],
      [20, ['c']],
    ]);
  });

  it('deixa de fora intimação sem número ou sem processo correspondente', () => {
    // Arrange
    const intimacoes = [
      { id: 'a', numero_processo: '07844392720198130024' },
      { id: 'b', numero_processo: null },
      { id: 'c', numero_processo: '' },
      { id: 'd', numero_processo: '0708976162018' }, // parte do número não casa
    ];

    // Act
    const porProcesso = casarIntimacoes(intimacoes, indice);

    // Assert
    expect(porProcesso.size).toBe(0);
  });
});

import { describe, expect, it } from 'vitest';
import type { Financeiro } from '../types/financeiro';
import {
  clientesNovosNoMes, dataPorExtenso, emCentavos, formatarCentavos, formatarCentavosNoCard, resumoDeHoje, resumoDosRecebiveis, saudacao,
} from './dashboard';

// Intl separa o "R$" com espaço não separável.
const brl = (texto: string) => texto.replace(' ', '\u00a0');

describe('saudacao: pela hora de São Paulo, não do navegador', () => {
  it.each([
    ['2027-03-16T07:59:00Z', 'Boa noite'], // 04h59 em São Paulo
    ['2027-03-16T08:00:00Z', 'Bom dia'], // 05h00
    ['2027-03-16T14:59:00Z', 'Bom dia'], // 11h59
    ['2027-03-16T15:00:00Z', 'Boa tarde'], // 12h00
    ['2027-03-16T20:59:00Z', 'Boa tarde'], // 17h59
    ['2027-03-16T21:00:00Z', 'Boa noite'], // 18h00
    ['2027-03-17T02:30:00Z', 'Boa noite'], // 23h30 do dia 16, já 17 em UTC
  ])('%s → %s', (instante, esperado) => {
    expect(saudacao(new Date(instante))).toBe(esperado);
  });
});

describe('dataPorExtenso', () => {
  it('dia da semana com maiúscula, mês por extenso e ano', () => {
    expect(dataPorExtenso('2027-03-16')).toBe('Terça-feira, 16 de março de 2027');
    expect(dataPorExtenso('2026-12-31')).toBe('Quinta-feira, 31 de dezembro de 2026');
    expect(dataPorExtenso('2028-02-29')).toBe('Terça-feira, 29 de fevereiro de 2028');
  });
});

describe('resumoDeHoje', () => {
  it('os três, com plural e "e" antes do último', () => {
    expect(resumoDeHoje({ prazos: 2, audiencias: 1, parcelas: 1 })).toBe('2 prazos, 1 audiência e 1 parcela hoje');
    expect(resumoDeHoje({ prazos: 1, audiencias: 3, parcelas: 2 })).toBe('1 prazo, 3 audiências e 2 parcelas hoje');
  });

  it('o que é zero não entra', () => {
    expect(resumoDeHoje({ prazos: 2, audiencias: 0, parcelas: 1 })).toBe('2 prazos e 1 parcela hoje');
    expect(resumoDeHoje({ prazos: 0, audiencias: 1, parcelas: 0 })).toBe('1 audiência hoje');
  });

  it('nada hoje', () => {
    expect(resumoDeHoje({ prazos: 0, audiencias: 0, parcelas: 0 })).toBe('Nenhum prazo, audiência ou parcela hoje');
  });
});

describe('dinheiro em centavos', () => {
  it('converte reais da API, número ou texto, sem resíduo de ponto flutuante', () => {
    expect(emCentavos(0.1 + 0.2)).toBe(30);
    expect(emCentavos('1500.00')).toBe(150000);
    expect(emCentavos(1234.565)).toBe(123457);
    expect(emCentavos(0)).toBe(0);
  });

  it('formata sempre com centavos na sublinha', () => {
    expect(formatarCentavos(315000)).toBe(brl('R$ 3.150,00'));
    expect(formatarCentavos(0)).toBe(brl('R$ 0,00'));
  });

  it('no card, esconde só centavos zerados e nunca arredonda', () => {
    expect(formatarCentavosNoCard(3855000)).toBe(brl('R$ 38.550'));
    expect(formatarCentavosNoCard(3855050)).toBe(brl('R$ 38.550,50'));
    expect(formatarCentavosNoCard(3855099)).toBe(brl('R$ 38.550,99'));
    expect(formatarCentavosNoCard(1)).toBe(brl('R$ 0,01'));
  });
});

function financeiro(tipo: 'receita' | 'despesa', parcelas: [string, number | string, boolean?][]): Financeiro {
  return {
    id: 1, processo_id: 1, tipo, valor_total: 0, descricao: '', status: 'pendente', user_id: 'u',
    parcelas: parcelas.map(([data_vencimento, valor_parcela, pago = false], i) => ({
      id: i, financeiro_id: 1, valor_parcela: valor_parcela as number, data_vencimento, data_pagamento: null, pago, user_id: 'u',
    })),
  };
}

describe('resumoDosRecebiveis', () => {
  const hoje = '2027-03-16';

  it('soma o a receber e o atraso em centavos, e conta as parcelas de hoje a hoje + 30', () => {
    const r = resumoDosRecebiveis([
      financeiro('receita', [
        ['2027-03-10', 1500.1], // atraso
        ['2027-03-15', '1649.9'], // atraso, ontem
        ['2027-03-16', 1500], // hoje: vencendo
        ['2027-04-15', 600], // hoje + 30: vencendo
        ['2027-04-16', 950], // hoje + 31: fora da janela, mas a receber
        ['2027-03-20', 2800, true], // paga: não conta
      ]),
    ], hoje);

    expect(r).toEqual({ aReceber: 620000, emAtraso: 315000, parcelasVencendo: 2, parcelasDeHoje: 1 });
  });

  it('despesa não é recebível', () => {
    expect(resumoDosRecebiveis([financeiro('despesa', [['2027-03-16', 100], ['2027-03-01', 50]])], hoje))
      .toEqual({ aReceber: 0, emAtraso: 0, parcelasVencendo: 0, parcelasDeHoje: 0 });
  });

  it('a janela de 30 dias vira o mês e o ano', () => {
    const r = resumoDosRecebiveis([financeiro('receita', [['2027-01-30', 10], ['2027-01-31', 10]])], '2026-12-31');
    expect(r.parcelasVencendo).toBe(1);
  });

  it('lançamento sem parcelas e lista vazia', () => {
    const semParcelas = { ...financeiro('receita', []), parcelas: undefined };
    expect(resumoDosRecebiveis([semParcelas], hoje)).toEqual({ aReceber: 0, emAtraso: 0, parcelasVencendo: 0, parcelasDeHoje: 0 });
    expect(resumoDosRecebiveis([], hoje).aReceber).toBe(0);
  });
});

describe('clientesNovosNoMes: pelo dia de São Paulo do cadastro', () => {
  it('conta só os do mês de hoje; a virada de mês segue o fuso de São Paulo', () => {
    const clientes = [
      { criado_em: '2027-03-01T03:00:00Z' }, // 00h00 de 1º de março em São Paulo
      { criado_em: '2027-03-01T02:59:00Z' }, // 23h59 de 28 de fevereiro em São Paulo
      { criado_em: '2027-04-01T02:30:00Z' }, // 23h30 de 31 de março em São Paulo
      { criado_em: '2026-03-10T12:00:00Z' }, // março, mas de outro ano
      { criado_em: 'não é data' },
    ];
    expect(clientesNovosNoMes(clientes, '2027-03-16')).toBe(2);
  });

  it('nenhum cliente', () => {
    expect(clientesNovosNoMes([], '2027-03-16')).toBe(0);
  });
});

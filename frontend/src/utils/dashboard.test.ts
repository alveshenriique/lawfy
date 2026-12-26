import { describe, expect, it } from 'vitest';
import type { Financeiro } from '../types/financeiro';
import { somarDias } from './agenda';
import {
  clientesNovosNoMes, dataPorExtenso, detalheDaParcela, diasAte, emCentavos, faixaDoVencimento, formatarCentavos, formatarCentavosNoCard,
  PARCELAS_DO_PAINEL, proximasParcelas, recebiveisPorFaixa, resumoDeHoje, resumoDosRecebiveis, saudacao, tagDaParcela,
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

describe('faixaDoVencimento: quatro faixas sem buraco nem sobreposição', () => {
  const hoje = '2027-03-16';

  it.each([
    ['2027-03-15', 'atraso'], // ontem
    ['2027-03-16', 'ate30'], // hoje
    ['2027-04-15', 'ate30'], // hoje + 30, a ponta incluída
    ['2027-04-16', 'ate90'], // hoje + 31
    ['2027-06-14', 'ate90'], // hoje + 90, a ponta incluída
    ['2027-06-15', 'depois'], // hoje + 91
    ['2020-01-01', 'atraso'],
    ['2031-01-01', 'depois'],
  ])('%s → %s', (vencimento, faixa) => {
    expect(faixaDoVencimento(vencimento, hoje)).toBe(faixa);
  });

  it('virada de ano: as pontas de 30 e 90 dias contadas no calendário', () => {
    const fimDoAno = '2026-12-15';
    expect(somarDias(fimDoAno, 30)).toBe('2027-01-14');
    expect(somarDias(fimDoAno, 90)).toBe('2027-03-15');
    expect(['2027-01-14', '2027-01-15', '2027-03-15', '2027-03-16'].map(v => faixaDoVencimento(v, fimDoAno)))
      .toEqual(['ate30', 'ate90', 'ate90', 'depois']);
  });
});

// Lançamentos de teste com ids explícitos, para a ordem e a numeração.
type ParcelaDeTeste = { id: number; venc: string; valor: number | string; pago?: boolean };
function lancamento(id: number, tipo: 'receita' | 'despesa', parcelas: ParcelaDeTeste[], processo?: Financeiro['processos']): Financeiro {
  return {
    id, processo_id: id, tipo, valor_total: 0, descricao: '', status: 'pendente', user_id: 'u', processos: processo,
    parcelas: parcelas.map(p => ({
      id: p.id, financeiro_id: id, valor_parcela: p.valor as number, data_vencimento: p.venc, data_pagamento: null, pago: p.pago ?? false, user_id: 'u',
    })),
  };
}
const somaDasFaixas = (financeiros: Financeiro[], hoje: string) =>
  recebiveisPorFaixa(financeiros, hoje).reduce((soma, f) => soma + f.centavos, 0);

describe('recebiveisPorFaixa: decompõe o mesmo total do card', () => {
  const hoje = '2027-03-16';
  const financeiros = [
    lancamento(1, 'receita', [
      { id: 1, venc: '2027-03-10', valor: 1500.1 }, // atraso
      { id: 2, venc: '2027-03-15', valor: '1649.9' }, // atraso, ontem
      { id: 3, venc: '2027-03-16', valor: 0.1 }, // hoje: até 30
      { id: 4, venc: '2027-04-15', valor: 0.2 }, // hoje + 30: até 30
      { id: 5, venc: '2027-04-16', valor: 600 }, // hoje + 31: 31 a 90
      { id: 6, venc: '2027-06-14', valor: 999.99 }, // hoje + 90: 31 a 90
      { id: 7, venc: '2027-06-15', valor: 950.01 }, // hoje + 91: depois
      { id: 8, venc: '2027-03-20', valor: 2800, pago: true }, // paga: fora
    ]),
    lancamento(2, 'despesa', [{ id: 9, venc: '2027-03-17', valor: 100 }, { id: 10, venc: '2027-03-01', valor: 50 }]),
  ];

  it('as quatro faixas, na ordem, com valor e contagem, e as fronteiras no lugar certo', () => {
    expect(recebiveisPorFaixa(financeiros, hoje)).toEqual([
      { faixa: 'atraso', rotulo: 'Em atraso', centavos: 315000, parcelas: 2 },
      { faixa: 'ate30', rotulo: 'Até 30 dias', centavos: 30, parcelas: 2 },
      { faixa: 'ate90', rotulo: '31 a 90 dias', centavos: 159999, parcelas: 2 },
      { faixa: 'depois', rotulo: 'Depois de 90 dias', centavos: 95001, parcelas: 1 },
    ]);
  });

  it('a soma das faixas é exatamente o total a receber do card, ao centavo', () => {
    expect(somaDasFaixas(financeiros, hoje)).toBe(resumoDosRecebiveis(financeiros, hoje).aReceber);
    expect(somaDasFaixas(financeiros, hoje)).toBe(570030);
  });

  it('o atraso da faixa é o atraso do card', () => {
    expect(recebiveisPorFaixa(financeiros, hoje)[0].centavos).toBe(resumoDosRecebiveis(financeiros, hoje).emAtraso);
  });

  it('a soma bate em qualquer carteira: 2000 parcelas espalhadas em torno das fronteiras', () => {
    // Gerador determinístico: datas de hoje - 120 a hoje + 150, valores com
    // centavos quebrados, algumas pagas e algumas despesas.
    let semente = 7;
    const proximo = () => (semente = (semente * 48271) % 2147483647);
    const lancamentos = Array.from({ length: 200 }, (_, l) => lancamento(l, proximo() % 5 === 0 ? 'despesa' : 'receita',
      Array.from({ length: 10 }, (_, i) => ({
        id: l * 10 + i,
        venc: somarDias('2026-11-16', proximo() % 271),
        valor: (proximo() % 1_000_000) / 100,
        pago: proximo() % 4 === 0,
      }))));

    const faixas = recebiveisPorFaixa(lancamentos, hoje);
    const resumo = resumoDosRecebiveis(lancamentos, hoje);
    expect(faixas.reduce((soma, f) => soma + f.centavos, 0)).toBe(resumo.aReceber);
    expect(faixas[0].centavos).toBe(resumo.emAtraso);
    expect(faixas.every(f => Number.isInteger(f.centavos))).toBe(true);
  });

  it('nada a receber: quatro faixas zeradas', () => {
    expect(recebiveisPorFaixa([], hoje).map(f => [f.centavos, f.parcelas])).toEqual([[0, 0], [0, 0], [0, 0], [0, 0]]);
  });
});

describe('diasAte: dias corridos entre datas, sem Date', () => {
  it.each([
    ['2027-03-16', '2027-03-16', 0],
    ['2027-03-16', '2027-03-17', 1],
    ['2027-03-16', '2027-03-15', -1],
    ['2026-12-31', '2027-01-01', 1], // virada de ano
    ['2028-02-28', '2028-03-01', 2], // bissexto
    ['2027-02-28', '2027-03-01', 1], // não bissexto
    ['2100-02-28', '2100-03-01', 1], // 2100 não é bissexto
    ['2000-02-28', '2000-03-01', 2], // 2000 é
    ['2027-01-01', '2028-01-01', 365],
    ['2028-01-01', '2029-01-01', 366],
  ])('de %s a %s: %i', (de, ate, dias) => {
    expect(diasAte(de, ate)).toBe(dias);
  });

  it('bate com somarDias em 1500 dias seguidos', () => {
    const inicio = '2026-11-20';
    for (let n = 0; n <= 1500; n += 1) expect(diasAte(inicio, somarDias(inicio, n))).toBe(n);
  });
});

describe('tagDaParcela: a linguagem da agenda', () => {
  const hoje = '2027-03-16';

  it.each([
    ['2027-03-15', 'Em atraso', 'tag-vencimento-vencido'],
    ['2026-01-01', 'Em atraso', 'tag-vencimento-vencido'],
    ['2027-03-16', 'Vence hoje', 'tag-vencimento-urgente'],
    ['2027-03-17', 'Vence amanhã', 'tag-vencimento-alerta'],
    ['2027-03-23', 'Vence em 7d', 'tag-vencimento-alerta'],
    ['2027-03-24', 'Vence em 8d', 'tag-vencimento-ok'],
    ['2027-04-25', 'Vence em 40d', 'tag-vencimento-ok'],
  ])('%s → %s', (vencimento, rotulo, classe) => {
    expect(tagDaParcela(vencimento, hoje)).toEqual({ rotulo, classe });
  });

  // Dado velho, de antes da validação: sem conta de dias, sem derrubar o painel.
  it.each(['20266-01-10', '0202-01-10 BC', '-infinity', 'infinity', '1899-12-31', '2101-01-01'])(
    'vencimento inválido %s: etiqueta neutra',
    (vencimento) => {
      expect(tagDaParcela(vencimento, hoje)).toEqual({ rotulo: 'Data inválida', classe: 'tag-vencimento-ok' });
    },
  );

  it('a parcela com vencimento inválido segue no total a receber, com o valor dela', () => {
    const financeiros = [lancamento(1, 'receita', [
      { id: 1, venc: '2027-03-20', valor: 100 },
      { id: 2, venc: '20266-01-10', valor: 250.5 },
    ])];
    expect(somaDasFaixas(financeiros, hoje)).toBe(35050);
    expect(resumoDosRecebiveis(financeiros, hoje).aReceber).toBe(35050);
    expect(proximasParcelas(financeiros).itens.map(p => p.vencimento)).toEqual(['20266-01-10', '2027-03-20']);
  });
});

describe('proximasParcelas', () => {
  const processo = (nome: string | null, numero: string | null = null, partes = 'A x B') =>
    ({ id: 1, numero_processo: numero, nome_partes: partes, clientes: nome === null ? undefined : { id: 1, nome } });

  it('só receitas não pagas, por vencimento (as em atraso primeiro), no empate pelo id', () => {
    const { itens, restantes } = proximasParcelas([
      lancamento(1, 'receita', [{ id: 30, venc: '2027-04-01', valor: 1 }, { id: 31, venc: '2027-03-01', valor: 2 }]),
      lancamento(2, 'receita', [{ id: 20, venc: '2027-04-01', valor: 3 }, { id: 21, venc: '2027-02-01', valor: 4, pago: true }]),
      lancamento(3, 'despesa', [{ id: 10, venc: '2027-01-01', valor: 5 }]),
    ]);

    expect(itens.map(p => [p.id, p.lancamento])).toEqual([[31, 1], [20, 2], [30, 1]]);
    expect(restantes).toBe(0);
  });

  it(`para em ${PARCELAS_DO_PAINEL} e diz quantas ficaram de fora`, () => {
    const parcelas = Array.from({ length: 9 }, (_, i) => ({ id: i + 1, venc: somarDias('2027-03-01', i), valor: 10 }));

    const { itens, restantes } = proximasParcelas([lancamento(1, 'receita', parcelas)]);

    expect(itens.map(p => p.id)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(restantes).toBe(3);
  });

  it('exatamente o limite: nada de fora', () => {
    const parcelas = Array.from({ length: PARCELAS_DO_PAINEL }, (_, i) => ({ id: i + 1, venc: somarDias('2027-03-01', i), valor: 10 }));
    expect(proximasParcelas([lancamento(1, 'receita', parcelas)]).restantes).toBe(0);
  });

  it('valor em centavos e a posição no lançamento, contando as pagas, pela ordem de vencimento', () => {
    const { itens } = proximasParcelas([lancamento(1, 'receita', [
      { id: 3, venc: '2027-05-10', valor: '1500.10' },
      { id: 1, venc: '2027-03-10', valor: 1500, pago: true },
      { id: 2, venc: '2027-04-10', valor: 1500 },
    ], processo('Maria Souza'))]);

    expect(itens.map(p => [p.id, p.centavos, p.posicao])).toEqual([[2, 150000, 'parcela 2 de 3'], [3, 150010, 'parcela 3 de 3']]);
    expect(detalheDaParcela(itens[1])).toEqual(['10/05/2027', brl('R$ 1.500,10'), 'parcela 3 de 3']);
  });

  it('empate de data na numeração: a ordem da API, como na tela de Financeiro', () => {
    // A paga (id 11) vem antes na API e tem a mesma data da aberta (id 10).
    const { itens } = proximasParcelas([lancamento(1, 'receita', [
      { id: 11, venc: '2027-04-10', valor: 1, pago: true },
      { id: 10, venc: '2027-04-10', valor: 1 },
    ])]);
    expect(itens.map(p => p.posicao)).toEqual(['parcela 2 de 2']);
  });

  it('título: cliente, senão o número do processo, senão a primeira linha das partes', () => {
    const titulo = (p: Financeiro['processos']) => proximasParcelas([lancamento(1, 'receita', [{ id: 1, venc: '2027-03-20', valor: 1 }], p)]).itens[0].titulo;

    expect(titulo(processo('Maria Souza', '0001'))).toBe('Maria Souza');
    expect(titulo(processo(null, '0001234-55.2026.8.13.0024'))).toBe('0001234-55.2026.8.13.0024');
    expect(titulo(processo(null, null, 'Fulano x Beltrano\nOutro'))).toBe('Fulano x Beltrano');
    expect(titulo(undefined)).toBe('Lançamento sem processo');
  });

  it('nada a receber: lista vazia', () => {
    expect(proximasParcelas([lancamento(1, 'receita', [{ id: 1, venc: '2027-03-20', valor: 1, pago: true }])])).toEqual({ itens: [], restantes: 0 });
  });
});

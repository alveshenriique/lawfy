import { describe, expect, it } from 'vitest';
import type { PrazoDaAgenda, StatusPrazo } from '../types/intimacao';
import {
  ITENS_DO_PAINEL, VAZIO_INCOMPLETO, agruparPorUrgencia, contagemDoGrupo, erroAoMarcarPrazo, fronteiraDaPagina, juntarPagina,
  ordemDaAgenda, prazosEmBreve, somarDias, tagDoVencimento, urgenciaDoPrazo,
} from './agenda';
import { hojeEmSaoPaulo } from './formatters';

function prazo(id: string, dataFim: string, status: StatusPrazo = 'aberto'): PrazoDaAgenda {
  return {
    id, intimacao_id: `int-${id}`, criado_em: '2026-12-01T12:00:00Z', descricao: null, dias: 15,
    tipo_contagem: 'uteis', data_inicio: '2026-12-01', data_fim: dataFim, status, responsavel: null, calendario_confirmado: false, intimacao: null,
  };
}

describe('somarDias', () => {
  it.each([
    ['2026-12-23', 0, '2026-12-23'],
    ['2026-12-23', 1, '2026-12-24'],
    ['2026-12-23', 7, '2026-12-30'],
    ['2026-01-31', 1, '2026-02-01'],
    ['2026-12-28', 7, '2027-01-04'],
    ['2026-12-31', 1, '2027-01-01'],
    ['2027-02-28', 1, '2027-03-01'],
    ['2028-02-28', 1, '2028-02-29'],
    ['2028-02-29', 1, '2028-03-01'],
    ['2100-02-28', 1, '2100-03-01'],
    ['2000-02-28', 1, '2000-02-29'],
    ['2026-04-30', 1, '2026-05-01'],
    ['2026-01-01', 365, '2027-01-01'],
    ['2028-01-01', 366, '2029-01-01'],
    ['2026-03-15', 100, '2026-06-23'],
  ])('%s + %i = %s', (data, dias, esperado) => {
    expect(somarDias(data, dias)).toBe(esperado);
  });

  it.each([
    ['23/12/2026', 1],
    ['2026-13-01', 1],
    ['2026-02-30', 1],
    ['2027-02-29', 1],
    ['2026-12-00', 1],
    ['', 1],
    ['2026-12-23', -1],
    ['2026-12-23', 1.5],
    ['2026-12-23', Number.NaN],
  ])('recusa entrada malformada: %s + %s', (data, dias) => {
    expect(() => somarDias(data, dias)).toThrow();
  });
});

describe('urgenciaDoPrazo', () => {
  const hoje = '2026-12-23';
  it.each([
    ['2025-12-31', 'vencidos'],
    ['2026-12-22', 'vencidos'],
    ['2026-12-23', 'hoje'],
    ['2026-12-24', 'semana'],
    ['2026-12-30', 'semana'],
    ['2026-12-31', 'depois'],
    ['2027-06-01', 'depois'],
  ] as const)('%s é %s', (dataFim, esperado) => {
    expect(urgenciaDoPrazo(dataFim, hoje)).toBe(esperado);
  });

  it('a semana atravessa a virada do ano', () => {
    expect(urgenciaDoPrazo('2027-01-04', '2026-12-28')).toBe('semana');
    expect(urgenciaDoPrazo('2027-01-05', '2026-12-28')).toBe('depois');
    expect(urgenciaDoPrazo('2026-12-27', '2026-12-28')).toBe('vencidos');
  });

  it('a semana atravessa fevereiro de ano bissexto', () => {
    expect(urgenciaDoPrazo('2028-03-01', '2028-02-23')).toBe('semana');
    expect(urgenciaDoPrazo('2028-03-02', '2028-02-23')).toBe('depois');
  });

  it('com o hoje de São Paulo: 01h UTC do dia 24 ainda é dia 23 lá', () => {
    const hojeSp = hojeEmSaoPaulo(new Date('2026-12-24T01:00:00Z'));
    expect(hojeSp).toBe('2026-12-23');
    expect(urgenciaDoPrazo('2026-12-23', hojeSp)).toBe('hoje');
    expect(urgenciaDoPrazo('2026-12-24', hojeSp)).toBe('semana');
  });
});

describe('agruparPorUrgencia', () => {
  const hoje = '2026-12-23';
  const lista = [
    prazo('a', '2026-12-01'),
    prazo('b', '2026-12-22'),
    prazo('c', '2026-12-23'),
    prazo('d', '2026-12-27'),
    prazo('e', '2027-02-01'),
  ];

  it('separa nos quatro grupos, na ordem, mantendo a ordem da API dentro de cada um', () => {
    const grupos = agruparPorUrgencia(lista, hoje);
    expect(grupos.map(g => [g.urgencia, g.titulo, g.prazos.map(p => p.id)])).toEqual([
      ['vencidos', 'Vencidos', ['a', 'b']],
      ['hoje', 'Hoje', ['c']],
      ['semana', 'Esta semana', ['d']],
      ['depois', 'Depois', ['e']],
    ]);
  });

  it('lista vazia: os quatro grupos aparecem vazios, com o texto de cada um', () => {
    const grupos = agruparPorUrgencia([], hoje);
    expect(grupos.map(g => g.prazos.length)).toEqual([0, 0, 0, 0]);
    expect(grupos.map(g => g.vazio)).toEqual([
      'Nenhum prazo vencido.', 'Nenhum prazo vence hoje.', 'Nenhum prazo nos próximos 7 dias.', 'Nenhum prazo depois desta semana.',
    ]);
  });

  it('o prazo marcado na tela sai do grupo: o único vencido cumprido deixa Vencidos com 0', () => {
    const grupos = agruparPorUrgencia([prazo('a', '2026-12-01', 'cumprido'), prazo('c', '2026-12-23')], hoje);
    expect(grupos.map(g => g.prazos.length)).toEqual([0, 1, 0, 0]);
  });

  it('perdido também sai do grupo', () => {
    expect(agruparPorUrgencia([prazo('d', '2026-12-27', 'perdido')], hoje)[2].prazos).toEqual([]);
  });

  it('lista completa: todos os grupos completos, com contagem exata', () => {
    const grupos = agruparPorUrgencia(lista, hoje);
    expect(grupos.every(g => g.completo)).toBe(true);
    expect(grupos.map(g => contagemDoGrupo(g).visivel)).toEqual(['2', '1', '1', '1']);
  });
});

describe('agruparPorUrgencia com a lista truncada (temMais)', () => {
  const hoje = '2026-12-23';
  const vencidos100 = Array.from({ length: 100 }, (_, i) => prazo(`v${i}`, `2026-${String(1 + Math.floor(i / 28)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}`));

  it('100 vencidos carregados e mais 1 que vence hoje fora do corte: nenhum grupo diz "Nenhum"', () => {
    // A API devolveu os 100 que vencem primeiro; o 101º, de hoje, ficou de fora.
    const grupos = agruparPorUrgencia(vencidos100, hoje, true);
    expect(grupos.map(g => g.completo)).toEqual([false, false, false, false]);
    expect(grupos.every(g => !g.vazio.startsWith('Nenhum'))).toBe(true);
    expect(grupos.slice(1).map(g => g.vazio)).toEqual([VAZIO_INCOMPLETO, VAZIO_INCOMPLETO, VAZIO_INCOMPLETO]);
    expect(contagemDoGrupo(grupos[0])).toEqual({ visivel: '100+', leitor: '100 prazos na agenda, pode haver mais' });
    expect(contagemDoGrupo(grupos[1])).toEqual({ visivel: '0+', leitor: '0 prazos na agenda, pode haver mais' });
  });

  it('grupos inteiros antes da fronteira estão completos; o da fronteira e os seguintes, não', () => {
    // Fronteira em "Esta semana": Vencidos e Hoje são conhecidos por inteiro.
    const grupos = agruparPorUrgencia([prazo('a', '2026-12-01'), prazo('b', '2026-12-26')], hoje, true);
    expect(grupos.map(g => [g.urgencia, g.completo])).toEqual([
      ['vencidos', true], ['hoje', true], ['semana', false], ['depois', false],
    ]);
    // Hoje vazio e completo: pode dizer "Nenhum".
    expect(grupos[1].vazio).toBe('Nenhum prazo vence hoje.');
    expect(contagemDoGrupo(grupos[0]).visivel).toBe('1');
    expect(contagemDoGrupo(grupos[2]).visivel).toBe('1+');
  });

  it('a fronteira no último dia da semana ainda deixa a semana incompleta (empate na data)', () => {
    const grupos = agruparPorUrgencia([prazo('a', '2026-12-30')], hoje, true);
    expect(grupos.map(g => g.completo)).toEqual([true, true, false, false]);
  });

  it('a fronteira exatamente hoje: Vencidos completo, Hoje em diante incompletos', () => {
    const grupos = agruparPorUrgencia([prazo('a', '2026-12-01'), prazo('b', '2026-12-23')], hoje, true);
    expect(grupos.map(g => g.completo)).toEqual([true, false, false, false]);
    expect(grupos[0].vazio).toBe('Nenhum prazo vencido.');
  });

  it('truncada e sem nenhum prazo carregado: nada é conhecido, nenhum grupo completo', () => {
    const grupos = agruparPorUrgencia([], hoje, true);
    expect(grupos.map(g => g.completo)).toEqual([false, false, false, false]);
    expect(grupos.every(g => g.vazio === VAZIO_INCOMPLETO)).toBe(true);
  });

  it('o texto do grupo incompleto não afirma que há nem que não há prazo', () => {
    expect(VAZIO_INCOMPLETO).toBe('Pode haver prazos nesta faixa além dos que a agenda mostra.');
  });

  it('a fronteira em Depois: só Depois fica incompleto', () => {
    const grupos = agruparPorUrgencia([prazo('a', '2026-12-23'), prazo('b', '2027-03-01')], hoje, true);
    expect(grupos.map(g => g.completo)).toEqual([true, true, true, false]);
    expect(grupos[2].vazio).toBe('Nenhum prazo nos próximos 7 dias.');
  });

  it('marcar o último prazo carregado não move a fronteira', () => {
    const grupos = agruparPorUrgencia([prazo('a', '2026-12-01'), prazo('b', '2026-12-26', 'cumprido')], hoje, true);
    expect(grupos.map(g => g.completo)).toEqual([true, true, false, false]);
    expect(grupos[2].prazos).toEqual([]);
    expect(grupos[2].vazio).toBe(VAZIO_INCOMPLETO);
  });

  it('a fronteira da API vale mais que a da lista: editar um prazo para longe não completa grupo', () => {
    // A API cortou em 26/12 (semana); a tela editou o último para março (depois).
    const naTela = [prazo('a', '2026-12-01'), prazo('b', '2027-03-01')];
    expect(agruparPorUrgencia(naTela, hoje, true).map(g => g.completo)).toEqual([true, true, true, false]);
    expect(agruparPorUrgencia(naTela, hoje, true, '2026-12-26').map(g => g.completo)).toEqual([true, true, false, false]);
    expect(agruparPorUrgencia(naTela, hoje, true, '2026-12-26')[2].vazio).toBe(VAZIO_INCOMPLETO);
  });

  it('contagem no singular', () => {
    const [vencidos] = agruparPorUrgencia([prazo('a', '2026-12-01')], hoje);
    expect(contagemDoGrupo(vencidos)).toEqual({ visivel: '1', leitor: '1 prazo' });
  });
});

describe('juntarPagina', () => {
  it('acrescenta no fim sem repetir o que já está na tela', () => {
    const atuais = [prazo('a', '2026-12-01'), prazo('b', '2026-12-02')];
    const junta = juntarPagina(atuais, [prazo('b', '2026-12-02'), prazo('c', '2026-12-03')]);
    expect(junta.map(p => p.id)).toEqual(['a', 'b', 'c']);
  });

  it('mantém a versão da tela do prazo repetido, com o status marcado na sessão', () => {
    const atuais = [prazo('a', '2026-12-01', 'cumprido')];
    expect(juntarPagina(atuais, [prazo('a', '2026-12-01', 'aberto')])[0].status).toBe('cumprido');
  });
});

describe('erroAoMarcarPrazo', () => {
  it.each([
    [null, 'Não foi possível confirmar a mudança agora. Tente de novo.'],
    [{ status: 0, corpo: null }, 'Não foi possível confirmar a mudança agora. Tente de novo.'],
    [{ status: 500, corpo: { erro: 'detalhe interno' } }, 'Não foi possível confirmar a mudança agora. Tente de novo.'],
    [{ status: 502, corpo: '<html>' }, 'Não foi possível confirmar a mudança agora. Tente de novo.'],
    [{ status: 401, corpo: {} }, 'Sua sessão expirou. Entre de novo para atualizar o prazo.'],
    [{ status: 404, corpo: { erro: 'Prazo não encontrado' } }, 'Este prazo não foi encontrado. Ele pode ter sido removido; recarregue a página.'],
    [{ status: 400, corpo: { erro: 'new row violates row-level security policy' } }, 'O servidor recusou a mudança. Recarregue a página e tente de novo.'],
    [{ status: 409, corpo: {} }, 'Não foi possível atualizar o prazo. Tente de novo.'],
  ])('%j', (resposta, esperado) => {
    expect(erroAoMarcarPrazo(resposta)).toBe(esperado);
  });

  it('nunca mostra o corpo cru do servidor', () => {
    expect(erroAoMarcarPrazo({ status: 400, corpo: { erro: 'new row violates row-level security policy' } }))
      .not.toContain('row-level');
  });
});

describe('fronteiraDaPagina e ordemDaAgenda', () => {
  it('maior vencimento, somando ao atual; null sem nada', () => {
    expect(fronteiraDaPagina([])).toBeNull();
    expect(fronteiraDaPagina([prazo('a', '2026-12-01'), prazo('b', '2027-01-02')])).toBe('2027-01-02');
    expect(fronteiraDaPagina([prazo('a', '2026-12-01')], '2026-12-31')).toBe('2026-12-31');
  });

  it('ordena por vencimento e, no empate, por id', () => {
    const lista = [prazo('c', '2027-01-02'), prazo('b', '2026-12-01'), prazo('a', '2027-01-02')];
    expect([...lista].sort(ordemDaAgenda).map(p => p.id)).toEqual(['b', 'a', 'c']);
  });
});

describe('prazosEmBreve: card do dashboard', () => {
  const hoje = '2026-12-23';
  const lista = [
    prazo('v1', '2026-11-30'),
    prazo('v2', '2026-12-22'),
    prazo('h', '2026-12-23'),
    prazo('s1', '2026-12-24'),
    prazo('s7', '2026-12-30'),
    prazo('d', '2026-12-31'),
    prazo('feito', '2026-12-23', 'cumprido'),
  ];

  it('conta os vencidos e os de hoje até 7 dias, e lista nessa ordem, sem os de depois nem os concluídos', () => {
    const r = prazosEmBreve(lista, hoje);

    expect(r).toMatchObject({ vencidos: 2, ateSeteDias: 3, vencemHoje: 1, total: 5, completo: true });
    expect(r.itens.map(p => p.id)).toEqual(['v1', 'v2', 'h', 's1', 's7']);
  });

  it(`a lista para em ${ITENS_DO_PAINEL}, o total não`, () => {
    const muitos = Array.from({ length: 8 }, (_, i) => prazo(`v${i}`, '2026-12-01'));

    const r = prazosEmBreve(muitos, hoje);

    expect(r.itens).toHaveLength(ITENS_DO_PAINEL);
    expect(r).toMatchObject({ vencidos: 8, total: 8 });
  });

  it('nada vencendo: tudo zero e completo', () => {
    expect(prazosEmBreve([prazo('d', '2027-03-01')], hoje)).toEqual({
      vencidos: 0, ateSeteDias: 0, vencemHoje: 0, completo: true, itens: [], total: 0,
    });
  });

  it('agenda cortada dentro da semana: incompleto, as contagens são o mínimo', () => {
    const r = prazosEmBreve(lista.slice(0, 4), hoje, true, '2026-12-24');

    expect(r).toMatchObject({ completo: false, vencidos: 2, ateSeteDias: 2 });
  });

  it('agenda cortada depois da semana: completo', () => {
    expect(prazosEmBreve(lista, hoje, true, '2026-12-31').completo).toBe(true);
  });

  it('o último dia da semana entra; o dia seguinte, não', () => {
    const r = prazosEmBreve([prazo('s7', somarDias(hoje, 7)), prazo('d8', somarDias(hoje, 8))], hoje);

    expect(r.itens.map(p => p.id)).toEqual(['s7']);
  });

  describe('com o hoje de São Paulo, não o do relógio em UTC', () => {
    it.each([
      // 02h59 UTC do dia 31 ainda é 23h59 do dia 30 em São Paulo.
      { agora: '2026-12-31T02:59:59Z', hojeSp: '2026-12-30', tag: 'Vence hoje', vencidos: 0 },
      // 03h00 UTC é meia-noite em São Paulo: virou o dia, o prazo do dia 30 venceu.
      { agora: '2026-12-31T03:00:00Z', hojeSp: '2026-12-31', tag: 'Vencido', vencidos: 1 },
    ])('$agora: hoje é $hojeSp', ({ agora, hojeSp, tag, vencidos }) => {
      const hojeDoRelogio = hojeEmSaoPaulo(new Date(agora));
      expect(hojeDoRelogio).toBe(hojeSp);

      const r = prazosEmBreve([prazo('p', '2026-12-30')], hojeDoRelogio);

      expect(r.vencidos).toBe(vencidos);
      expect(r.total).toBe(1);
      expect(tagDoVencimento('2026-12-30', hojeDoRelogio).rotulo).toBe(tag);
    });

    it.each([
      // Já é 1º de janeiro em UTC, ainda 31 de dezembro em São Paulo.
      { agora: '2027-01-01T02:30:00Z', hojeSp: '2026-12-31', tag: 'Vence hoje' },
      { agora: '2027-01-01T03:00:00Z', hojeSp: '2027-01-01', tag: 'Vencido' },
    ])('virada de ano, $agora: hoje é $hojeSp', ({ agora, hojeSp, tag }) => {
      const hojeDoRelogio = hojeEmSaoPaulo(new Date(agora));
      expect(hojeDoRelogio).toBe(hojeSp);

      expect(tagDoVencimento('2026-12-31', hojeDoRelogio).rotulo).toBe(tag);
    });

    it('a semana atravessa a virada de ano no texto', () => {
      const hojeDoRelogio = hojeEmSaoPaulo(new Date('2026-12-28T15:00:00Z'));

      const r = prazosEmBreve([prazo('jan4', '2027-01-04'), prazo('jan5', '2027-01-05')], hojeDoRelogio);

      expect(r.itens.map(p => p.id)).toEqual(['jan4']);
      expect(tagDoVencimento('2027-01-04', hojeDoRelogio).rotulo).toBe('Vence em 7d');
    });
  });
});

describe('tagDoVencimento', () => {
  const hoje = '2026-12-23';

  it.each([
    { dataFim: '2025-06-30', esperado: { rotulo: 'Vencido', classe: 'tag-vencimento-vencido' }, caso: 'venceu no ano passado' },
    { dataFim: '2026-12-22', esperado: { rotulo: 'Vencido', classe: 'tag-vencimento-vencido' }, caso: 'venceu ontem' },
    { dataFim: '2026-12-23', esperado: { rotulo: 'Vence hoje', classe: 'tag-vencimento-urgente' }, caso: 'vence hoje' },
    { dataFim: '2026-12-24', esperado: { rotulo: 'Vence amanhã', classe: 'tag-vencimento-alerta' }, caso: 'vence amanhã' },
    { dataFim: '2026-12-26', esperado: { rotulo: 'Vence em 3d', classe: 'tag-vencimento-alerta' }, caso: 'vence em 3 dias' },
    { dataFim: '2026-12-30', esperado: { rotulo: 'Vence em 7d', classe: 'tag-vencimento-alerta' }, caso: 'último dia da semana' },
    { dataFim: '2026-12-31', esperado: { rotulo: 'Vence em 31/12/2026', classe: 'tag-vencimento-ok' }, caso: 'depois da semana' },
  ])('$caso', ({ dataFim, esperado }) => {
    expect(tagDoVencimento(dataFim, hoje)).toEqual(esperado);
  });

  it('virada de mês: 28/02 a 03/03 em ano não bissexto são 3 dias', () => {
    expect(tagDoVencimento('2027-03-03', '2027-02-28').rotulo).toBe('Vence em 3d');
    expect(tagDoVencimento('2028-03-03', '2028-02-28').rotulo).toBe('Vence em 4d');
  });

  it('data malformada na faixa da semana não trava: cai na etiqueta da data', () => {
    expect(tagDoVencimento('2026-12-3', hoje).classe).toBe('tag-vencimento-ok');
  });
});

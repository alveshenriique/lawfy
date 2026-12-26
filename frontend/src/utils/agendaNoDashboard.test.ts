import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Compromisso } from '../types/compromisso';
import type { PrazoDaAgenda } from '../types/intimacao';
import { agendaNoDia, casasDoMes, ITENS_DE_HOJE, itensDeHoje } from './agendaNoDashboard';
import { itensDaAgenda } from './calendario';
import { hojeEmSaoPaulo } from './formatters';

function prazo(id: string, dataFim: string, descricao: string | null = null): PrazoDaAgenda {
  return {
    id, intimacao_id: `int-${id}`, criado_em: '2026-12-01T12:00:00Z', descricao, dias: 5, tipo_contagem: 'uteis',
    data_inicio: '2026-12-01', data_fim: dataFim, status: 'aberto', responsavel: null, calendario_confirmado: false,
    intimacao: null,
  };
}

function compromisso(id: string, data: string, titulo: string, horaInicio: string | null = null): Compromisso {
  return {
    id, tipo: 'reuniao', titulo, data, horaInicio, horaFim: null, local: null, descricao: null,
    processoId: null, clienteId: null, lembreteDias: null, criadoEm: null,
  };
}

describe('casasDoMes', () => {
  const hoje = '2026-12-16';
  const itens = itensDaAgenda(
    [prazo('vencido', '2026-12-05'), prazo('futuro', '2026-12-21'), prazo('hoje', '2026-12-16'), prazo('jan', '2027-01-04')],
    [compromisso('c1', '2026-12-21', 'Reunião'), compromisso('c2', '2026-12-21', 'Outra'), compromisso('nov', '2026-11-30', 'Fora')],
    hoje,
  );
  const casas = casasDoMes('2026-12', itens, hoje, false, null);
  const casa = (dia: string) => casas.flat().find(c => c?.dia === dia)!;

  it('a grade de domingo a sábado, com as casas fora do mês vazias', () => {
    // 01/12/2026 é terça: duas casas vazias antes.
    expect(casas[0].slice(0, 3).map(c => c?.dia ?? null)).toEqual([null, null, '2026-12-01']);
    expect(casas.flat().filter(Boolean)).toHaveLength(31);
  });

  it('marca os dias com prazo ou compromisso; os de outro mês não entram', () => {
    const marcados = casas.flat().filter(c => c && c.prazos + c.compromissos > 0).map(c => c!.dia);
    expect(marcados).toEqual(['2026-12-05', '2026-12-16', '2026-12-21']);
    expect([casa('2026-12-21').prazos, casa('2026-12-21').compromissos]).toEqual([1, 2]);
  });

  it('prazo vencido ou de hoje é urgente; o futuro não', () => {
    expect(['2026-12-05', '2026-12-16', '2026-12-21'].map(d => casa(d).prazoUrgente)).toEqual([true, true, false]);
  });

  it('hoje destacado só no dia de hoje', () => {
    expect(casas.flat().filter(c => c?.hoje).map(c => c!.dia)).toEqual(['2026-12-16']);
  });

  it('feriado como atributo do dia, no rótulo do leitor, sem contar como item', () => {
    expect(casa('2026-12-25').feriados.map(f => f.nome)).toEqual(['Natal']);
    expect(casa('2026-12-25').prazos + casa('2026-12-25').compromissos).toBe(0);
    expect(casa('2026-12-25').rotulo).toBe('sexta-feira, 25 de dezembro, feriado: Natal, sem itens');
    expect(casa('2026-12-16').rotulo).toBe('quarta-feira, 16 de dezembro, hoje, 1 prazo');
    expect(casa('2026-12-21').rotulo).toBe('segunda-feira, 21 de dezembro, 1 prazo e 2 compromissos');
  });

  it('lista de prazos cortada: da fronteira em diante, o dia diz que pode haver prazos', () => {
    const cortadas = casasDoMes('2026-12', itens, hoje, true, '2026-12-21').flat();
    const rotulo = (dia: string) => cortadas.find(c => c?.dia === dia)!.rotulo;
    expect(rotulo('2026-12-20')).toBe('domingo, 20 de dezembro, sem itens');
    expect(rotulo('2026-12-21')).toBe('segunda-feira, 21 de dezembro, 1 prazo e 2 compromissos, e pode haver prazos além dos que a agenda mostra');
    expect(rotulo('2026-12-31')).toBe('quinta-feira, 31 de dezembro, nenhum compromisso, e pode haver prazos além dos que a agenda mostra');
  });

  it('virada de ano: o mês de janeiro com o hoje de dezembro', () => {
    const janeiro = casasDoMes('2027-01', itens, hoje, false, null).flat();
    expect(janeiro.filter(c => c && c.prazos > 0).map(c => c!.dia)).toEqual(['2027-01-04']);
    expect(janeiro.some(c => c?.hoje)).toBe(false);
  });
});

describe('itensDeHoje', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('virada SP/UTC: às 23h30 de 30/12 em São Paulo (já 31/12 em UTC), hoje é 30/12', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-31T02:30:00Z'));
    const hoje = hojeEmSaoPaulo();
    expect(hoje).toBe('2026-12-30');

    const itens = itensDaAgenda(
      [prazo('p30', '2026-12-30'), prazo('p31', '2026-12-31'), prazo('p29', '2026-12-29')],
      [compromisso('c30', '2026-12-30', 'Reunião', '23:00'), compromisso('c31', '2026-12-31', 'Amanhã', '00:30')],
      hoje,
    );

    expect(itensDeHoje(itens, hoje).itens.map(i => i.chave)).toEqual(['prazo:p30', 'compromisso:c30']);
  });

  it('a ordem da agenda: prazo, compromisso sem hora, depois pela hora', () => {
    const hoje = '2026-12-30';
    // Fora de ordem de propósito: a função ordena.
    const itens = [
      ...itensDaAgenda([], [compromisso('tarde', hoje, 'Tarde', '15:00'), compromisso('cedo', hoje, 'Cedo', '08:30')], hoje),
      ...itensDaAgenda([prazo('p', hoje, 'Réplica')], [compromisso('dia', hoje, 'Dia todo')], hoje),
    ].reverse();

    expect(itensDeHoje(itens, hoje).itens.map(i => i.titulo)).toEqual(['Réplica', 'Dia todo', 'Cedo', 'Tarde']);
  });

  it('ordena antes de cortar: um prazo no fim da entrada entra e empurra um compromisso para fora', async () => {
    const hoje = '2026-12-30';
    const compromissos = itensDaAgenda([], Array.from({ length: 6 }, (_, i) => compromisso(`c${i}`, hoje, `C${i}`, `1${i}:00`)), hoje);
    const entrada = [...compromissos].reverse().concat(itensDaAgenda([prazo('p', hoje, 'Réplica')], [], hoje));

    const { itens, restantes } = itensDeHoje(entrada, hoje);

    expect(itens.map(i => i.titulo)).toEqual(['Réplica', 'C0', 'C1', 'C2', 'C3', 'C4']);
    expect(restantes).toBe(1);
  });

  it(`limite de ${ITENS_DE_HOJE}, com quantos ficaram de fora`, () => {
    const hoje = '2026-12-30';
    const compromissos = Array.from({ length: 9 }, (_, i) => compromisso(`c${i}`, hoje, `C${i}`, `0${i}:00`));
    const { itens, restantes } = itensDeHoje(itensDaAgenda([], compromissos, hoje), hoje);

    expect(itens.map(i => i.titulo)).toEqual(['C0', 'C1', 'C2', 'C3', 'C4', 'C5']);
    expect(restantes).toBe(3);
  });

  it('exatamente o limite: nada de fora; nenhum de hoje: vazio', () => {
    const hoje = '2026-12-30';
    const seis = Array.from({ length: ITENS_DE_HOJE }, (_, i) => compromisso(`c${i}`, hoje, `C${i}`));
    expect(itensDeHoje(itensDaAgenda([], seis, hoje), hoje).restantes).toBe(0);
    expect(itensDeHoje(itensDaAgenda([prazo('p', '2026-12-31')], [], hoje), hoje)).toEqual({ itens: [], restantes: 0 });
  });
});

it('agendaNoDia', () => {
  expect(agendaNoDia('2026-12-30')).toBe('/agenda?dia=2026-12-30');
});

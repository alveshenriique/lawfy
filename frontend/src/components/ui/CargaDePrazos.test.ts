import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { PrazoDaAgenda } from '../../types/intimacao';
import { POR_PAGINA_ABERTOS } from '../../hooks/usePrazos';
import { cargaDePrazos, SEMANAS_DA_CARGA } from '../../utils/cargaDePrazos';
import { PainelDeCargaDePrazos } from './CargaDePrazos';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Terça, 16/03/2027: semanas de 15/03 a 19/04, com a Sexta-feira Santa (26/03)
// na segunda e Tiradentes (21/04) na sexta.
const HOJE = '2027-03-16';

function prazo(id: string, dataFim: string): PrazoDaAgenda {
  return {
    id, intimacao_id: `int-${id}`, criado_em: '2027-01-01T12:00:00Z', descricao: null, dias: 5, tipo_contagem: 'uteis',
    data_inicio: '2027-01-01', data_fim: dataFim, status: 'aberto', responsavel: null, calendario_confirmado: false, intimacao: null,
  };
}
const varios = (n: number, data: string) => Array.from({ length: n }, (_, i) => prazo(`${data}-${i}`, data));

let container: HTMLDivElement;
let root: Root | null = null;

async function montar(elemento: ReactElement) {
  container = document.createElement('div');
  document.body.append(container);
  const montado = createRoot(container);
  root = montado;
  await act(async () => montado.render(elemento));
}

afterEach(() => {
  const montado = root;
  root = null;
  if (montado) act(() => montado.unmount());
  container.remove();
});

const semanas = () => [...container.querySelectorAll('ol[aria-label="Prazos abertos por semana"] > li')];
const texto = (seletor: string, el: ParentNode = container) => el.querySelector(seletor)?.textContent ?? null;
const pronto = (prazos: PrazoDaAgenda[], truncada = false, fronteira?: string | null, hoje = HOJE) => ({
  carga: cargaDePrazos(prazos, hoje, truncada, fronteira), loading: false, error: null, onTentarDeNovo: vi.fn(),
});

describe('PainelDeCargaDePrazos', () => {
  it('título da semana de pico, subtítulo e uma barra por semana com número e data', async () => {
    await montar(createElement(PainelDeCargaDePrazos, pronto([...varios(4, '2027-03-17'), ...varios(9, '2027-04-07'), ...varios(2, '2027-04-20')])));

    expect(texto('.carga-titulo')).toBe('Semana de 5 de abril concentra 9 prazos');
    expect(texto('.carga-subtitulo')).toBe('Prazos abertos por semana de vencimento, a partir da segunda-feira');
    expect(semanas().map(li => texto('.carga-numero', li))).toEqual(['4', '0', '0', '9', '0', '2']);
    expect(semanas().map(li => texto('.carga-data', li))).toEqual(['15/03', '22/03', '29/03', '05/04', '12/04', '19/04']);
  });

  it('a de pico em destaque e com a barra cheia; as outras na proporção', async () => {
    await montar(createElement(PainelDeCargaDePrazos, pronto([...varios(2, '2027-03-17'), ...varios(4, '2027-04-07')])));

    expect(semanas().map(li => li.classList.contains('carga-semana-pico'))).toEqual([false, false, false, true, false, false]);
    const alturas = semanas().map(li => li.querySelector<HTMLElement>('.carga-barra')!.style.height);
    expect(alturas).toEqual(['42.5%', '0%', '0%', '85%', '0%', '0%']);
  });

  it('uma coluna por semana, amarrada a SEMANAS_DA_CARGA', async () => {
    await montar(createElement(PainelDeCargaDePrazos, pronto([])));

    expect(semanas()).toHaveLength(SEMANAS_DA_CARGA);
    expect(container.querySelector<HTMLElement>('.carga-grafico')!.style.gridTemplateColumns)
      .toBe(`repeat(${SEMANAS_DA_CARGA}, minmax(0, 1fr))`);
  });

  it('pico incerto (semana incompleta depois dele): sem destaque, e o leitor de tela não afirma o pico', async () => {
    await montar(createElement(PainelDeCargaDePrazos, pronto([...varios(60, '2027-03-17'), ...varios(40, '2027-03-24')], true, '2027-03-24')));

    expect(texto('.carga-titulo')).toBe('60 prazos na semana de 15 de março, a maior até onde a agenda mostra');
    expect(container.querySelector('.carga-semana-pico')).toBeNull();
    expect(texto('.sr-only', semanas()[0])).toBe('Semana de 15 de março, esta semana, 60 prazos, a maior até onde a agenda mostra');
    expect(container.textContent).not.toContain('a semana de maior carga');
  });

  it('lista cortada com pico certo (incompleto na última semana): o destaque olha a completude do pico, não a geral', async () => {
    // Fronteira na quarta da sexta semana: as cinco primeiras completas, a sexta
    // não. A carga toda está incompleta, mas nada vem depois do pico.
    await montar(createElement(PainelDeCargaDePrazos, pronto([prazo('a', '2027-03-17'), ...varios(5, '2027-04-21')], true, '2027-04-21')));

    expect(texto('.carga-titulo')).toBe('Semana de 19 de abril concentra 5+ prazos');
    expect(semanas().map(li => li.classList.contains('carga-semana-pico'))).toEqual([false, false, false, false, false, true]);
    expect(texto('.sr-only', semanas()[5])).toBe('Semana de 19 de abril, 5 prazos, pode haver mais, com Tiradentes, a semana de maior carga');
    expect(container.querySelector('.carga-nota')).not.toBeNull();
  });

  it('dois feriados na semana: um por linha, cortado na coluna, com o nome inteiro no title', async () => {
    // 15/11/2027 é segunda (República) e 20/11, sábado (Consciência Negra).
    await montar(createElement(PainelDeCargaDePrazos, pronto([], false, undefined, '2027-11-16')));

    const feriados = [...semanas()[0].querySelectorAll('.carga-anotacao-feriado')];
    expect(feriados.map(f => [f.textContent, f.getAttribute('title')])).toEqual([
      ['República', 'Proclamação da República'],
      ['Consciência Negra', 'Dia Nacional de Zumbi e da Consciência Negra'],
    ]);
  });

  it('"esta semana" sob a atual e o feriado sob a sua semana, pelo nome curto', async () => {
    await montar(createElement(PainelDeCargaDePrazos, pronto([])));

    const anotacoes = semanas().map(li => [...li.querySelectorAll('.carga-anotacao')]
      .map(a => (a.querySelector('.carga-atual-longo') ?? a).textContent));
    expect(anotacoes).toEqual([['esta semana'], ['Semana Santa'], [], [], [], ['Tiradentes']]);
    // Na coluna estreita, o CSS troca pela forma curta, sem partir "semana".
    expect(semanas()[0].querySelector('.carga-atual-curto')!.textContent).toBe('atual');
    expect(semanas()[1].querySelector('.carga-anotacao-feriado')!.getAttribute('title')).toBe('Sexta-feira Santa');
  });

  it('o leitor de tela ouve cada semana por extenso, com o feriado pelo nome inteiro e o pico', async () => {
    await montar(createElement(PainelDeCargaDePrazos, pronto(varios(3, '2027-03-26'))));

    expect(texto('.sr-only', semanas()[0])).toBe('Semana de 15 de março, esta semana, 0 prazos');
    expect(texto('.sr-only', semanas()[1])).toBe('Semana de 22 de março, 3 prazos, com Sexta-feira Santa, a semana de maior carga');
    expect(semanas()[1].querySelector('.carga-coluna')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('semana com prazo nunca some; semana vazia fica sem barra', async () => {
    await montar(createElement(PainelDeCargaDePrazos, pronto([...varios(100, '2027-03-17'), prazo('um', '2027-03-23')])));

    expect(semanas()[1].querySelector<HTMLElement>('.carga-barra')!.style.height).toBe('3%');
    expect(semanas()[2].querySelector<HTMLElement>('.carga-barra')!.style.height).toBe('0%');
  });

  it('lista cortada: "+" nas semanas incompletas e a nota do corte', async () => {
    await montar(createElement(PainelDeCargaDePrazos, pronto([...varios(50, '2027-03-17'), ...varios(50, '2027-03-24')], true, '2027-03-24')));

    expect(semanas().map(li => texto('.carga-numero', li))).toEqual(['50', '50+', '0+', '0+', '0+', '0+']);
    expect(texto('.carga-nota')).toBe(`Os números com + podem ser maiores: a agenda carrega os ${POR_PAGINA_ABERTOS} prazos que vencem primeiro.`);
  });

  it('lista completa: sem nota', async () => {
    await montar(createElement(PainelDeCargaDePrazos, pronto(varios(2, '2027-03-17'))));
    expect(container.querySelector('.carga-nota')).toBeNull();
  });

  it('sem prazo nas seis semanas: o título diz isso e nenhuma barra fica em destaque', async () => {
    await montar(createElement(PainelDeCargaDePrazos, pronto([prazo('longe', '2027-08-01')])));

    expect(texto('.carga-titulo')).toBe('Nenhum prazo aberto nas próximas 6 semanas');
    expect(container.querySelector('.carga-semana-pico')).toBeNull();
  });

  it('carregando: esqueleto e aviso para o leitor de tela', async () => {
    await montar(createElement(PainelDeCargaDePrazos, { carga: null, loading: true, error: null, onTentarDeNovo: vi.fn() }));

    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(texto('[role="status"]')).toBe('Carregando a carga de prazos');
  });

  it('erro: aviso com o tentar de novo', async () => {
    const onTentarDeNovo = vi.fn();
    await montar(createElement(PainelDeCargaDePrazos, { carga: null, loading: false, error: 'Não foi possível carregar os prazos.', onTentarDeNovo }));

    expect(texto('[role="alert"]')).toContain('Não foi possível carregar os prazos.');
    act(() => container.querySelector<HTMLButtonElement>('button.btn-repetir')!.click());
    expect(onTentarDeNovo).toHaveBeenCalledOnce();
  });
});

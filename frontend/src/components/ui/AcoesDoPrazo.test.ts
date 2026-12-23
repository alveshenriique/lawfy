import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { AxiosError, AxiosHeaders } from 'axios';
import type { PrazoDaIntimacao } from '../../types/intimacao';

const { editar, remover } = vi.hoisted(() => ({ editar: vi.fn(), remover: vi.fn() }));
vi.mock('../../services/prazos', () => ({ prazosService: { editar, remover } }));

import { AcoesDoPrazo } from './AcoesDoPrazo';

// Marca o ambiente de teste para o act do React (sem ela, o React avisa).
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const prazo: PrazoDaIntimacao = {
  id: 'p1', descricao: 'Réplica', dias: 5, tipo_contagem: 'uteis', data_inicio: '2026-06-02',
  data_fim: '2026-06-11', status: 'aberto', responsavel: null, calendario_confirmado: true,
};

let container: HTMLDivElement;
let root: Root | null = null;
let onEditado: Mock<(p: PrazoDaIntimacao) => void>;
let onRemovido: Mock<(p: PrazoDaIntimacao) => void>;

async function montar(extra: { outrasAcoes?: ReactNode; oculto?: boolean } = {}) {
  container = document.createElement('div');
  document.body.append(container);
  const montado = createRoot(container);
  root = montado;
  onEditado = vi.fn<(p: PrazoDaIntimacao) => void>();
  onRemovido = vi.fn<(p: PrazoDaIntimacao) => void>();
  await act(async () => montado.render(createElement(AcoesDoPrazo, { prazo, onEditado, onRemovido, ...extra })));
}

const botao = (nome: string | RegExp) => {
  const achado = [...container.querySelectorAll('button')].find(b => (typeof nome === 'string' ? b.textContent === nome : nome.test(b.textContent ?? '')));
  if (!achado) throw new Error(`botão ${nome} não está na tela`);
  return achado;
};
const clicar = (nome: string | RegExp) => act(async () => { botao(nome).click(); });
const campo = (rotulo: string) => {
  const label = [...container.querySelectorAll('label')].find(l => l.textContent === rotulo);
  return document.getElementById(label!.htmlFor) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
};
// Escreve no campo como a usuária: o React só vê a mudança pelo setter nativo e o evento.
async function preencher(rotulo: string, valor: string) {
  const el = campo(rotulo);
  const proto = Object.getPrototypeOf(el);
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, valor);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
  });
}
const enviar = () => act(async () => {
  container.querySelector('form')!.requestSubmit();
});

function erroHttp(status: number, data: unknown = { erro: 'detalhe interno do banco' }) {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError('falhou', 'ERR_BAD_RESPONSE', config, null, { status, statusText: '', data, headers: {}, config });
}

describe('AcoesDoPrazo', () => {
  beforeEach(() => {
    editar.mockReset();
    remover.mockReset();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    const montado = root;
    root = null;
    if (montado) act(() => montado.unmount());
    container.remove();
    vi.restoreAllMocks();
  });

  it('mostra Editar e Excluir depois das outras ações da tela; oculto, não mostra nada', async () => {
    await montar({ outrasAcoes: createElement('button', { type: 'button' }, 'Marcar cumprido') });
    expect([...container.querySelectorAll('button')].map(b => b.textContent)).toEqual(['Marcar cumprido', 'Editar', 'Excluir']);

    await act(async () => root!.render(createElement(AcoesDoPrazo, { prazo, onEditado, onRemovido, oculto: true })));
    expect(container.innerHTML).toBe('');
  });

  describe('editar', () => {
    it('abre o form com os valores do prazo', async () => {
      await montar();
      await clicar('Editar');
      expect(container.querySelector('form')?.getAttribute('aria-label')).toBe('Editar prazo');
      expect(campo('Dias do prazo').value).toBe('5');
      expect(campo('Contagem').value).toBe('uteis');
      expect(campo('Descrição (opcional)').value).toBe('Réplica');
      expect(campo('Responsável (opcional)').value).toBe('');
      expect(document.activeElement).toBe(campo('Dias do prazo'));
    });

    it('salva tudo, com texto vazio como null, e devolve o prazo recalculado pelo servidor', async () => {
      await montar();
      const recalculado = { ...prazo, dias: 15, tipo_contagem: 'corridos' as const, data_fim: '2026-06-17', descricao: null };
      editar.mockResolvedValueOnce(recalculado);
      await clicar('Editar');
      await preencher('Dias do prazo', '15');
      await preencher('Contagem', 'corridos');
      await preencher('Descrição (opcional)', '  ');
      await enviar();

      expect(editar).toHaveBeenCalledWith('p1', { dias: 15, tipoContagem: 'corridos', descricao: null, responsavel: null });
      expect(onEditado).toHaveBeenCalledWith(recalculado);
      // O form fecha e o foco volta ao Editar.
      expect(container.querySelector('form')).toBeNull();
      expect(document.activeElement?.textContent).toBe('Editar');
    });

    it('validação do form barra antes de chamar o servidor', async () => {
      await montar();
      await clicar('Editar');
      await preencher('Dias do prazo', '0');
      await enviar();
      expect(editar).not.toHaveBeenCalled();
      expect(container.textContent).toContain('O prazo deve ter pelo menos 1 dia');
    });

    it('503 do calendário: mensagem daqui, nunca o corpo cru, e o form fica para corrigir', async () => {
      await montar();
      editar.mockRejectedValueOnce(erroHttp(503, { erro: 'Calendário de 2032 não cadastrado; o prazo não foi calculado' }));
      await clicar('Editar');
      await preencher('Dias do prazo', '2000');
      await enviar();

      expect(container.querySelector('[role="alert"]')?.textContent)
        .toBe('O calendário de feriados de 2032 ainda não foi cadastrado, então o novo vencimento não pode ser calculado. O prazo não foi alterado.');
      expect(container.querySelector('form')).not.toBeNull();
      expect(onEditado).not.toHaveBeenCalled();
    });

    it('400 de campo marca o campo do form', async () => {
      await montar();
      editar.mockRejectedValueOnce(erroHttp(400, { error: 'Erro de validação', details: [{ campo: 'dias', mensagem: 'x' }] }));
      await clicar('Editar');
      await enviar();

      expect(container.querySelector('[role="alert"]')?.textContent).toBe('O prazo não foi alterado. Confira os campos destacados.');
      expect(campo('Dias do prazo').getAttribute('aria-invalid')).toBe('true');
    });

    it('Cancelar fecha sem salvar e devolve o foco ao Editar', async () => {
      await montar();
      await clicar('Editar');
      await clicar('Cancelar');
      expect(container.querySelector('form')).toBeNull();
      expect(document.activeElement?.textContent).toBe('Editar');
      expect(editar).not.toHaveBeenCalled();
    });
  });

  describe('excluir', () => {
    it('pede confirmação no lugar, com o foco no Cancelar; Esc cancela e devolve o foco', async () => {
      await montar();
      await clicar('Excluir');
      const grupo = container.querySelector('[role="group"]');
      expect(document.getElementById(grupo!.getAttribute('aria-labelledby')!)?.textContent)
        .toBe('Excluir o prazo que vence em 11/06/2026?');
      expect(document.activeElement?.textContent).toBe('Cancelar');

      await act(async () => {
        document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      });
      expect(container.querySelector('[role="group"]')).toBeNull();
      expect(document.activeElement?.textContent).toBe('Excluir');
      expect(remover).not.toHaveBeenCalled();
    });

    it('confirmado, apaga uma vez só e avisa quem lista', async () => {
      await montar();
      remover.mockResolvedValueOnce(undefined);
      await clicar('Excluir');
      const confirmar = botao('Sim, excluir');
      await act(async () => {
        confirmar.click();
        confirmar.click();
      });
      expect(remover).toHaveBeenCalledTimes(1);
      expect(remover).toHaveBeenCalledWith('p1');
      expect(onRemovido).toHaveBeenCalledWith(prazo);
    });

    it('erro aparece no próprio prazo, sem o corpo cru, e a confirmação fica', async () => {
      await montar();
      remover.mockRejectedValueOnce(erroHttp(404));
      await clicar('Excluir');
      await clicar('Sim, excluir');

      expect(container.querySelector('[role="alert"]')?.textContent)
        .toBe('Este prazo não foi encontrado. Ele pode já ter sido excluído; recarregue a página.');
      expect(container.textContent).not.toContain('detalhe interno');
      expect(container.querySelector('[role="group"]')).not.toBeNull();
      expect(onRemovido).not.toHaveBeenCalled();
    });
  });
});

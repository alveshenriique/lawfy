import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { ParcelaFormData } from '../../lib/validations/parcela';
import type { Parcela } from '../../types/financeiro';
import { ParcelaForm } from './ParcelaForm';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const MSG = 'Informe uma data válida, com o ano de 1900 a 2100';

let container: HTMLDivElement;
let root: Root | null = null;
let onSubmit: Mock<(d: ParcelaFormData) => Promise<void>>;

async function montar(parcela: Partial<Parcela>) {
  container = document.createElement('div');
  document.body.append(container);
  const montado = createRoot(container);
  root = montado;
  await act(async () => montado.render(createElement(ParcelaForm, { onSubmit, isLoading: false, defaultValues: parcela })));
}

const rotulo = (id: string) => container.querySelector(`label[for="${id}"]`)?.textContent ?? null;
// Mensagem ligada ao campo pelo aria-describedby.
const erroDo = (id: string) => {
  const idDoErro = container.querySelector(`#${id}`)!.getAttribute('aria-describedby');
  return idDoErro ? document.getElementById(idDoErro)?.textContent ?? null : null;
};
async function preencher(id: string, valor: string) {
  const el = container.querySelector<HTMLInputElement>(`#${id}`)!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, valor);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const enviar = () => act(async () => { container.querySelector('form')!.requestSubmit(); });

const aberta: Partial<Parcela> = { valor_parcela: 100, data_vencimento: '2027-01-10', data_pagamento: null, pago: false };
const paga: Partial<Parcela> = { valor_parcela: 100, data_vencimento: '2027-01-10', data_pagamento: '2026-12-20', pago: true };

describe('ParcelaForm', () => {
  beforeEach(() => {
    onSubmit = vi.fn<(d: ParcelaFormData) => Promise<void>>().mockResolvedValue(undefined);
  });
  afterEach(() => {
    const montado = root;
    root = null;
    if (montado) act(() => montado.unmount());
    container.remove();
  });

  it('parcela paga: a data de pagamento aparece sem "Opcional"', async () => {
    await montar(paga);
    expect(rotulo('data_pagamento')).toBe('Data de Pagamento');
  });

  it('parcela aberta: sem o campo de pagamento, e salva com ele vazio', async () => {
    await montar(aberta);
    expect(container.querySelector('#data_pagamento')).toBeNull();
    await enviar();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ data_vencimento: '2027-01-10', data_pagamento: '' });
  });

  it('parcela aberta com um pagamento velho gravado: o campo escondido não trava o envio', async () => {
    await montar({ ...aberta, data_pagamento: '20266-01-10' });
    await enviar();
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ data_pagamento: '' });
  });

  it('vencimento com ano 0202: não envia e diz a faixa no campo', async () => {
    await montar(aberta);
    await preencher('data_vencimento', '0202-01-10');
    await enviar();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(erroDo('data_vencimento')).toBe(MSG);
  });

  it('parcela paga com o pagamento apagado: não envia e pede a data no campo', async () => {
    await montar(paga);
    await preencher('data_pagamento', '');
    await enviar();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(erroDo('data_pagamento')).toBe('Informe a data de pagamento');
  });

  it('parcela paga com o pagamento fora da faixa: não envia e diz a faixa no campo', async () => {
    await montar(paga);
    await preencher('data_pagamento', '2101-01-01');
    await enviar();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(erroDo('data_pagamento')).toBe(MSG);
  });

  it('parcela paga válida: envia as duas datas', async () => {
    await montar(paga);
    await enviar();
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ data_vencimento: '2027-01-10', data_pagamento: '2026-12-20' });
  });
});

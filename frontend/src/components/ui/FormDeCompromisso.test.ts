import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { AxiosError, AxiosHeaders } from 'axios';
import type { CampoDoCompromisso, CompromissoFormData, CompromissoValidado } from '../../lib/validations/compromisso';
import type { Compromisso } from '../../types/compromisso';
import { COMPROMISSO_VAZIO, valoresDoCompromisso } from '../../utils/compromisso';

const { listar, criar, atualizar } = vi.hoisted(() => ({ listar: vi.fn(), criar: vi.fn(), atualizar: vi.fn() }));
vi.mock('../../services/compromissos', () => ({ compromissosService: { listar, criar, atualizar } }));

import { useCompromissos } from '../../hooks/useCompromissos';
import { FormDeCompromisso } from './FormDeCompromisso';

// Marca o ambiente de teste para o act do React (sem ela, o React avisa).
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const processos = [{ id: 7, rotulo: '5001234-56.2026.8.13.0024' }, { id: 8, rotulo: '5009999-00.2026.8.13.0024' }];
const clientes = [{ id: 3, rotulo: 'Maria Souza' }, { id: 4, rotulo: 'João Lima' }];

type Erros = Partial<Record<CampoDoCompromisso, string>>;

let container: HTMLDivElement;
let root: Root | null = null;
let onEnviar: Mock<(d: CompromissoValidado) => Promise<Erros>>;
let onFormInvalido: Mock<() => void>;
let onCancelar: Mock<() => void>;

async function montar(extra: { valoresIniciais?: CompromissoFormData; erro?: string | null; enviando?: boolean } = {}) {
  container = document.createElement('div');
  document.body.append(container);
  const montado = createRoot(container);
  root = montado;
  await act(async () => montado.render(createElement(FormDeCompromisso, {
    titulo: 'Novo Compromisso', processos, clientes, enviando: false, erro: null,
    onEnviar, onFormInvalido, onCancelar, ...extra,
  })));
}

const campo = (rotulo: string) => {
  const label = [...container.querySelectorAll('label')].find(l => l.textContent === rotulo);
  if (!label) throw new Error(`campo ${rotulo} não está na tela`);
  return document.getElementById(label.htmlFor) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
};
const temCampo = (rotulo: string) => [...container.querySelectorAll('label')].some(l => l.textContent === rotulo);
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
// Mensagem de erro ligada ao campo pelo aria-describedby.
const erroDo = (rotulo: string) => {
  const el = campo(rotulo);
  const idDoErro = el.getAttribute('aria-describedby');
  return idDoErro ? document.getElementById(idDoErro)?.textContent ?? null : null;
};

async function preencherObrigatorios() {
  await preencher('Tipo', 'audiencia');
  await preencher('Título', 'Audiência de instrução');
  await preencher('Data', '2027-01-10');
}

describe('FormDeCompromisso', () => {
  beforeEach(() => {
    onEnviar = vi.fn<(d: CompromissoValidado) => Promise<Erros>>().mockResolvedValue({});
    onFormInvalido = vi.fn<() => void>();
    onCancelar = vi.fn<() => void>();
  });
  afterEach(() => {
    const montado = root;
    root = null;
    if (montado) act(() => montado.unmount());
    container.remove();
  });

  it('envio válido completo: os dados saem convertidos, prontos para a API', async () => {
    await montar();
    await preencherObrigatorios();
    await preencher('Hora de início opcional', '14:00');
    await preencher('Hora de fim opcional', '15:30');
    await preencher('Local opcional', ' Fórum Lafayette ');
    await preencher('Descrição opcional', 'Levar testemunhas');
    await preencher('Lembrete, em dias antes opcional', '2');
    await preencher('Vínculo', 'processo');
    await preencher('Processo', '7');
    await enviar();

    expect(onEnviar).toHaveBeenCalledTimes(1);
    expect(onEnviar.mock.calls[0][0]).toEqual({
      tipo: 'audiencia', titulo: 'Audiência de instrução', data: '2027-01-10', horaInicio: '14:00', horaFim: '15:30',
      local: 'Fórum Lafayette', descricao: 'Levar testemunhas', processoId: 7, clienteId: null, lembreteDias: 2,
    });
    expect(onFormInvalido).not.toHaveBeenCalled();
  });

  it('envio válido só com os obrigatórios: os opcionais saem como null', async () => {
    await montar();
    await preencherObrigatorios();
    await enviar();
    expect(onEnviar.mock.calls[0][0]).toEqual({
      tipo: 'audiencia', titulo: 'Audiência de instrução', data: '2027-01-10', horaInicio: null, horaFim: null,
      local: null, descricao: null, processoId: null, clienteId: null, lembreteDias: null,
    });
  });

  it('obrigatórios vazios: não envia e mostra a mensagem em cada campo', async () => {
    await montar();
    await enviar();
    expect(onEnviar).not.toHaveBeenCalled();
    expect(onFormInvalido).toHaveBeenCalled();
    expect(erroDo('Tipo')).toBe('Escolha o tipo do compromisso');
    expect(erroDo('Título')).toBe('Informe o título');
    expect(erroDo('Data')).toBe('Informe a data');
    expect(campo('Título').getAttribute('aria-invalid')).toBe('true');
  });

  it.each(['0202-01-10', '1899-12-31', '2101-01-01', '20266-01-10'])(
    'data %s, fora da faixa ou do formato: não envia e diz a faixa no campo',
    async (data) => {
      await montar();
      await preencherObrigatorios();
      await preencher('Data', data);
      await enviar();
      expect(onEnviar).not.toHaveBeenCalled();
      expect(erroDo('Data')).toBe('Informe uma data válida, com o ano de 1900 a 2100');
      expect(campo('Data').getAttribute('aria-invalid')).toBe('true');
    },
  );

  it('hora final antes da inicial: não envia e marca a hora final', async () => {
    await montar();
    await preencherObrigatorios();
    await preencher('Hora de início opcional', '14:00');
    await preencher('Hora de fim opcional', '13:59');
    await enviar();
    expect(onEnviar).not.toHaveBeenCalled();
    expect(onFormInvalido).toHaveBeenCalled();
    expect(erroDo('Hora de fim opcional')).toBe('A hora final deve ser igual ou posterior à inicial');
  });

  it('hora final igual à inicial vale', async () => {
    await montar();
    await preencherObrigatorios();
    await preencher('Hora de início opcional', '14:00');
    await preencher('Hora de fim opcional', '14:00');
    await enviar();
    expect(onEnviar).toHaveBeenCalledTimes(1);
  });

  describe('vínculo', () => {
    it('começa em nenhum, sem os seletores de processo e de cliente', async () => {
      await montar();
      expect(campo('Vínculo').value).toBe('nenhum');
      expect(temCampo('Processo')).toBe(false);
      expect(temCampo('Cliente')).toBe(false);
    });

    it('só um seletor por vez: escolher cliente depois do processo troca, e só o cliente vai', async () => {
      await montar();
      await preencherObrigatorios();
      await preencher('Vínculo', 'processo');
      await preencher('Processo', '7');
      await preencher('Vínculo', 'cliente');
      expect(temCampo('Processo')).toBe(false);
      await preencher('Cliente', '3');
      await enviar();
      expect(onEnviar.mock.calls[0][0]).toMatchObject({ processoId: null, clienteId: 3 });
    });

    it('voltar para nenhum apaga o vínculo escolhido', async () => {
      await montar();
      await preencherObrigatorios();
      await preencher('Vínculo', 'cliente');
      await preencher('Cliente', '4');
      await preencher('Vínculo', 'nenhum');
      await enviar();
      expect(onEnviar.mock.calls[0][0]).toMatchObject({ processoId: null, clienteId: null });
    });

    it('escolher processo sem dizer qual: não envia como avulso e pede o processo', async () => {
      await montar();
      await preencherObrigatorios();
      await preencher('Vínculo', 'processo');
      await enviar();
      expect(onEnviar).not.toHaveBeenCalled();
      expect(onFormInvalido).toHaveBeenCalled();
      expect(erroDo('Processo')).toBe('Escolha o processo');
    });

    it('escolher cliente sem dizer qual: pede o cliente', async () => {
      await montar();
      await preencherObrigatorios();
      await preencher('Vínculo', 'cliente');
      await enviar();
      expect(onEnviar).not.toHaveBeenCalled();
      expect(erroDo('Cliente')).toBe('Escolha o cliente');
    });

    it('os dois vínculos nos valores iniciais não passam: a validação recusa antes de enviar', async () => {
      await montar({ valoresIniciais: { ...COMPROMISSO_VAZIO, tipo: 'reuniao', titulo: 'R', data: '2027-01-10', processoId: '7', clienteId: '3' } });
      await enviar();
      expect(onEnviar).not.toHaveBeenCalled();
      expect(onFormInvalido).toHaveBeenCalled();
    });
  });

  describe('editar', () => {
    const gravado: CompromissoFormData = {
      tipo: 'pericia', titulo: 'Perícia', data: '2027-03-05', horaInicio: '08:00', horaFim: '09:00', local: 'IML',
      descricao: '', processoId: '', clienteId: '4', lembreteDias: '0',
    };

    it('abre com os valores do compromisso, o vínculo inclusive, e envia sem mexer', async () => {
      await montar({ valoresIniciais: gravado });
      expect(campo('Tipo').value).toBe('pericia');
      expect(campo('Vínculo').value).toBe('cliente');
      expect(campo('Cliente').value).toBe('4');
      await enviar();
      expect(onEnviar.mock.calls[0][0]).toEqual({
        tipo: 'pericia', titulo: 'Perícia', data: '2027-03-05', horaInicio: '08:00', horaFim: '09:00', local: 'IML',
        descricao: null, processoId: null, clienteId: 4, lembreteDias: 0,
      });
    });

    it('vínculo gravado fora das opções continua escolhido, e salvar não o apaga', async () => {
      await montar({ valoresIniciais: { ...gravado, clienteId: '99' } });
      expect(campo('Cliente').value).toBe('99');
      await enviar();
      expect(onEnviar.mock.calls[0][0]).toMatchObject({ clienteId: 99 });
    });
  });

  it('erro por campo devolvido pelo envio aparece no campo', async () => {
    onEnviar.mockResolvedValueOnce({ horaFim: 'A hora final deve ser igual ou posterior à inicial' });
    await montar();
    await preencherObrigatorios();
    await enviar();
    expect(erroDo('Hora de fim opcional')).toBe('A hora final deve ser igual ou posterior à inicial');
  });

  it('o erro geral fica acima dos botões, anunciado', async () => {
    await montar({ erro: 'O compromisso não foi salvo. Tente de novo.' });
    expect(container.querySelector('[role="alert"]')?.textContent).toBe('O compromisso não foi salvo. Tente de novo.');
  });

  it('o foco abre no primeiro campo, o tipo, e as datas seguem a ordem Data, Início, Fim, Lembrete', async () => {
    await montar();
    expect(document.activeElement).toBe(campo('Tipo'));
    const rotulos = [...container.querySelectorAll('label')].map(l => l.textContent);
    const ordem = ['Data', 'Hora de início opcional', 'Hora de fim opcional', 'Lembrete, em dias antes opcional'];
    expect(ordem.map(r => rotulos.indexOf(r))).toEqual([...ordem.map(r => rotulos.indexOf(r))].sort((a, b) => a - b));
    expect(rotulos.indexOf('Data')).toBeGreaterThan(rotulos.indexOf('Título'));
  });

  it('início e fim dividem a mesma linha da grade; data e lembrete ficam sozinhos', async () => {
    await montar();
    // A linha de duas colunas é o .prazo-form-campos; fora dele, o campo ocupa a linha.
    const linhaDe = (rotulo: string) => campo(rotulo).closest('.prazo-form-campos');
    expect(linhaDe('Hora de início opcional')).not.toBeNull();
    expect(linhaDe('Hora de início opcional')).toBe(linhaDe('Hora de fim opcional'));
    expect(linhaDe('Data')).toBeNull();
    expect(linhaDe('Lembrete, em dias antes opcional')).toBeNull();
  });

  it('enviando: o botão avisa e fica aria-disabled; cancelar chama o onCancelar', async () => {
    await montar({ enviando: true });
    const botoes = [...container.querySelectorAll('button')];
    const salvar = botoes.find(b => b.type === 'submit')!;
    expect(salvar.textContent).toBe('Salvando Compromisso…');
    expect(salvar.getAttribute('aria-disabled')).toBe('true');
    await act(async () => { botoes.find(b => b.textContent === 'Cancelar')!.click(); });
    expect(onCancelar).toHaveBeenCalledTimes(1);
  });
});

// O form ligado ao useCompromissos como a página vai ligar: a trava e a
// mensagem geral moram aqui; os erros por campo voltam para o form. O service é
// o simulado; o hook, a tradução e o form são os de verdade.
function erroHttp(status: number, data: unknown) {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError('falhou', 'ERR_BAD_RESPONSE', config, null, { status, statusText: '', data, headers: {}, config });
}

function Tela({ editando }: { editando?: Compromisso }) {
  const agenda = useCompromissos('2027-01-01', '2027-01-31');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  async function salvar(dados: CompromissoValidado) {
    setEnviando(true);
    setErro(null);
    const resultado = editando ? await agenda.atualizar(editando.id, dados) : await agenda.criar(dados);
    setEnviando(false);
    if (resultado.ok) return {};
    setErro(resultado.erro.mensagem);
    return resultado.erro.campos;
  }
  return createElement(FormDeCompromisso, {
    titulo: editando ? 'Editar Compromisso' : 'Novo Compromisso',
    valoresIniciais: editando ? valoresDoCompromisso(editando) : undefined,
    processos, clientes, enviando, erro,
    onEnviar: salvar, onFormInvalido: () => setErro(null), onCancelar: () => {},
  });
}

async function montarTela(editando?: Compromisso) {
  container = document.createElement('div');
  document.body.append(container);
  const montado = createRoot(container);
  root = montado;
  await act(async () => montado.render(createElement(Tela, { editando })));
}
const alerta = () => container.querySelector('.alert-error')?.textContent ?? null;

describe('FormDeCompromisso com o useCompromissos: erros do servidor', () => {
  beforeEach(() => {
    listar.mockReset().mockResolvedValue([]);
    criar.mockReset();
    atualizar.mockReset();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    const montado = root;
    root = null;
    if (montado) act(() => montado.unmount());
    container.remove();
    vi.restoreAllMocks();
  });

  it('criar sem resposta: o aviso de que pode ter gravado, para conferir a agenda antes de repetir', async () => {
    criar.mockRejectedValueOnce(new AxiosError('Network Error', 'ERR_NETWORK', { headers: new AxiosHeaders() }));
    await montarTela();
    await preencherObrigatorios();
    await enviar();
    expect(alerta()).toBe('Sem resposta do servidor, e o compromisso pode ter sido salvo mesmo assim. Confira a agenda antes de tentar de novo, para não duplicar o compromisso.');
    expect(container.querySelector('.alert-error')?.getAttribute('role')).toBe('alert');
  });

  it('400 com o campo apontado pelo servidor: o campo fica marcado e a mensagem geral pede para conferir', async () => {
    criar.mockRejectedValueOnce(erroHttp(400, { error: 'Erro de validação', details: [{ campo: 'horaFim', mensagem: 'cru' }] }));
    await montarTela();
    await preencherObrigatorios();
    await enviar();
    expect(erroDo('Hora de fim opcional')).toBe('Hora inválida, use HH:MM');
    expect(alerta()).toBe('O compromisso não foi salvo. Confira os campos destacados.');
  });

  it('criar com o processo recusado (403): o erro fica no select do processo, e a mensagem orienta trocar', async () => {
    criar.mockRejectedValueOnce(erroHttp(403, { erro: 'Processo ou cliente não encontrado, ou sem permissão' }));
    await montarTela();
    await preencherObrigatorios();
    await preencher('Vínculo', 'processo');
    await preencher('Processo', '7');
    await enviar();
    expect(criar).toHaveBeenCalledWith(expect.objectContaining({ processoId: 7, clienteId: null }));
    expect(erroDo('Processo')).toBe('Este processo não está mais disponível para você; troque o vínculo para "Nenhum" ou escolha outro');
    expect(alerta()).toContain('Troque o vínculo para "Nenhum"');
  });

  it('erro do servidor nunca aparece cru', async () => {
    criar.mockRejectedValueOnce(erroHttp(400, { erro: 'detalhe interno do banco' }));
    await montarTela();
    await preencherObrigatorios();
    await enviar();
    expect(container.textContent).not.toContain('detalhe interno do banco');
  });

  // O roteiro do teste de compartilhamento revogado do backend
  // (backend/test/integracao/compromisso.int.test.ts): com o acesso, edita; com
  // o acesso revogado, editar só o título dá 403; limpando o vínculo, passa.
  it('vínculo revogado: editar só o título é recusado, o form orienta trocar para "Nenhum", e trocando salva', async () => {
    const gravado: Compromisso = {
      id: 'c1', tipo: 'reuniao', titulo: 'Reunião', data: '2027-01-12', horaInicio: null, horaFim: null,
      local: 'Escritório da A', descricao: null, processoId: null, clienteId: 99, lembreteDias: null, criadoEm: null,
    };
    const recusa = erroHttp(403, { erro: 'Processo ou cliente não encontrado, ou sem permissão' });
    atualizar
      .mockResolvedValueOnce({ ...gravado, titulo: 'Com acesso' })
      .mockRejectedValueOnce(recusa)
      .mockImplementationOnce(async (_id: string, corpo: { clienteId: number | null }) => {
        if (corpo.clienteId !== null) throw recusa;
        return { ...gravado, titulo: 'Título novo', clienteId: null };
      });
    await montarTela(gravado);

    // Com o acesso: salva, e o vínculo gravado (fora das opções) vai junto.
    await preencher('Título', 'Com acesso');
    await enviar();
    expect(atualizar).toHaveBeenLastCalledWith('c1', expect.objectContaining({ titulo: 'Com acesso', clienteId: 99 }));
    expect(alerta()).toBeNull();

    // Revogado: só o título muda, e o servidor recusa o vínculo gravado.
    await preencher('Título', 'Título novo');
    await enviar();
    expect(alerta()).toBe('O compromisso não foi alterado: o processo ou o cliente vinculado não está mais disponível para você. Troque o vínculo para "Nenhum" ou escolha outro, e salve de novo.');
    expect(erroDo('Cliente')).toBe('Este cliente não está mais disponível para você; troque o vínculo para "Nenhum" ou escolha outro');

    // Trocando o vínculo para "Nenhum": o PATCH limpa o vínculo e passa.
    await preencher('Vínculo', 'nenhum');
    await enviar();
    expect(atualizar).toHaveBeenLastCalledWith('c1', expect.objectContaining({ titulo: 'Título novo', clienteId: null, processoId: null }));
    expect(alerta()).toBeNull();
    expect(atualizar).toHaveBeenCalledTimes(3);
  });
});

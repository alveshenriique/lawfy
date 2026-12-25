import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { AxiosError, AxiosHeaders } from 'axios';
import type { Compromisso } from '../types/compromisso';

const { listarPrazos, listar, atualizar, remover, processosGetAll, clientesGetAll } = vi.hoisted(() => ({
  listarPrazos: vi.fn(), listar: vi.fn(), atualizar: vi.fn(), remover: vi.fn(), processosGetAll: vi.fn(), clientesGetAll: vi.fn(),
}));
vi.mock('../services/prazos', () => ({ prazosService: { listar: listarPrazos } }));
vi.mock('../services/compromissos', () => ({ compromissosService: { listar, atualizar, remover } }));
vi.mock('../services/processos', () => ({ processosService: { getAll: processosGetAll } }));
vi.mock('../services/clientes', () => ({ clientesService: { getAll: clientesGetAll } }));
// A moldura (menu, barra do topo) não entra aqui; o teste é da agenda.
vi.mock('../components/layout/Layout', () => ({ Layout: ({ children }: { children: ReactNode }) => children }));
vi.mock('../utils/formatters', async (original) => ({
  ...(await original<typeof import('../utils/formatters')>()),
  hojeEmSaoPaulo: () => '2026-12-23',
}));

import { Agenda } from './Agenda';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function compromisso(id: string, data: string, extra: Partial<Compromisso> = {}): Compromisso {
  return {
    id, tipo: 'audiencia', titulo: `Compromisso ${id}`, data, horaInicio: null, horaFim: null, local: null, descricao: null,
    processoId: null, clienteId: null, lembreteDias: null, criadoEm: '2026-12-23T13:00:00Z', ...extra,
  };
}

function adiada<T>() {
  let soltar: (v: T) => void = () => {};
  const promessa = new Promise<T>(r => { soltar = r; });
  return { promessa, soltar };
}
function erroHttp(status: number, data: unknown) {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError('erro', 'ERR_BAD_REQUEST', config, null, { status, statusText: '', headers: {}, config, data });
}
const semResposta = () => new AxiosError('Network Error', 'ERR_NETWORK', { headers: new AxiosHeaders() });

const processoDaApi = (id: number, extra: Record<string, unknown>) => ({
  id, numero_processo: null, nome_partes: null, tipo: 'judicial', status: 'ativo', cliente_id: 1,
  criado_em: '2026-11-10T15:00:00Z', user_id: 'u', devedores: [], ...extra,
});
const PROCESSOS = [
  processoDaApi(4, { numero_processo: '0001-00.2026.8.13.0024', status: 'encerrado', clientes: { nome: 'Álvaro Reis' } }),
];
const CLIENTES = [{ id: 3, nome: 'Maria Souza', cpf_cnpj: '52998224725', criado_em: '2026-11-10T15:00:00Z' }];

const AUDIENCIA = compromisso('a', '2026-12-23', {
  titulo: 'Audiência de conciliação', horaInicio: '09:30', horaFim: '10:30', local: 'Fórum Lafayette',
  descricao: 'Levar documentos', lembreteDias: 2, processoId: 4,
});

let container: HTMLDivElement;
let root: Root | null = null;

async function montar(lista: Compromisso[] = [AUDIENCIA]) {
  listar.mockResolvedValue(lista);
  container = document.createElement('div');
  document.body.append(container);
  const montado = createRoot(container);
  root = montado;
  await act(async () => montado.render(createElement(MemoryRouter, null, createElement(Agenda))));
  // O peek do dia começa fechado: abre o de hoje, onde estão os itens dos testes.
  const casaDeHoje = container.querySelector<HTMLButtonElement>('button.agenda-dia[aria-current="date"]');
  if (casaDeHoje) await act(async () => { casaDeHoje.click(); });
}

// O modal e a confirmação vão para o body, fora do container: os helpers olham a página toda.
const botao = (nome: string) => {
  const b = [...document.body.querySelectorAll('button')].find(x => x.textContent?.trim() === nome);
  if (!b) throw new Error(`botão ${nome} não está na tela`);
  return b;
};
const clicar = (alvo: HTMLElement) => act(async () => { alvo.click(); });
// Clique de verdade: o botão recebe o foco antes do clique.
const clicarComFoco = (alvo: HTMLElement) => act(async () => { alvo.focus(); alvo.click(); });
const modal = () => document.querySelector('.modal-container');
const tituloDoModal = () => modal()?.querySelector('.modal-title')?.textContent ?? null;
const form = () => document.querySelector<HTMLFormElement>('form[aria-label="Editar Compromisso"]');
const campo = (rotulo: string) => {
  const label = [...document.body.querySelectorAll('label')].find(l => l.textContent === rotulo);
  if (!label) throw new Error(`campo ${rotulo} não está na tela`);
  return document.getElementById(label.htmlFor) as HTMLInputElement | HTMLSelectElement;
};
async function preencher(rotulo: string, valor: string) {
  const el = campo(rotulo);
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!.set!.call(el, valor);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
  });
}
const enviar = () => act(async () => { form()!.requestSubmit(); });
const erroDo = (rotulo: string) => {
  const id = campo(rotulo).getAttribute('aria-describedby');
  return id ? document.getElementById(id)?.textContent ?? null : null;
};
const alertaDoForm = () => form()?.querySelector('[role="alert"]')?.textContent ?? null;
const opcoes = (rotulo: string) => [...(campo(rotulo) as HTMLSelectElement).options].map(o => o.textContent);
const dados = () => [...container.querySelectorAll('.agenda-item-dados > div')].map(d => d.textContent);
const vinculo = () => dados().find(d => d?.startsWith('Vínculo'))?.slice('Vínculo'.length) ?? null;
const confirmacao = () => document.querySelector('.agenda-confirmacao');
// O aviso visível da página: criado, alterado, excluído, ou o erro da exclusão.
const avisoEl = () => container.querySelector(':scope > p[role="status"]:not(.sr-only)');
const aviso = () => avisoEl()?.textContent ?? null;
// O status da recarga que falhou, da 2b-i.
const anuncioDaRecarga = () => container.querySelector(':scope > p.sr-only[role="status"]')?.textContent ?? null;
const titulosDoDia = () => [...container.querySelectorAll('section[id] .agenda-item-titulo')].map(t => t.textContent);
const tituloDoDia = () => container.querySelector('h3.agenda-dia-titulo');

// O Chrome tira o foco de um nó que o React move (insertBefore ou appendChild
// de um nó já na página); o jsdom não. Emulado aqui para o teste da hora.
function tirarFocoAoMover() {
  for (const metodo of ['insertBefore', 'appendChild'] as const) {
    const original = Node.prototype[metodo] as (this: Node, ...args: Node[]) => Node;
    vi.spyOn(Node.prototype, metodo).mockImplementation(function (this: Node, ...args: Node[]) {
      const no = args[0];
      const ativo = document.activeElement;
      if (no.isConnected && ativo instanceof HTMLElement && no.contains(ativo)) ativo.blur();
      return original.apply(this, args);
    } as never);
  }
}

async function abrirPeekDeHoje() {
  await clicar(container.querySelector<HTMLButtonElement>('button.agenda-dia[aria-current="date"]')!);
}
async function abrirDetalhe(titulo = AUDIENCIA.titulo) {
  await clicarComFoco(botao(`Ver dados: ${titulo}`));
}
async function abrirEdicao(titulo = AUDIENCIA.titulo) {
  await abrirDetalhe(titulo);
  await clicarComFoco(botao(`Editar: ${titulo}`));
}
async function abrirExclusao(titulo = AUDIENCIA.titulo) {
  await abrirDetalhe(titulo);
  await clicarComFoco(botao(`Excluir: ${titulo}`));
}

describe('Agenda: detalhe, editar e excluir compromisso', () => {
  beforeEach(() => {
    listarPrazos.mockReset().mockResolvedValue({ dados: [], pagina: 1, porPagina: 100, temMais: false });
    listar.mockReset();
    atualizar.mockReset();
    remover.mockReset();
    processosGetAll.mockReset().mockResolvedValue(PROCESSOS);
    clientesGetAll.mockReset().mockResolvedValue(CLIENTES);
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    container.remove();
    vi.restoreAllMocks();
  });

  describe('detalhe', () => {
    it('mostra os dados e o processo vinculado pelo nome, com o rótulo do form; só pede a lista ao abrir', async () => {
      await montar();
      expect(processosGetAll).not.toHaveBeenCalled();
      await abrirDetalhe();
      expect(dados()).toEqual([
        'Data23/12/2026', 'LocalFórum Lafayette', 'Lembrete2 dias antes',
        'VínculoProcesso: Álvaro Reis · 0001-00.2026.8.13.0024 · Encerrado', 'DescriçãoLevar documentos',
      ]);
      // Tipo, horário e título seguem no cabeçalho do item.
      expect(container.querySelector('.agenda-item-tipo')?.textContent).toBe('Audiência');
      expect(container.querySelector('.agenda-item-hora')?.textContent).toBe('09:30 às 10:30');
      expect(clientesGetAll).not.toHaveBeenCalled();
    });

    it('o cliente vinculado aparece pelo nome', async () => {
      await montar([compromisso('c', '2026-12-23', { titulo: 'Reunião', clienteId: 3 })]);
      await abrirDetalhe('Reunião');
      expect(vinculo()).toBe('Cliente: Maria Souza');
      expect(processosGetAll).not.toHaveBeenCalled();
    });

    it('enquanto a lista carrega, "Carregando", e não um "não disponível" falso', async () => {
      const lista = adiada<unknown[]>();
      processosGetAll.mockReturnValueOnce(lista.promessa);
      await montar();
      await abrirDetalhe();
      expect(vinculo()).toBe('Carregando o processo…');
      await act(async () => { lista.soltar(PROCESSOS); });
      expect(vinculo()).toBe('Processo: Álvaro Reis · 0001-00.2026.8.13.0024 · Encerrado');
    });

    it('vínculo que o RLS não mostra mais vira "não disponível", sem mostrar o id gravado', async () => {
      await montar([
        compromisso('p', '2026-12-23', { titulo: 'Com processo', processoId: 77 }),
        compromisso('c', '2026-12-23', { titulo: 'Com cliente', clienteId: 88 }),
      ]);
      await abrirDetalhe('Com processo');
      expect(vinculo()).toBe('Processo não disponível');
      expect(container.textContent).not.toMatch(/77/);
      await abrirDetalhe('Com cliente');
      expect(vinculo()).toBe('Cliente não disponível');
      expect(container.textContent).not.toMatch(/88/);
    });

    it('a lista que não carrega não vira "não disponível"; sem vínculo, "Sem vínculo"', async () => {
      processosGetAll.mockRejectedValueOnce(new Error('rede'));
      await montar([AUDIENCIA, compromisso('s', '2026-12-23', { titulo: 'Sem nada' })]);
      await abrirDetalhe();
      expect(vinculo()).toBe('Processo vinculado (não foi possível carregar o nome)');
      await abrirDetalhe('Sem nada');
      expect(vinculo()).toBe('Sem vínculo');
    });

    it('um detalhe aberto por vez: abrir outro fecha o primeiro', async () => {
      await montar([AUDIENCIA, compromisso('s', '2026-12-23', { titulo: 'Sem nada' })]);
      await abrirDetalhe();
      await abrirDetalhe('Sem nada');
      expect(botao(`Ver dados: ${AUDIENCIA.titulo}`).getAttribute('aria-expanded')).toBe('false');
      expect(botao('Ocultar dados: Sem nada').getAttribute('aria-expanded')).toBe('true');
      expect(container.querySelectorAll('.agenda-item-dados')).toHaveLength(1);
      // O segundo clique no mesmo fecha.
      await clicar(botao('Ocultar dados: Sem nada'));
      expect(container.querySelector('.agenda-item-dados')).toBeNull();
    });

    it('trocar de mês ou de visão fecha o detalhe: voltar não o traz aberto', async () => {
      await montar();
      await abrirDetalhe();
      await clicar(container.querySelector<HTMLButtonElement>('[aria-label="Próximo mês"]')!);
      await clicar(container.querySelector<HTMLButtonElement>('[aria-label="Mês anterior"]')!);
      // A troca de mês fecha o peek, e o detalhe com ele.
      expect(container.querySelector('section[id]')).toBeNull();
      await abrirPeekDeHoje();
      expect(container.querySelector('.agenda-item-dados')).toBeNull();

      await abrirDetalhe();
      await clicar(botao('Próximos 30 dias'));
      expect(container.querySelector('.agenda-item-dados')).toBeNull();
      await clicar(botao('Mês'));
      expect(container.querySelector('section[id]')).toBeNull();
      await abrirPeekDeHoje();
      expect(container.querySelector('.agenda-item-dados')).toBeNull();
    });
  });

  describe('editar', () => {
    it('abre o form preenchido, num modal no body, fora da agenda, com o foco dentro dele', async () => {
      await montar();
      await abrirEdicao();
      expect(tituloDoModal()).toBe('Editar Compromisso');
      // Fora da agenda: o fixed do modal vale pela tela, e não pela caixa animada da agenda.
      expect(container.contains(modal())).toBe(false);
      expect(modal()?.contains(document.activeElement)).toBe(true);
      expect(campo('Tipo').value).toBe('audiencia');
      expect(campo('Título').value).toBe(AUDIENCIA.titulo);
      expect(campo('Data').value).toBe('2026-12-23');
      expect(campo('Hora de início opcional').value).toBe('09:30');
      expect(campo('Hora de fim opcional').value).toBe('10:30');
      expect(campo('Lembrete, em dias antes opcional').value).toBe('2');
      expect(campo('Local opcional').value).toBe('Fórum Lafayette');
      expect(campo('Descrição opcional').value).toBe('Levar documentos');
      expect(campo('Vínculo').value).toBe('processo');
      expect(campo('Processo').value).toBe('4');
    });

    it('remarcar: salva pelo atualizar com o corpo inteiro, fecha o form e o detalhe, avisa, e o foco vai para o título do dia', async () => {
      await montar();
      await abrirEdicao();
      const alterado = { ...AUDIENCIA, titulo: 'Audiência remarcada', data: '2026-12-29' };
      atualizar.mockResolvedValueOnce(alterado);
      listar.mockResolvedValue([alterado]);
      await preencher('Título', 'Audiência remarcada');
      await preencher('Data', '2026-12-29');
      await enviar();

      expect(atualizar).toHaveBeenCalledWith('a', {
        tipo: 'audiencia', titulo: 'Audiência remarcada', data: '2026-12-29', horaInicio: '09:30', horaFim: '10:30',
        local: 'Fórum Lafayette', descricao: 'Levar documentos', processoId: 4, clienteId: null, lembreteDias: 2,
      });
      expect(modal()).toBeNull();
      expect(aviso()).toBe('Compromisso "Audiência remarcada" alterado. Ele está em 29/12/2026.');
      // A agenda recarregou sozinha: o compromisso saiu do dia 23, e o "Ver dados" dele com ele.
      expect(listar).toHaveBeenCalledTimes(2);
      expect(titulosDoDia()).toEqual([]);
      expect(document.activeElement).toBe(tituloDoDia());
    });

    it('remarcar com a recarga no ar: o foco vai para o título do dia, não para o item que vai sair', async () => {
      await montar();
      await abrirEdicao();
      const alterado = { ...AUDIENCIA, data: '2026-12-29' };
      atualizar.mockResolvedValueOnce(alterado);
      const recarga = adiada<Compromisso[]>();
      listar.mockReturnValueOnce(recarga.promessa);
      await preencher('Data', '2026-12-29');
      await enviar();
      expect(titulosDoDia()).toEqual([AUDIENCIA.titulo]);
      expect(document.activeElement).toBe(tituloDoDia());
      await act(async () => { recarga.soltar([alterado]); });
      expect(document.activeElement).toBe(tituloDoDia());
    });

    it('na mesma data, o detalhe fecha e o foco volta ao "Ver dados" do item', async () => {
      await montar();
      await abrirEdicao();
      const alterado = { ...AUDIENCIA, titulo: 'Audiência de instrução' };
      atualizar.mockResolvedValueOnce(alterado);
      listar.mockResolvedValue([alterado]);
      await preencher('Título', 'Audiência de instrução');
      await enviar();
      expect(container.querySelector('.agenda-item-dados')).toBeNull();
      expect(document.activeElement).toBe(botao('Ver dados: Audiência de instrução'));
    });

    it('só a hora muda e o item troca de lugar no dia, com a recarga adiada: o foco não cai no corpo, fica no "Ver dados"', async () => {
      tirarFocoAoMover();
      const outro = compromisso('o', '2026-12-23', { titulo: 'Outro', horaInicio: '11:00' });
      await montar([AUDIENCIA, outro]);
      expect(titulosDoDia()).toEqual([AUDIENCIA.titulo, 'Outro']);
      await abrirEdicao();
      const alterado = { ...AUDIENCIA, horaInicio: '15:00', horaFim: null };
      atualizar.mockResolvedValueOnce(alterado);
      const recarga = adiada<Compromisso[]>();
      listar.mockReturnValueOnce(recarga.promessa);
      await preencher('Hora de início opcional', '15:00');
      await preencher('Hora de fim opcional', '');
      await enviar();
      // Na mesma data, o foco volta ao "Ver dados" do item.
      expect(document.activeElement).toBe(botao(`Ver dados: ${AUDIENCIA.titulo}`));

      // A recarga move o item para depois do outro, e o navegador tira o foco
      // dele; o React devolve o foco ao elemento que o tinha, ainda na página.
      await act(async () => { recarga.soltar([outro, alterado]); });
      expect(titulosDoDia()).toEqual(['Outro', AUDIENCIA.titulo]);
      expect(document.activeElement).toBe(botao(`Ver dados: ${AUDIENCIA.titulo}`));
    });

    it('só a hora muda, sem trocar de lugar: o foco fica no "Ver dados" depois da recarga', async () => {
      tirarFocoAoMover();
      await montar();
      await abrirEdicao();
      const alterado = { ...AUDIENCIA, horaInicio: '10:00', horaFim: null };
      atualizar.mockResolvedValueOnce(alterado);
      const recarga = adiada<Compromisso[]>();
      listar.mockReturnValueOnce(recarga.promessa);
      await preencher('Hora de início opcional', '10:00');
      await preencher('Hora de fim opcional', '');
      await enviar();
      await act(async () => { recarga.soltar([alterado]); });
      expect(document.activeElement).toBe(botao(`Ver dados: ${AUDIENCIA.titulo}`));
    });

    it('editar de novo com o mesmo resultado: o aviso some durante o envio, para o mesmo texto ser lido outra vez', async () => {
      await montar();
      atualizar.mockResolvedValue(AUDIENCIA);
      await abrirEdicao();
      await enviar();
      const texto = `Compromisso "${AUDIENCIA.titulo}" alterado. Ele está em 23/12/2026.`;
      expect(aviso()).toBe(texto);

      await abrirEdicao();
      const pedido = adiada<Compromisso>();
      atualizar.mockReturnValueOnce(pedido.promessa);
      await enviar();
      expect(aviso()).toBe('');
      await act(async () => { pedido.soltar(AUDIENCIA); });
      expect(aviso()).toBe(texto);
    });

    it('cancelar fecha o modal sem gravar, e o foco volta ao Editar', async () => {
      await montar();
      await abrirEdicao();
      await clicar(botao('Cancelar'));
      expect(modal()).toBeNull();
      expect(atualizar).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(botao(`Editar: ${AUDIENCIA.titulo}`));
      expect(container.querySelector('.agenda-item-dados')).not.toBeNull();
    });

    it('vínculo revogado (403): o erro aparece no campo do processo, orientando trocar para "Nenhum", e o modal fica', async () => {
      await montar();
      await abrirEdicao();
      atualizar.mockRejectedValueOnce(erroHttp(403, { erro: 'new row violates row-level security policy' }));
      await enviar();

      expect(modal()).not.toBeNull();
      expect(erroDo('Processo')).toBe('Este processo não está mais disponível para você; troque o vínculo para "Nenhum" ou escolha outro');
      expect(alertaDoForm()).toBe('O compromisso não foi alterado: o processo ou o cliente vinculado não está mais disponível para você. Troque o vínculo para "Nenhum" ou escolha outro, e salve de novo.');
      expect(document.body.textContent).not.toMatch(/row-level/);

      // Trocado para "Nenhum", salva sem o vínculo.
      atualizar.mockResolvedValueOnce({ ...AUDIENCIA, processoId: null });
      await preencher('Vínculo', 'nenhum');
      await enviar();
      expect(atualizar).toHaveBeenLastCalledWith('a', expect.objectContaining({ processoId: null, clienteId: null }));
      expect(modal()).toBeNull();
    });

    it('o vínculo gravado fora da lista nunca mostra o id: "vinculado" enquanto carrega, "não disponível" depois, com o valor mantido', async () => {
      const lista = adiada<unknown[]>();
      processosGetAll.mockReturnValue(lista.promessa);
      const revogado = { ...AUDIENCIA, processoId: 77 };
      await montar([revogado]);
      await abrirEdicao();
      expect(opcoes('Processo')).toEqual(['Escolha o processo', 'Processo vinculado']);
      expect(campo('Processo').value).toBe('77');

      await act(async () => { lista.soltar(PROCESSOS); });
      expect(opcoes('Processo')).toEqual([
        'Escolha o processo', 'Álvaro Reis · 0001-00.2026.8.13.0024 · Encerrado', 'Processo não disponível',
      ]);
      expect(campo('Processo').value).toBe('77');
      expect(document.body.textContent).not.toMatch(/77/);

      // Salvar sem mexer ainda manda o vínculo gravado.
      atualizar.mockResolvedValueOnce(revogado);
      await enviar();
      expect(atualizar).toHaveBeenCalledWith('a', expect.objectContaining({ processoId: 77 }));
    });

    it('o vínculo visível, enquanto a lista do modal carrega, aparece como "vinculado" e depois pelo nome', async () => {
      const lista = adiada<unknown[]>();
      processosGetAll.mockReturnValue(lista.promessa);
      await montar();
      await abrirEdicao();
      expect(opcoes('Processo')).toEqual(['Escolha o processo', 'Processo vinculado']);
      await act(async () => { lista.soltar(PROCESSOS); });
      expect(opcoes('Processo')).toEqual(['Escolha o processo', 'Álvaro Reis · 0001-00.2026.8.13.0024 · Encerrado']);
      expect(campo('Processo').value).toBe('4');
    });

    it('a lista do modal falhou: o vínculo gravado fica "vinculado", sem afirmar que não está disponível', async () => {
      processosGetAll.mockRejectedValue(new Error('rede'));
      await montar([{ ...AUDIENCIA, processoId: 77 }]);
      await abrirEdicao();
      expect(opcoes('Processo')).toEqual(['Escolha o processo', 'Processo vinculado']);
    });

    it('editar dá 404 e a usuária cancela antes da recarga: quando ela tira o item, o foco vai para o título do dia', async () => {
      await montar();
      await abrirEdicao();
      atualizar.mockRejectedValueOnce(erroHttp(404, { erro: 'Compromisso não encontrado' }));
      const recarga = adiada<Compromisso[]>();
      listar.mockReturnValueOnce(recarga.promessa);
      await enviar();
      await clicar(botao('Cancelar'));
      // O item ainda está na agenda: o foco volta ao Editar.
      expect(document.activeElement).toBe(botao(`Editar: ${AUDIENCIA.titulo}`));

      await act(async () => { recarga.soltar([]); });
      expect(titulosDoDia()).toEqual([]);
      expect(document.activeElement).toBe(tituloDoDia());
    });

    it('editar sem resposta: a mensagem do form, e o modal fica para tentar de novo', async () => {
      await montar();
      await abrirEdicao();
      atualizar.mockRejectedValueOnce(semResposta());
      await enviar();
      expect(alertaDoForm()).toBe('Não foi possível confirmar a edição agora. Tente de novo.');
      expect(modal()).not.toBeNull();
      expect(aviso()).toBe('');
    });

    it('404 com a recarga real (o compromisso já não existe e sai da agenda): o modal fica com a mensagem, e cancelar leva o foco ao dia', async () => {
      await montar();
      await abrirEdicao();
      atualizar.mockRejectedValueOnce(erroHttp(404, { erro: 'Compromisso não encontrado' }));
      listar.mockResolvedValue([]);
      await enviar();

      expect(titulosDoDia()).toEqual([]);
      expect(modal()).not.toBeNull();
      expect(alertaDoForm()).toBe('Este compromisso não foi encontrado. Ele pode ter sido excluído; recarregue a agenda.');
      await clicar(botao('Cancelar'));
      expect(modal()).toBeNull();
      expect(document.activeElement).toBe(tituloDoDia());
    });
  });

  describe('excluir', () => {
    it('pede confirmação num modal, nomeando o compromisso; cancelar não exclui e devolve o foco ao Excluir', async () => {
      await montar();
      await abrirExclusao();
      expect(remover).not.toHaveBeenCalled();
      expect(tituloDoModal()).toBe('Excluir Compromisso');
      expect(container.contains(confirmacao())).toBe(false);
      expect(confirmacao()?.textContent).toContain(`Excluir o compromisso "${AUDIENCIA.titulo}"?`);
      expect(confirmacao()?.textContent).toContain('Não dá para desfazer.');
      expect(document.activeElement).toBe(botao('Cancelar'));

      await clicar(botao('Cancelar'));
      expect(confirmacao()).toBeNull();
      expect(remover).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(botao(`Excluir: ${AUDIENCIA.titulo}`));
    });

    it('só exclui depois de confirmar; o detalhe fecha, avisa, e o foco vai para o título do dia', async () => {
      await montar();
      await abrirExclusao();
      remover.mockResolvedValueOnce(undefined);
      listar.mockResolvedValue([]);
      await clicarComFoco(botao('Sim, excluir'));

      expect(remover).toHaveBeenCalledWith('a');
      expect(confirmacao()).toBeNull();
      expect(aviso()).toBe(`Compromisso "${AUDIENCIA.titulo}" excluído.`);
      expect(avisoEl()?.className).toBe('agenda-aviso-marcado');
      expect(titulosDoDia()).toEqual([]);
      expect(document.activeElement).toBe(tituloDoDia());
    });

    it('com a recarga ainda no ar, o item segue na tela por um instante, e o foco vai para o título do dia, não para ele', async () => {
      await montar();
      await abrirExclusao();
      remover.mockResolvedValueOnce(undefined);
      const recarga = adiada<Compromisso[]>();
      listar.mockReturnValueOnce(recarga.promessa);
      await clicarComFoco(botao('Sim, excluir'));

      expect(titulosDoDia()).toEqual([AUDIENCIA.titulo]);
      expect(container.querySelector('.agenda-item-dados')).toBeNull();
      expect(document.activeElement).toBe(tituloDoDia());
      await act(async () => { recarga.soltar([]); });
      expect(titulosDoDia()).toEqual([]);
      expect(document.activeElement).toBe(tituloDoDia());
    });

    it('trava contra o segundo clique enquanto exclui, e não fecha no meio', async () => {
      await montar();
      await abrirExclusao();
      const pedido = adiada<undefined>();
      remover.mockReturnValueOnce(pedido.promessa);
      await clicar(botao('Sim, excluir'));
      await clicar(botao('Excluindo…'));
      await clicar(botao('Cancelar'));
      expect(remover).toHaveBeenCalledTimes(1);
      expect(confirmacao()).not.toBeNull();
      listar.mockResolvedValue([]);
      await act(async () => { pedido.soltar(undefined); });
      expect(aviso()).toBe(`Compromisso "${AUDIENCIA.titulo}" excluído.`);
    });

    it.each([
      ['404', () => erroHttp(404, { erro: 'Compromisso não encontrado' }), [], 'Este compromisso já não existe. Recarregue a agenda.'],
      ['403', () => erroHttp(403, { erro: 'permission denied for table compromisso' }), [AUDIENCIA], 'Você não tem permissão para excluir este compromisso.'],
      ['sem resposta, e excluiu', semResposta, [], 'Sem resposta do servidor, e o compromisso pode não ter sido excluído. Confira a agenda antes de tentar de novo.'],
      ['500, e não excluiu', () => erroHttp(500, { erro: 'connection reset' }), [AUDIENCIA], 'O servidor não confirmou a exclusão, e o compromisso pode não ter sido excluído. Confira a agenda antes de tentar de novo.'],
      ['geral', () => erroHttp(400, { erro: 'invalid input syntax for type uuid' }), [AUDIENCIA], 'Não foi possível excluir o compromisso. Tente de novo.'],
    ])('erro %s: a mensagem traduzida fica no aviso da página, que sobrevive à recarga', async (_caso, erro, recarga, mensagem) => {
      await montar();
      await abrirExclusao();
      remover.mockRejectedValueOnce(erro());
      listar.mockResolvedValue(recarga);
      await clicar(botao('Sim, excluir'));

      expect(aviso()).toBe(mensagem);
      expect(avisoEl()?.className).toBe('alert-error');
      expect(confirmacao()).toBeNull();
      expect(document.body.textContent).not.toMatch(/permission denied|connection reset|invalid input/);
      expect(container.querySelector('.agenda-mes')).not.toBeNull();
      // A agenda recarregou para conferir: o que sumiu, sumiu; o que ficou, segue.
      expect(listar).toHaveBeenCalledTimes(2);
      expect(titulosDoDia()).toEqual(recarga.map(c => c.titulo));
    });

    it('erro com o item ainda na agenda: o foco volta ao Excluir, para tentar de novo', async () => {
      await montar();
      await abrirExclusao();
      remover.mockRejectedValueOnce(erroHttp(403, null));
      await clicar(botao('Sim, excluir'));
      expect(document.activeElement).toBe(botao(`Excluir: ${AUDIENCIA.titulo}`));
    });

    it.each([
      ['404', () => erroHttp(404, null)],
      ['sem resposta, e excluiu', semResposta],
      ['500, e excluiu', () => erroHttp(500, null)],
    ])('erro %s com a recarga ADIADA: o item sai depois do erro, e o foco vai para o título do dia, não para o corpo', async (_caso, erro) => {
      await montar();
      await abrirExclusao();
      remover.mockRejectedValueOnce(erro());
      const recarga = adiada<Compromisso[]>();
      listar.mockReturnValueOnce(recarga.promessa);
      await clicar(botao('Sim, excluir'));
      // O erro chega com o item ainda na agenda: o foco volta ao Excluir.
      expect(document.activeElement).toBe(botao(`Excluir: ${AUDIENCIA.titulo}`));

      await act(async () => { recarga.soltar([]); });
      expect(titulosDoDia()).toEqual([]);
      expect(document.activeElement).toBe(tituloDoDia());
    });

    it.each([
      ['403, o item fica', 403, [AUDIENCIA], 'Novo Compromisso'],
      ['404, o item sai', 404, [], 'Novo Compromisso'],
      ['404, o item sai, e ela abre o Editar dele', 404, [], `Editar: ${AUDIENCIA.titulo}`],
    ])('erro %s, com a recarga no ar; a usuária abre um modal e solta o foco nele: a recarga não põe o foco atrás dele', async (_caso, status, recargaDe, abre) => {
      await montar();
      await abrirExclusao();
      remover.mockRejectedValueOnce(erroHttp(status, null));
      const recarga = adiada<Compromisso[]>();
      listar.mockReturnValueOnce(recarga.promessa);
      await clicar(botao('Sim, excluir'));
      expect(document.activeElement).toBe(botao(`Excluir: ${AUDIENCIA.titulo}`));

      await clicarComFoco(botao(abre as string));
      // O clique no título do modal, que não recebe foco, solta o foco no corpo.
      (document.activeElement as HTMLElement).blur();
      expect(document.activeElement).toBe(document.body);

      await act(async () => { recarga.soltar(recargaDe as Compromisso[]); });
      expect(modal()).not.toBeNull();
      expect(document.activeElement).toBe(document.body);
    });

    it('erro 404 com a recarga no ar, e a usuária vai para outro dia: quando a recarga tira o item, não arranca o foco do dia', async () => {
      await montar();
      await abrirExclusao();
      remover.mockRejectedValueOnce(erroHttp(404, null));
      const recarga = adiada<Compromisso[]>();
      listar.mockReturnValueOnce(recarga.promessa);
      await clicar(botao('Sim, excluir'));

      const dia22 = [...container.querySelectorAll<HTMLButtonElement>('.agenda-dia')]
        .find(b => b.querySelector('.agenda-dia-numero')?.textContent === '22')!;
      // Abrir o dia leva o foco ao título do peek dele.
      await clicarComFoco(dia22);
      const tituloDo22 = tituloDoDia();
      expect(tituloDo22?.textContent).toMatch(/22 de dezembro/);
      expect(document.activeElement).toBe(tituloDo22);

      await act(async () => { recarga.soltar([]); });
      expect(document.activeElement).toBe(tituloDo22);
    });

    it('erro com o item que fica, e a usuária solta o foco antes da recarga: a guarda não o puxa, o botão segue na página', async () => {
      await montar();
      await abrirExclusao();
      remover.mockRejectedValueOnce(erroHttp(403, null));
      const recarga = adiada<Compromisso[]>();
      listar.mockReturnValueOnce(recarga.promessa);
      await clicar(botao('Sim, excluir'));
      (document.activeElement as HTMLElement).blur();
      await act(async () => { recarga.soltar([AUDIENCIA]); });
      expect(document.activeElement).toBe(document.body);
    });

    it('erro com o item que fica depois da recarga adiada: o foco segue no Excluir', async () => {
      await montar();
      await abrirExclusao();
      remover.mockRejectedValueOnce(erroHttp(403, null));
      const recarga = adiada<Compromisso[]>();
      listar.mockReturnValueOnce(recarga.promessa);
      await clicar(botao('Sim, excluir'));
      await act(async () => { recarga.soltar([AUDIENCIA]); });
      expect(document.activeElement).toBe(botao(`Excluir: ${AUDIENCIA.titulo}`));
    });

    it('tentar de novo depois de um erro: o erro antigo sai durante o novo envio', async () => {
      await montar();
      await abrirExclusao();
      remover.mockRejectedValueOnce(erroHttp(403, null));
      await clicar(botao('Sim, excluir'));
      expect(aviso()).toBe('Você não tem permissão para excluir este compromisso.');

      const pedido = adiada<undefined>();
      remover.mockReturnValueOnce(pedido.promessa);
      await clicarComFoco(botao(`Excluir: ${AUDIENCIA.titulo}`));
      await clicar(botao('Sim, excluir'));
      expect(aviso()).toBe('');
      listar.mockResolvedValue([]);
      await act(async () => { pedido.soltar(undefined); });
      expect(aviso()).toBe(`Compromisso "${AUDIENCIA.titulo}" excluído.`);
    });

    it('um retry que dá certo com o modal de editar aberto e o foco solto não põe o foco atrás do modal', async () => {
      await montar();
      atualizar.mockResolvedValueOnce(AUDIENCIA);
      listar.mockRejectedValueOnce(new Error('rede'));
      await abrirEdicao();
      await enviar();
      const tentativa = adiada<Compromisso[]>();
      listar.mockReturnValueOnce(tentativa.promessa);
      await clicarComFoco(botao('Tentar novamente'));
      await abrirEdicao();
      (document.activeElement as HTMLElement).blur();

      await act(async () => { tentativa.soltar([AUDIENCIA]); });
      expect(anuncioDaRecarga()).toBe('Compromissos atualizados.');
      expect(modal()).not.toBeNull();
      expect(document.activeElement).toBe(document.body);
    });

    it('excluir é um envio como criar e editar: solta a trava do retry de uma recarga que falhou', async () => {
      await montar();
      // Uma edição cuja recarga falha deixa o aviso de recarga com o "Tentar novamente".
      atualizar.mockResolvedValueOnce(AUDIENCIA);
      listar.mockRejectedValueOnce(new Error('rede'));
      await abrirEdicao();
      await enviar();
      expect(anuncioDaRecarga()).toBe('Não foi possível atualizar os compromissos. A agenda pode estar desatualizada.');
      // A tentativa fica presa na rede.
      listar.mockReturnValueOnce(adiada<Compromisso[]>().promessa);
      await clicar(botao('Tentar novamente'));
      expect(anuncioDaRecarga()).toBe('Tentando atualizar os compromissos');

      remover.mockResolvedValueOnce(undefined);
      listar.mockResolvedValue([]);
      await abrirExclusao();
      await clicar(botao('Sim, excluir'));
      expect(anuncioDaRecarga()).toBe('');
      expect(aviso()).toBe(`Compromisso "${AUDIENCIA.titulo}" excluído.`);
    });
  });
});

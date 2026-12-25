import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { AxiosError, AxiosHeaders } from 'axios';
import type { Compromisso, DadosDoCompromisso } from '../types/compromisso';
import type { PrazoDaAgenda } from '../types/intimacao';

const { listarPrazos, listar, criar, processosGetAll, clientesGetAll, relogio } = vi.hoisted(() => ({
  listarPrazos: vi.fn(), listar: vi.fn(), criar: vi.fn(), processosGetAll: vi.fn(), clientesGetAll: vi.fn(),
  // O hoje de São Paulo, que um teste vira para a meia-noite.
  relogio: { hoje: '2026-12-23' },
}));
vi.mock('../services/prazos', () => ({ prazosService: { listar: listarPrazos } }));
vi.mock('../services/compromissos', () => ({ compromissosService: { listar, criar } }));
vi.mock('../services/processos', () => ({ processosService: { getAll: processosGetAll } }));
vi.mock('../services/clientes', () => ({ clientesService: { getAll: clientesGetAll } }));
// A moldura (menu, barra do topo) não entra aqui; o teste é da agenda.
vi.mock('../components/layout/Layout', () => ({ Layout: ({ children }: { children: ReactNode }) => children }));
vi.mock('../utils/formatters', async (original) => ({
  ...(await original<typeof import('../utils/formatters')>()),
  hojeEmSaoPaulo: () => relogio.hoje,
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
  processoDaApi(9, { numero_processo: '0002-00.2026.8.13.0024', clientes: { nome: 'Zélia Prado' } }),
  processoDaApi(4, { numero_processo: '0001-00.2026.8.13.0024', status: 'encerrado', clientes: { nome: 'Álvaro Reis' } }),
  // Dois do mesmo cliente, sem número: a parte contrária os distingue.
  processoDaApi(5, { tipo: 'extrajudicial', clientes: { nome: 'Bruna Lima' }, devedores: [{ nome: 'Banco Beta' }] }),
  processoDaApi(6, { tipo: 'extrajudicial', clientes: { nome: 'Bruna Lima' }, devedores: [{ nome: 'Construtora Alfa' }] }),
];
const CLIENTES = [
  { id: 3, nome: 'Maria Souza', cpf_cnpj: '52998224725', criado_em: '2026-11-10T15:00:00Z' },
  { id: 2, nome: 'Bruna Lima', cpf_cnpj: '39053344705', criado_em: '2026-11-10T15:00:00Z' },
  // Mesmo nome de outra cliente: o documento as distingue.
  { id: 8, nome: 'Maria Souza', cpf_cnpj: '11222333000181', criado_em: '2026-11-10T15:00:00Z' },
];

let container: HTMLDivElement;
let root: Root | null = null;

async function montar() {
  container = document.createElement('div');
  document.body.append(container);
  const montado = createRoot(container);
  root = montado;
  await act(async () => montado.render(createElement(MemoryRouter, null, createElement(Agenda))));
  // O peek do dia começa fechado: abre o de hoje, onde estão os itens dos testes.
  const casaDeHoje = container.querySelector<HTMLButtonElement>('button.agenda-dia[aria-current="date"]');
  if (casaDeHoje) await act(async () => { casaDeHoje.click(); });
}

const botao = (nome: string) => {
  const b = [...container.querySelectorAll('button')].find(x => x.textContent?.trim() === nome);
  if (!b) throw new Error(`botão ${nome} não está na tela`);
  return b;
};
const clicar = (alvo: HTMLElement) => act(async () => { alvo.click(); });
const modal = () => container.querySelector('.modal-container');
const form = () => container.querySelector<HTMLFormElement>('form[aria-label="Novo Compromisso"]');
const campo = (rotulo: string) => {
  const label = [...container.querySelectorAll('label')].find(l => l.textContent === rotulo);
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
async function preencherObrigatorios() {
  await preencher('Tipo', 'reuniao');
  await preencher('Título', 'Reunião com a cliente');
  await preencher('Data', '2026-12-23');
}
const enviar = () => act(async () => { form()!.requestSubmit(); });
const erroDo = (rotulo: string) => {
  const id = campo(rotulo).getAttribute('aria-describedby');
  return id ? document.getElementById(id)?.textContent ?? null : null;
};
const alertaDoForm = () => form()?.querySelector('[role="alert"]')?.textContent ?? null;
const opcoes = (rotulo: string) => [...(campo(rotulo) as HTMLSelectElement).options].map(o => o.textContent);
const titulosDoDia = () => [...container.querySelectorAll('section[id] .agenda-item-titulo')].map(t => t.textContent);

const DADOS_MINIMOS: DadosDoCompromisso = {
  tipo: 'reuniao', titulo: 'Reunião com a cliente', data: '2026-12-23', horaInicio: null, horaFim: null, local: null,
  descricao: null, processoId: null, clienteId: null, lembreteDias: null,
};

async function abrir() {
  await montar();
  await clicar(botao('Novo Compromisso'));
}

describe('Agenda: novo compromisso', () => {
  beforeEach(() => {
    relogio.hoje = '2026-12-23';
    listarPrazos.mockReset().mockResolvedValue({ dados: [], pagina: 1, porPagina: 100, temMais: false });
    listar.mockReset().mockResolvedValue([]);
    criar.mockReset();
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

  it('o botão abre o form num modal; processos e clientes só são pedidos ao abrir', async () => {
    await montar();
    expect(modal()).toBeNull();
    expect(processosGetAll).not.toHaveBeenCalled();
    expect(clientesGetAll).not.toHaveBeenCalled();

    await clicar(botao('Novo Compromisso'));
    expect(container.querySelector('.modal-title')?.textContent).toBe('Novo Compromisso');
    expect(form()).not.toBeNull();
    expect(processosGetAll).toHaveBeenCalledTimes(1);
    expect(clientesGetAll).toHaveBeenCalledTimes(1);
  });

  it('submit válido chama o criar, fecha o modal, avisa e a agenda se atualiza sozinha', async () => {
    await abrir();
    criar.mockResolvedValueOnce(compromisso('novo', '2026-12-23', { titulo: 'Reunião com a cliente', tipo: 'reuniao' }));
    listar.mockResolvedValue([compromisso('novo', '2026-12-23', { titulo: 'Reunião com a cliente', tipo: 'reuniao' })]);
    const pedidosAntes = listar.mock.calls.length;

    await preencherObrigatorios();
    await enviar();

    expect(criar).toHaveBeenCalledTimes(1);
    expect(criar).toHaveBeenCalledWith(DADOS_MINIMOS);
    expect(modal()).toBeNull();
    expect(container.querySelector('[role="status"].agenda-aviso-marcado')?.textContent)
      .toBe('Compromisso "Reunião com a cliente" criado para 23/12/2026.');
    expect(listar.mock.calls.length).toBe(pedidosAntes + 1);
    expect(listar).toHaveBeenLastCalledWith('2026-12-01', '2026-12-31');
    expect(titulosDoDia()).toEqual(['Reunião com a cliente']);
    expect(document.activeElement).toBe(botao('Novo Compromisso'));
  });

  it('a trava de envio impede o duplo submit, e o modal não fecha no meio do envio', async () => {
    await abrir();
    const resposta = adiada<Compromisso>();
    criar.mockReturnValueOnce(resposta.promessa);
    await preencherObrigatorios();

    await act(async () => { form()!.requestSubmit(); form()!.requestSubmit(); });
    await enviar();
    expect(criar).toHaveBeenCalledTimes(1);
    expect(botao('Salvando Compromisso…').getAttribute('aria-disabled')).toBe('true');

    await clicar(container.querySelector<HTMLButtonElement>('.modal-close')!);
    await clicar(botao('Cancelar'));
    expect(modal()).not.toBeNull();

    await act(async () => { resposta.soltar(compromisso('novo', '2026-12-23')); });
    expect(criar).toHaveBeenCalledTimes(1);
    expect(modal()).toBeNull();
  });

  it('erro por campo e mensagem geral do servidor aparecem no form, que segue aberto', async () => {
    await abrir();
    criar.mockRejectedValueOnce(erroHttp(400, {
      error: 'Erro de validação', details: [{ campo: 'horaFim', mensagem: 'A hora final deve ser igual ou posterior à inicial' }],
    }));
    await preencherObrigatorios();
    await enviar();

    expect(modal()).not.toBeNull();
    expect(alertaDoForm()).toBe('O compromisso não foi salvo. Confira os campos destacados.');
    expect(erroDo('Hora de fim opcional')).toBe('A hora final deve ser igual ou posterior à inicial');
    expect(container.querySelector('.agenda-aviso-marcado')).toBeNull();
  });

  it('sem resposta: avisa que pode ter sido salvo e pede para conferir a agenda, que já recarrega', async () => {
    await abrir();
    criar.mockRejectedValueOnce(semResposta());
    listar.mockResolvedValue([compromisso('talvez', '2026-12-23', { titulo: 'Reunião com a cliente' })]);
    const pedidosAntes = listar.mock.calls.length;
    await preencherObrigatorios();
    await enviar();

    expect(modal()).not.toBeNull();
    expect(alertaDoForm()).toBe(
      'Sem resposta do servidor, e o compromisso pode ter sido salvo mesmo assim. '
      + 'Confira a agenda antes de tentar de novo, para não duplicar o compromisso.',
    );
    expect(listar.mock.calls.length).toBe(pedidosAntes + 1);
    await clicar(botao('Cancelar'));
    expect(titulosDoDia()).toEqual(['Reunião com a cliente']);
  });

  it('o vínculo lista processos e clientes por nome, em ordem, e não deixa escolher os dois', async () => {
    await abrir();
    criar.mockResolvedValueOnce(compromisso('novo', '2026-12-23'));
    await preencherObrigatorios();

    await preencher('Vínculo', 'processo');
    expect(opcoes('Processo')).toEqual([
      'Escolha o processo',
      'Álvaro Reis · 0001-00.2026.8.13.0024 · Encerrado',
      'Bruna Lima · Extrajudicial, contra Banco Beta · Ativo',
      'Bruna Lima · Extrajudicial, contra Construtora Alfa · Ativo',
      'Zélia Prado · 0002-00.2026.8.13.0024 · Ativo',
    ]);
    await preencher('Processo', '9');

    await preencher('Vínculo', 'cliente');
    expect(() => campo('Processo')).toThrow();
    expect(opcoes('Cliente')).toEqual([
      'Escolha o cliente', 'Bruna Lima', 'Maria Souza · CNPJ 11.222.333/0001-81', 'Maria Souza · CPF 529.982.247-25',
    ]);
    await preencher('Cliente', '3');
    await enviar();

    expect(criar).toHaveBeenCalledWith({ ...DADOS_MINIMOS, processoId: null, clienteId: 3 });
  });

  it('sem conseguir carregar os processos, avisa e ainda salva sem vínculo', async () => {
    processosGetAll.mockReset().mockRejectedValue(new Error('rede'));
    await abrir();
    expect(container.querySelector('.modal-body .prazo-aviso')?.textContent)
      .toBe('Não foi possível carregar os processos para o vínculo. Você pode salvar o compromisso sem vínculo.');

    criar.mockResolvedValueOnce(compromisso('novo', '2026-12-23'));
    await preencherObrigatorios();
    await enviar();
    expect(criar).toHaveBeenCalledWith(DADOS_MINIMOS);
    expect(modal()).toBeNull();
  });

  it('cancelar fecha sem gravar e devolve o foco ao botão', async () => {
    await abrir();
    await clicar(botao('Cancelar'));
    expect(modal()).toBeNull();
    expect(criar).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(botao('Novo Compromisso'));
  });

  const RECARGA_FALHOU = 'Não foi possível atualizar os compromissos. A agenda pode estar desatualizada.';
  const avisoDeRecarga = () => [...container.querySelectorAll('.alert-error')].find(a => a.textContent?.includes(RECARGA_FALHOU)) ?? null;
  // O status do aviso de recarga: o sr-only no nível da página, fora do form e do carregamento.
  const anuncioDaRecarga = () => container.querySelector(':scope > p.sr-only[role="status"]')?.textContent ?? null;
  // Clique de verdade: o botão recebe o foco antes do clique.
  const clicarComFoco = (alvo: HTMLElement) => act(async () => { alvo.focus(); alvo.click(); });

  async function criarComRecargaQueFalha() {
    listar.mockReset().mockResolvedValueOnce([compromisso('a', '2026-12-23', { titulo: 'Já estava' })]);
    await abrir();
    criar.mockResolvedValueOnce(compromisso('novo', '2026-12-23', { titulo: 'Reunião com a cliente' }));
    listar.mockRejectedValueOnce(new Error('rede'));
    await preencherObrigatorios();
    await enviar();
  }

  it('a recarga que falha depois de criar não troca a agenda pelo erro: avisa, e tentar de novo atualiza', async () => {
    await criarComRecargaQueFalha();
    expect(modal()).toBeNull();
    expect(container.querySelector('.agenda-mes')).not.toBeNull();
    expect(titulosDoDia()).toEqual(['Já estava']);
    expect(avisoDeRecarga()).not.toBeNull();
    expect(anuncioDaRecarga()).toBe(RECARGA_FALHOU);

    const novaTentativa = adiada<Compromisso[]>();
    listar.mockReturnValueOnce(novaTentativa.promessa);
    await clicarComFoco(botao('Tentar novamente'));
    // Enquanto tenta de novo, a agenda segue na tela, sem virar carregamento.
    expect(container.querySelector('[aria-busy="true"]')).toBeNull();
    expect(titulosDoDia()).toEqual(['Já estava']);
    await act(async () => {
      novaTentativa.soltar([
        compromisso('a', '2026-12-23', { titulo: 'Já estava' }), compromisso('novo', '2026-12-23', { titulo: 'Reunião com a cliente' }),
      ]);
    });
    expect(avisoDeRecarga()).toBeNull();
    expect(anuncioDaRecarga()).toBe('Compromissos atualizados.');
    // O aviso saiu com o botão focado: o foco vai para o título do dia escolhido, perto do conteúdo.
    expect(document.activeElement).toBe(container.querySelector('h3.agenda-dia-titulo'));
    expect(document.activeElement?.textContent).toMatch(/23 de dezembro/);
    expect(container.querySelector('.agenda-mes')).not.toBeNull();
    expect(titulosDoDia()).toEqual(['Já estava', 'Reunião com a cliente']);
  });

  it('tentar de novo a recarga: "Tentando…", trava contra cliques repetidos, e a nova falha é anunciada de novo', async () => {
    await criarComRecargaQueFalha();
    const pedidosAntes = listar.mock.calls.length;
    const novaTentativa = adiada<Compromisso[]>();
    let falhar: (e: unknown) => void = () => {};
    listar.mockReturnValueOnce(new Promise<Compromisso[]>((_r, f) => { falhar = f; }));

    await clicar(botao('Tentar novamente'));
    const tentando = botao('Tentando…');
    expect(tentando.getAttribute('aria-disabled')).toBe('true');
    expect(anuncioDaRecarga()).toBe('Tentando atualizar os compromissos');
    await clicar(tentando);
    await clicar(tentando);
    expect(listar.mock.calls.length).toBe(pedidosAntes + 1);

    await act(async () => { falhar(new Error('rede')); });
    expect(botao('Tentar novamente').getAttribute('aria-disabled')).toBe('false');
    expect(avisoDeRecarga()).not.toBeNull();
    // O texto do status muda de "Tentando…" de volta para o erro: o leitor de tela o lê de novo.
    expect(anuncioDaRecarga()).toBe(RECARGA_FALHOU);
    expect(titulosDoDia()).toEqual(['Já estava']);

    listar.mockReturnValueOnce(novaTentativa.promessa);
    await clicar(botao('Tentar novamente'));
    expect(listar.mock.calls.length).toBe(pedidosAntes + 2);
    await act(async () => { novaTentativa.soltar([compromisso('a', '2026-12-23', { titulo: 'Já estava' })]); });
    expect(avisoDeRecarga()).toBeNull();
  });

  it('a mensagem do servidor some quando o form fica inválido por erro local', async () => {
    await abrir();
    criar.mockRejectedValueOnce(erroHttp(400, { error: 'Erro de validação', details: [{ campo: 'titulo', mensagem: 'x' }] }));
    await preencherObrigatorios();
    await enviar();
    expect(alertaDoForm()).toBe('O compromisso não foi salvo. Confira os campos destacados.');

    await preencher('Título', '');
    await enviar();
    expect(criar).toHaveBeenCalledTimes(1);
    expect(alertaDoForm()).toBeNull();
    expect(erroDo('Título')).not.toBeNull();
  });

  it('a mensagem antiga não fica visível durante um novo envio', async () => {
    await abrir();
    criar.mockRejectedValueOnce(semResposta());
    await preencherObrigatorios();
    await enviar();
    expect(alertaDoForm()).toContain('pode ter sido salvo');

    const resposta = adiada<Compromisso>();
    criar.mockReturnValueOnce(resposta.promessa);
    await enviar();
    expect(botao('Salvando Compromisso…')).not.toBeNull();
    expect(alertaDoForm()).toBeNull();
    await act(async () => { resposta.soltar(compromisso('novo', '2026-12-23')); });
  });

  it('dois compromissos com o mesmo título e data são anunciados duas vezes: abrir o modal limpa o aviso', async () => {
    const aviso = () => container.querySelector('p[role="status"]:not(.sr-only)')?.textContent ?? null;
    const TEXTO = 'Compromisso "Reunião com a cliente" criado para 23/12/2026.';
    await abrir();
    criar.mockResolvedValue(compromisso('n1', '2026-12-23', { titulo: 'Reunião com a cliente' }));
    await preencherObrigatorios();
    await enviar();
    expect(aviso()).toBe(TEXTO);

    await clicar(botao('Novo Compromisso'));
    // Vazio enquanto o modal está aberto: o mesmo texto de novo é uma mudança, e o leitor de tela o lê.
    expect(aviso()).toBe('');
    await preencherObrigatorios();
    await enviar();
    expect(criar).toHaveBeenCalledTimes(2);
    expect(aviso()).toBe(TEXTO);
  });

  it('sem conseguir carregar só os clientes, o aviso fala dos clientes', async () => {
    clientesGetAll.mockReset().mockRejectedValue(new Error('rede'));
    await abrir();
    expect(container.querySelector('.modal-body .prazo-aviso')?.textContent)
      .toBe('Não foi possível carregar os clientes para o vínculo. Você pode salvar o compromisso sem vínculo.');
  });

  it('sem conseguir carregar as duas listas, o aviso fala das duas', async () => {
    processosGetAll.mockReset().mockRejectedValue(new Error('rede'));
    clientesGetAll.mockReset().mockRejectedValue(new Error('rede'));
    await abrir();
    expect(container.querySelector('.modal-body .prazo-aviso')?.textContent)
      .toBe('Não foi possível carregar os processos e os clientes para o vínculo. Você pode salvar o compromisso sem vínculo.');
  });

  const proximoMes = () => clicar(container.querySelector<HTMLButtonElement>('[aria-label="Próximo mês"]')!);

  it('(A) recarga falha, retry falha e a usuária troca de mês com o mês carregando: não anuncia "atualizados"', async () => {
    await criarComRecargaQueFalha();
    listar.mockRejectedValueOnce(new Error('rede'));
    await clicar(botao('Tentar novamente'));
    expect(anuncioDaRecarga()).toBe(RECARGA_FALHOU);

    listar.mockReturnValueOnce(adiada<Compromisso[]>().promessa);
    await proximoMes();
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(anuncioDaRecarga()).toBe('');
  });

  it('(B) o mês novo também falha: a tela diz o erro, e o leitor não ouve "atualizados"', async () => {
    await criarComRecargaQueFalha();
    listar.mockRejectedValueOnce(new Error('rede'));
    await clicar(botao('Tentar novamente'));

    listar.mockRejectedValueOnce(new Error('rede'));
    await proximoMes();
    expect(container.querySelector('[role="alert"] span')?.textContent).toBe('Não foi possível carregar os compromissos.');
    expect(anuncioDaRecarga()).toBe('');
  });

  it('(C) troca de mês com a tentativa no ar: a tentativa antiga que termina não anuncia o mês novo', async () => {
    await criarComRecargaQueFalha();
    const tentativa = adiada<Compromisso[]>();
    listar.mockReturnValueOnce(tentativa.promessa);
    await clicar(botao('Tentar novamente'));

    const janeiro = adiada<Compromisso[]>();
    listar.mockReturnValueOnce(janeiro.promessa);
    await proximoMes();
    await act(async () => { tentativa.soltar([compromisso('a', '2026-12-23', { titulo: 'Já estava' })]); });
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(anuncioDaRecarga()).toBe('');

    await act(async () => { janeiro.soltar([]); });
    expect(container.querySelector('.agenda-mes-titulo')?.textContent).toBe('janeiro de 2027');
    expect(anuncioDaRecarga()).toBe('');
  });

  it('outra gravação no mesmo mês, depois de uma tentativa que deu certo, não fica com o "atualizados"', async () => {
    await criarComRecargaQueFalha();
    listar.mockResolvedValue([compromisso('a', '2026-12-23', { titulo: 'Já estava' })]);
    await clicar(botao('Tentar novamente'));
    expect(anuncioDaRecarga()).toBe('Compromissos atualizados.');

    criar.mockResolvedValueOnce(compromisso('n2', '2026-12-23'));
    await clicar(botao('Novo Compromisso'));
    await preencherObrigatorios();
    await enviar();
    expect(anuncioDaRecarga()).toBe('');
  });

  it('o "atualizados" de uma tentativa não volta no mês seguinte nem depois de outra gravação', async () => {
    await criarComRecargaQueFalha();
    listar.mockResolvedValueOnce([compromisso('a', '2026-12-23', { titulo: 'Já estava' })]);
    await clicar(botao('Tentar novamente'));
    expect(anuncioDaRecarga()).toBe('Compromissos atualizados.');

    listar.mockResolvedValueOnce([]);
    await proximoMes();
    expect(anuncioDaRecarga()).toBe('');

    // A volta ao mês da tentativa é outra carga: não reanuncia.
    listar.mockResolvedValue([compromisso('a', '2026-12-23', { titulo: 'Já estava' })]);
    await clicar(container.querySelector<HTMLButtonElement>('[aria-label="Mês anterior"]')!);
    expect(anuncioDaRecarga()).toBe('');
    // Outra gravação, com a recarga certa: o "atualizados" de antes não é reanunciado.
    criar.mockResolvedValueOnce(compromisso('n2', '2026-12-23'));
    await clicar(botao('Novo Compromisso'));
    await preencherObrigatorios();
    await enviar();
    expect(anuncioDaRecarga()).toBe('');
  });

  const verProximosDias = () => clicar(botao('Próximos 30 dias'));

  function prazoVencido(id: string, dataFim: string): PrazoDaAgenda {
    return {
      id, intimacao_id: `int-${id}`, criado_em: '2026-12-01T12:00:00Z', descricao: `Prazo ${id}`, dias: 5,
      tipo_contagem: 'uteis', data_inicio: '2026-12-01', data_fim: dataFim, status: 'aberto', responsavel: null,
      calendario_confirmado: false, intimacao: null,
    };
  }

  // Na visão dos próximos dias: grava, a recarga falha, e o aviso fica na tela.
  async function criarNaListaComRecargaQueFalha() {
    listar.mockReset().mockResolvedValue([compromisso('a', '2026-12-26', { titulo: 'Já estava' })]);
    await montar();
    await verProximosDias();
    await clicar(botao('Novo Compromisso'));
    criar.mockResolvedValueOnce(compromisso('novo', '2026-12-28'));
    listar.mockRejectedValueOnce(new Error('rede'));
    await preencherObrigatorios();
    await enviar();
    expect(avisoDeRecarga()).not.toBeNull();
  }

  it('na visão dos próximos dias, o foco vai para o título do primeiro dia da lista recarregada', async () => {
    await criarNaListaComRecargaQueFalha();
    listar.mockResolvedValueOnce([compromisso('novo', '2026-12-24'), compromisso('a', '2026-12-26', { titulo: 'Já estava' })]);
    await clicarComFoco(botao('Tentar novamente'));
    expect(document.activeElement).toBe(container.querySelector('h3#dia-2026-12-24'));
  });

  it('com vencidos em aberto no topo, o foco vai para o título deles, o primeiro grupo', async () => {
    listarPrazos.mockResolvedValue({ dados: [prazoVencido('p1', '2026-12-20')], pagina: 1, porPagina: 100, temMais: false });
    await criarNaListaComRecargaQueFalha();
    await clicarComFoco(botao('Tentar novamente'));
    expect(document.activeElement?.textContent).toMatch(/^Vencidos em aberto/);
  });

  it('lista que volta vazia: sem grupo para focar, o foco vai para o título da página', async () => {
    await criarNaListaComRecargaQueFalha();
    listar.mockResolvedValueOnce([]);
    await clicarComFoco(botao('Tentar novamente'));
    expect(document.activeElement).toBe(container.querySelector('h2.page-title'));
  });

  it('a usuária foi para um dia durante a tentativa: o sucesso não tira o foco de lá', async () => {
    await criarComRecargaQueFalha();
    const tentativa = adiada<Compromisso[]>();
    listar.mockReturnValueOnce(tentativa.promessa);
    await clicarComFoco(botao('Tentar novamente'));
    const dia = container.querySelector<HTMLButtonElement>('button.agenda-dia[aria-label*="10 de dezembro"]')!;
    // Abrir o dia leva o foco ao título do peek dele.
    await clicarComFoco(dia);
    const tituloDo10 = container.querySelector('h3.agenda-dia-titulo');
    expect(tituloDo10?.textContent).toMatch(/10 de dezembro/);
    expect(document.activeElement).toBe(tituloDo10);

    await act(async () => { tentativa.soltar([compromisso('a', '2026-12-23', { titulo: 'Já estava' })]); });
    expect(anuncioDaRecarga()).toBe('Compromissos atualizados.');
    expect(document.activeElement).toBe(tituloDo10);
  });

  it('a usuária abriu o "Novo Compromisso" durante a tentativa: o foco não vai para trás do modal', async () => {
    await criarComRecargaQueFalha();
    const tentativa = adiada<Compromisso[]>();
    listar.mockReturnValueOnce(tentativa.promessa);
    await clicarComFoco(botao('Tentar novamente'));
    await clicarComFoco(botao('Novo Compromisso'));
    const noModal = document.activeElement;
    expect(modal()?.contains(noModal)).toBe(true);

    await act(async () => { tentativa.soltar([compromisso('a', '2026-12-23', { titulo: 'Já estava' })]); });
    expect(document.activeElement).toBe(noModal);
    // Ao fechar o modal, o foco volta ao botão que o abriu, e não salta para a agenda.
    await clicar(botao('Cancelar'));
    expect(document.activeElement).toBe(botao('Novo Compromisso'));
  });

  it('modal aberto com o foco solto no corpo (clique numa área sem foco): o sucesso não põe o foco atrás do modal', async () => {
    await criarComRecargaQueFalha();
    const tentativa = adiada<Compromisso[]>();
    listar.mockReturnValueOnce(tentativa.promessa);
    await clicarComFoco(botao('Tentar novamente'));
    await clicarComFoco(botao('Novo Compromisso'));
    (document.activeElement as HTMLElement).blur();
    expect(document.activeElement).toBe(document.body);

    await act(async () => { tentativa.soltar([compromisso('a', '2026-12-23', { titulo: 'Já estava' })]); });
    expect(document.activeElement).toBe(document.body);
  });

  it('clicar na visão que já está escolhida não é carga nova: a tentativa segue travada e anuncia o resultado', async () => {
    await criarComRecargaQueFalha();
    const tentativa = adiada<Compromisso[]>();
    listar.mockReturnValueOnce(tentativa.promessa);
    await clicarComFoco(botao('Tentar novamente'));
    await clicar(botao('Mês'));
    expect(botao('Tentando…').getAttribute('aria-disabled')).toBe('true');

    await act(async () => { tentativa.soltar([compromisso('a', '2026-12-23', { titulo: 'Já estava' })]); });
    expect(anuncioDaRecarga()).toBe('Compromissos atualizados.');
  });

  it('trocar de mês com a tentativa presa na rede solta o "Tentando…": o mês novo tem a sua própria tentativa', async () => {
    await criarComRecargaQueFalha();
    const presa = adiada<Compromisso[]>();
    listar.mockReturnValueOnce(presa.promessa);
    await clicar(botao('Tentar novamente'));
    expect(anuncioDaRecarga()).toBe('Tentando atualizar os compromissos');

    listar.mockResolvedValueOnce([]);
    await proximoMes();
    expect(anuncioDaRecarga()).toBe('');

    // Em janeiro, uma gravação cuja recarga falha: o aviso vem com o botão livre.
    criar.mockResolvedValueOnce(compromisso('jan', '2027-01-05'));
    listar.mockRejectedValueOnce(new Error('rede'));
    await clicar(botao('Novo Compromisso'));
    await preencherObrigatorios();
    await enviar();
    expect(botao('Tentar novamente').getAttribute('aria-disabled')).toBe('false');

    const deJaneiro = adiada<Compromisso[]>();
    listar.mockReturnValueOnce(deJaneiro.promessa);
    await clicar(botao('Tentar novamente'));
    const pedidos = listar.mock.calls.length;
    // A tentativa de dezembro termina agora: não solta a trava da de janeiro.
    await act(async () => { presa.soltar([]); });
    expect(botao('Tentando…').getAttribute('aria-disabled')).toBe('true');
    await clicar(botao('Tentando…'));
    expect(listar.mock.calls.length).toBe(pedidos);
    expect(anuncioDaRecarga()).toBe('Tentando atualizar os compromissos');

    await act(async () => { deJaneiro.soltar([compromisso('jan', '2027-01-05')]); });
    expect(anuncioDaRecarga()).toBe('Compromissos atualizados.');
  });

  it('um envio que falha também zera o "atualizados": a recarga dele não fala por cima do erro do formulário', async () => {
    await criarComRecargaQueFalha();
    listar.mockResolvedValue([compromisso('a', '2026-12-23', { titulo: 'Já estava' })]);
    await clicar(botao('Tentar novamente'));
    expect(anuncioDaRecarga()).toBe('Compromissos atualizados.');

    criar.mockRejectedValueOnce(erroHttp(500, { error: 'Erro interno' }));
    await clicar(botao('Novo Compromisso'));
    await preencherObrigatorios();
    await enviar();
    expect(modal()).not.toBeNull();
    expect(alertaDoForm()).not.toBeNull();
    expect(anuncioDaRecarga()).toBe('');
  });

  it('gravar com a tentativa presa na rede solta a trava: o aviso novo não fica em "Tentando…"', async () => {
    await criarComRecargaQueFalha();
    const presa = adiada<Compromisso[]>();
    listar.mockReturnValueOnce(presa.promessa);
    await clicar(botao('Tentar novamente'));
    expect(anuncioDaRecarga()).toBe('Tentando atualizar os compromissos');

    // Outro envio, cuja recarga também falha: o aviso volta com o botão livre.
    criar.mockResolvedValueOnce(compromisso('n2', '2026-12-23'));
    listar.mockRejectedValueOnce(new Error('rede'));
    await clicar(botao('Novo Compromisso'));
    await preencherObrigatorios();
    await enviar();
    expect(botao('Tentar novamente').getAttribute('aria-disabled')).toBe('false');
    expect(anuncioDaRecarga()).toBe(RECARGA_FALHOU);

    const pedidos = listar.mock.calls.length;
    listar.mockResolvedValueOnce([compromisso('a', '2026-12-23', { titulo: 'Já estava' })]);
    await clicar(botao('Tentar novamente'));
    expect(listar.mock.calls.length).toBe(pedidos + 1);
    expect(anuncioDaRecarga()).toBe('Compromissos atualizados.');
    // A tentativa velha que termina agora não mexe no anúncio da nova.
    await act(async () => { presa.soltar([]); });
    expect(anuncioDaRecarga()).toBe('Compromissos atualizados.');
  });

  it('gravar com a tentativa presa, e a recarga do envio dá certo: o leitor não fica ouvindo "Tentando atualizar"', async () => {
    await criarComRecargaQueFalha();
    listar.mockReturnValueOnce(adiada<Compromisso[]>().promessa);
    await clicar(botao('Tentar novamente'));

    criar.mockResolvedValueOnce(compromisso('n2', '2026-12-23'));
    listar.mockResolvedValueOnce([compromisso('a', '2026-12-23', { titulo: 'Já estava' })]);
    await clicar(botao('Novo Compromisso'));
    await preencherObrigatorios();
    await enviar();
    expect(avisoDeRecarga()).toBeNull();
    expect(anuncioDaRecarga()).toBe('');
  });

  it('trocar de Mês para Próximos 30 dias com a tentativa presa na rede solta a trava', async () => {
    await criarComRecargaQueFalha();
    listar.mockReturnValueOnce(adiada<Compromisso[]>().promessa);
    await clicar(botao('Tentar novamente'));
    expect(anuncioDaRecarga()).toBe('Tentando atualizar os compromissos');

    listar.mockResolvedValueOnce([]);
    await verProximosDias();
    expect(anuncioDaRecarga()).toBe('');
    // A volta ao mês, com a tentativa ainda presa, também não traz o "Tentando…" de volta.
    listar.mockResolvedValueOnce([]);
    await clicar(botao('Mês'));
    expect(anuncioDaRecarga()).toBe('');
    listar.mockResolvedValueOnce([]);
    await verProximosDias();

    // Na lista, uma gravação cuja recarga falha: o aviso vem com o botão livre.
    criar.mockResolvedValueOnce(compromisso('n2', '2026-12-28'));
    listar.mockRejectedValueOnce(new Error('rede'));
    await clicar(botao('Novo Compromisso'));
    await preencherObrigatorios();
    await enviar();
    expect(botao('Tentar novamente').getAttribute('aria-disabled')).toBe('false');
  });

  it('a virada do dia muda o período da lista sem clique: a trava presa ao período de ontem deixa de valer', async () => {
    await criarNaListaComRecargaQueFalha();
    listar.mockReturnValueOnce(adiada<Compromisso[]>().promessa);
    await clicar(botao('Tentar novamente'));
    expect(anuncioDaRecarga()).toBe('Tentando atualizar os compromissos');

    // Meia-noite em São Paulo: o próximo render já é do período que começa hoje.
    relogio.hoje = '2026-12-24';
    listar.mockResolvedValueOnce([]);
    await act(async () => root!.render(createElement(MemoryRouter, null, createElement(Agenda))));
    expect(container.querySelector('h3#dia-2026-12-23')).toBeNull();
    expect(anuncioDaRecarga()).toBe('');
  });

  it('retry acionado com um envio pendente (o botão segue alcançável atrás do modal): a recarga do envio o supera, e o leitor não fica em "Tentando atualizar"', async () => {
    await criarComRecargaQueFalha();
    const envio = adiada<Compromisso>();
    criar.mockReturnValueOnce(envio.promessa);
    await clicar(botao('Novo Compromisso'));
    await preencherObrigatorios();
    await enviar();

    listar.mockReturnValueOnce(adiada<Compromisso[]>().promessa);
    await clicar(botao('Tentar novamente'));
    expect(anuncioDaRecarga()).toBe('Tentando atualizar os compromissos');

    listar.mockResolvedValueOnce([compromisso('a', '2026-12-23', { titulo: 'Já estava' }), compromisso('n2', '2026-12-23')]);
    await act(async () => { envio.soltar(compromisso('n2', '2026-12-23')); });
    expect(modal()).toBeNull();
    expect(avisoDeRecarga()).toBeNull();
    expect(anuncioDaRecarga()).toBe('');
  });
});

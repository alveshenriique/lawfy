import { Fragment, useEffect, useId, useRef, useState, type CSSProperties, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, CalendarDays, ChevronLeft, ChevronRight, Flag, Info, Plus, RotateCw, X } from 'lucide-react';
import { Layout } from '../components/layout/Layout';
import { EmptyState } from '../components/ui/EmptyState';
import { ConfirmacaoDoPrazo } from '../components/ui/ConfirmacaoDoPrazo';
import type { AcoesDoCompromisso } from '../components/ui/DetalheDoCompromisso';
import { ItemDaAgendaNaLista } from '../components/ui/ItemDaAgendaNaLista';
import { Modal } from '../components/ui/Modal';
import { ModalDeCompromisso } from '../components/ui/ModalDeCompromisso';
import { useCompromissos } from '../hooks/useCompromissos';
import { POR_PAGINA_ABERTOS, usePrazos } from '../hooks/usePrazos';
import {
  diaDaBusca, DIAS_DA_LISTA, DIAS_DA_SEMANA_CURTOS, itensDaAgenda, itensNoPeriodo, itensPorDia, mesDe, PODE_HAVER_PRAZOS, periodoDaLista,
  periodoDoMes, prazosCompletosAte, resumoDoDia, rotuloDoDia, rotuloDoMes, semanasDoMes, somarMeses, vencidosEmAberto,
  VENCIDOS_ALEM_DO_CORTE, type ItemDaAgenda, type VencidosEmAberto,
} from '../utils/calendario';
import { idDoVerDados } from '../utils/compromisso';
import { feriadosDoDia, ROTULO_DO_TIPO_DE_FERIADO, rotuloDoFeriado, type Feriado } from '../utils/feriados';
import { formatarDataIso, hojeEmSaoPaulo } from '../utils/formatters';
import type { Compromisso } from '../types/compromisso';

type Visao = 'mes' | 'lista';

// Editar ou excluir em andamento: o compromisso e o botão que abriu a ação,
// que recebe o foco de volta quando ela fecha sem gravar.
interface FluxoDoCompromisso {
  acao: 'editar' | 'excluir';
  compromisso: Compromisso;
  abriu: HTMLElement;
}

// Aviso de criar, alterar ou excluir; erro é o da exclusão que falhou.
interface Aviso {
  texto: string;
  erro?: boolean;
}

// A tentativa de refazer a recarga que falhou: no ar, ou que deu certo, no período `chave`.
interface TentativaDeRecarga {
  chave: string;
  fase: 'tentando' | 'ok';
}

const VISOES: { valor: Visao; rotulo: string }[] = [
  { valor: 'mes', rotulo: 'Mês' },
  { valor: 'lista', rotulo: `Próximos ${DIAS_DA_LISTA} dias` },
];

// Marcas visíveis por casa do calendário; o resto vira "+N".
const MARCAS_POR_DIA = 3;

// Agenda: prazos abertos e compromissos juntos, num calendário de mês ou numa
// lista dos próximos dias. O hoje é o de São Paulo. Daqui se cria, edita e
// exclui compromisso.
export function Agenda() {
  const hoje = hojeEmSaoPaulo();
  const [visao, setVisao] = useState<Visao>('mes');
  // Vindo do dashboard (?dia=AAAA-MM-DD): abre no mês do dia, com ele aberto.
  // Trocar de mês ou de visão o descarta, e o tira do endereço.
  const [busca, setBusca] = useSearchParams();
  const diaNaBusca = busca.get('dia');
  const [diaPedido, setDiaPedido] = useState(() => diaDaBusca(diaNaBusca));
  const [mes, setMes] = useState(() => mesDe(diaPedido ?? hoje));
  const [detalheAberto, setDetalheAberto] = useState<string | null>(null);

  // Sem o replace, voltar no navegador reabriria o dia descartado.
  function descartarDiaPedido() {
    setDiaPedido(null);
    if (diaNaBusca === null) return;
    setBusca(atual => {
      const nova = new URLSearchParams(atual);
      nova.delete('dia');
      return nova;
    }, { replace: true });
  }

  // O dia saiu do endereço por fora, com ele ainda valendo (o Agenda do menu
  // leva a /agenda sem remontar a página): a agenda volta ao mês de hoje, fechada.
  const [diaDaBuscaAnterior, setDiaDaBuscaAnterior] = useState(diaNaBusca);
  if (diaNaBusca !== diaDaBuscaAnterior) {
    setDiaDaBuscaAnterior(diaNaBusca);
    if (diaNaBusca === null && diaPedido !== null) {
      setDiaPedido(null);
      setDetalheAberto(null);
      setMes(mesDe(hoje));
    }
  }
  const periodo = visao === 'mes' ? periodoDoMes(mes) : periodoDaLista(hoje);

  const prazos = usePrazos('aberto');
  const compromissos = useCompromissos(periodo.inicio, periodo.fim);
  const loading = prazos.loading || compromissos.loading;
  const erro = prazos.error && compromissos.error
    ? 'Não foi possível carregar os prazos nem os compromissos.'
    : prazos.error ?? compromissos.error;
  const itens = itensNoPeriodo(itensDaAgenda(prazos.prazos, compromissos.compromissos, hoje), periodo);
  // Os prazos abertos vêm até o limite da rota; além dele, a agenda não sabe.
  const completo = prazosCompletosAte(periodo.fim, prazos.temMais, prazos.fronteira);

  function repetir() {
    if (prazos.error) prazos.refresh();
    if (compromissos.error) compromissos.refresh();
  }

  // "Tentar novamente" do aviso de recarga, como o "carregar mais" de Prazos.
  // A trava e o "atualizados" são um estado só, do período em que a tentativa
  // começou: valem só enquanto a agenda mostra esse período. Toda carga nova
  // (tentativa, envio e a recarga dele, troca de mês ou de visão) o zera, como
  // o ultimaCarga de Prazos; a virada do dia não passa por aqui e o invalida
  // pela chave do período, sem zerar.
  const chaveDoPeriodo = `${periodo.inicio}|${periodo.fim}`;
  const [tentativa, setTentativa] = useState<TentativaDeRecarga | null>(null);
  // O mesmo valor, lido na hora: trava síncrona contra cliques repetidos, e a
  // tentativa que termina depois de outra carga começar não mexe mais no estado.
  const tentativaRef = useRef<TentativaDeRecarga | null>(null);
  const tentativaDoPeriodo = tentativa?.chave === chaveDoPeriodo ? tentativa : null;
  const tentandoRecarga = tentativaDoPeriodo?.fase === 'tentando';

  function marcarTentativa(nova: TentativaDeRecarga | null) {
    tentativaRef.current = nova;
    setTentativa(nova);
  }

  // Quando a tentativa dá certo, o aviso sai da tela com o botão focado; quando
  // um compromisso é excluído, sai o item. O foco vai para perto do conteúdo,
  // como em Prazos. Muda a cada vez.
  const [focarConteudo, setFocarConteudo] = useState(0);
  const alvoDoFocoRef = useRef<HTMLHeadingElement>(null);
  const tituloRef = useRef<HTMLHeadingElement>(null);

  // Trocar de mês ou de visão: o detalhe aberto é de outro período, e fecha.
  function mudarMes(n: number) {
    marcarTentativa(null);
    setDetalheAberto(null);
    descartarDiaPedido();
    setMes(m => somarMeses(m, n));
  }

  async function repetirRecarga() {
    const atual = tentativaRef.current;
    if (atual?.fase === 'tentando' && atual.chave === chaveDoPeriodo) return;
    const esta: TentativaDeRecarga = { chave: chaveDoPeriodo, fase: 'tentando' };
    marcarTentativa(esta);
    // Sem try/finally: o recarregar nunca rejeita (veja o useCompromissos).
    const fim = await compromissos.recarregar();
    // Outra carga começou depois desta (envio, troca de mês ou de visão): ela
    // já zerou o estado, e esta tentativa não mexe mais nele.
    if (tentativaRef.current !== esta) return;
    // Falhou ou foi superada: nada a anunciar como sucesso.
    marcarTentativa(fim === 'ok' ? { chave: esta.chave, fase: 'ok' } : null);
    if (fim === 'ok') setFocarConteudo(n => n + 1);
  }

  const [criando, setCriando] = useState(false);

  // Editar ou excluir em andamento. Mora aqui, não no item: o modal e a
  // confirmação sobrevivem à recarga que tira o item da agenda.
  const [fluxo, setFluxo] = useState<FluxoDoCompromisso | null>(null);

  // Depois do render com a lista nova, quando o retry deu certo, ou o item foi
  // excluído ou remarcado. Só tira o foco do corpo da página, onde ele cai
  // quando o que o tinha sai da tela: se a usuária já foi para um dia, ou há um
  // modal aberto (criar, editar, excluir), o foco fica onde ela está. Ao fechar
  // o modal, o foco já está no botão que o abriu, e nada se move. A guarda da
  // recarga, abaixo, usa a mesma regra para o botão que o item leva consigo.
  useEffect(() => {
    if (!focarConteudo || criando || fluxo) return;
    if (document.activeElement && document.activeElement !== document.body) return;
    (alvoDoFocoRef.current ?? tituloRef.current)?.focus();
  }, [focarConteudo, criando, fluxo]);

  // O erro sai daqui, não de um role=alert: o texto muda a cada tentativa, e
  // uma segunda falha seguida também é lida.
  let anuncioDaRecarga = '';
  if (tentandoRecarga) anuncioDaRecarga = 'Tentando atualizar os compromissos';
  else if (compromissos.erroAoRecarregar) anuncioDaRecarga = compromissos.erroAoRecarregar;
  else if (tentativaDoPeriodo?.fase === 'ok') anuncioDaRecarga = 'Compromissos atualizados.';

  // O botão que abriu o modal recebe o foco de volta ao fechar.
  const botaoNovoRef = useRef<HTMLButtonElement>(null);
  // Aviso do último compromisso criado, alterado ou excluído, ou da exclusão
  // que falhou, para quem vê e para o leitor de tela.
  const [aviso, setAviso] = useState<Aviso | null>(null);
  // O compromisso com o detalhe aberto: um por vez, para a página fechá-lo
  // quando a edição ou a exclusão dá certo.
  const [excluindo, setExcluindo] = useState(false);
  // Trava síncrona: um segundo clique antes do re-render não manda outro pedido.
  const excluindoRef = useRef(false);
  // Guarda do foco na recarga: o botão do item que recebeu o foco ao fechar
  // uma ação, com a recarga dela talvez ainda no ar (o Excluir de uma exclusão
  // que falhou, ou o botão que abriu uma ação cancelada). A recarga pode tirar
  // o item da agenda (o 404, a exclusão que deu certo sem confirmar), e o botão
  // sai com ele. Arma ao fechar a ação; desarma no início de todo envio e ao
  // abrir qualquer modal, para não agir fora de hora. Mover o item no dia não
  // conta: o React devolve o foco ao elemento que o tinha, se segue na página.
  const focoNaRecargaRef = useRef<HTMLElement | null>(null);
  // Há modal aberto, para a guarda: lido no efeito dela, sem refazê-lo a cada
  // abrir e fechar. Este efeito vem antes, e já vale no mesmo commit.
  const modalAbertoRef = useRef(false);
  useEffect(() => {
    modalAbertoRef.current = criando || fluxo !== null;
  }, [criando, fluxo]);

  // Roda a cada mudança da lista ou do erro de recarga, seja da recarga da ação
  // ou de outra carga (troca de período, retry). Armada, confere uma vez e
  // desarma: só age se o botão saiu da página, o foco caiu no corpo dela e não
  // há modal aberto, a mesma regra do efeito acima. Então o foco vai para o
  // conteúdo; em qualquer outro caso, fica onde está. Se nenhuma das duas muda
  // (a recarga falha de novo com o mesmo texto), segue armada.
  useEffect(() => {
    const botao = focoNaRecargaRef.current;
    if (!botao) return;
    focoNaRecargaRef.current = null;
    if (botao.isConnected || modalAbertoRef.current) return;
    if (document.activeElement && document.activeElement !== document.body) return;
    (alvoDoFocoRef.current ?? tituloRef.current)?.focus();
  }, [compromissos.compromissos, compromissos.erroAoRecarregar]);

  function fecharNovo() {
    setCriando(false);
    botaoNovoRef.current?.focus();
  }

  // Todo envio (criar, editar, excluir) recarrega a agenda, até o que falha
  // (sem resposta, pode ter gravado): desde o início dele, a tentativa de antes
  // não trava nem anuncia mais, e o aviso de antes sai, para o novo ser lido.
  async function enviar<T>(envio: () => Promise<T>): Promise<T> {
    focoNaRecargaRef.current = null;
    marcarTentativa(null);
    setAviso(null);
    const resultado = await envio();
    // Aqui a recarga do envio já começou, e supera uma tentativa acionada
    // durante o envio (o botão do aviso segue alcançável atrás do modal).
    marcarTentativa(null);
    return resultado;
  }

  // A agenda se atualiza sozinha: o useCompromissos recarrega o período a cada gravação.
  function aoCriar(compromisso: Compromisso) {
    setAviso({ texto: `Compromisso "${compromisso.titulo}" criado para ${formatarDataIso(compromisso.data)}.` });
    fecharNovo();
  }

  const acoesDoCompromisso: AcoesDoCompromisso = {
    detalheAberto,
    alternarDetalhe: id => setDetalheAberto(aberto => (aberto === id ? null : id)),
    editar: (compromisso, abriu) => abrirFluxo({ acao: 'editar', compromisso, abriu }),
    excluir: (compromisso, abriu) => abrirFluxo({ acao: 'excluir', compromisso, abriu }),
  };

  function abrirFluxo(novo: FluxoDoCompromisso) {
    focoNaRecargaRef.current = null;
    setFluxo(novo);
  }

  // O botão que abriu a ação, se o item ainda está na agenda, com a guarda
  // armada para o caso de a recarga no ar tirá-lo; senão, o conteúdo, pelo
  // mesmo caminho do retry.
  function devolverFoco(abriu: HTMLElement) {
    if (abriu.isConnected) {
      abriu.focus();
      focoNaRecargaRef.current = abriu;
    } else {
      setFocarConteudo(n => n + 1);
    }
  }

  // Fechar sem gravar. O modal de editar já não fecha no meio do envio; a
  // confirmação de excluir, aqui.
  function fecharFluxo() {
    if (!fluxo || excluindoRef.current) return;
    setFluxo(null);
    devolverFoco(fluxo.abriu);
  }

  // Gravou: o form e o detalhe fecham. Na mesma data, o item fica onde está e o
  // foco volta ao "Ver dados" dele; remarcado, ele muda de dia, e o foco vai
  // para o conteúdo, como depois de excluir.
  function aoEditar(antes: Compromisso, depois: Compromisso) {
    setAviso({ texto: `Compromisso "${depois.titulo}" alterado. Ele está em ${formatarDataIso(depois.data)}.` });
    setFluxo(null);
    setDetalheAberto(null);
    const verDados = depois.data === antes.data ? document.getElementById(idDoVerDados(depois.id)) : null;
    if (!verDados) {
      setFocarConteudo(n => n + 1);
      return;
    }
    // Se a recarga mover o item no dia (outra hora), o React devolve o foco a ele.
    verDados.focus();
  }

  // Sem try/finally: o remover nunca rejeita, devolve o erro já traduzido.
  async function excluir() {
    if (!fluxo || excluindoRef.current) return;
    const { compromisso: c, abriu } = fluxo;
    excluindoRef.current = true;
    setExcluindo(true);
    const resultado = await enviar(() => compromissos.remover(c.id));
    excluindoRef.current = false;
    setExcluindo(false);
    setFluxo(null);
    // O erro vai para o aviso da página, que fica mesmo que a recarga tire o item.
    if (!resultado.ok) {
      setAviso({ texto: resultado.erro, erro: true });
      devolverFoco(abriu);
      return;
    }
    setDetalheAberto(null);
    setAviso({ texto: `Compromisso "${c.titulo}" excluído.` });
    setFocarConteudo(n => n + 1);
  }

  return (
    <Layout>
      <header className="page-header-actions">
        <div>
          <h2 ref={tituloRef} tabIndex={-1} className="page-title outline-none">Agenda</h2>
          <p className="page-subtitle">Prazos abertos e compromissos, por dia.</p>
        </div>
        <div className="flex flex-wrap items-baseline gap-4">
          {/* No celular, a barra de baixo leva à Agenda e não a Prazos: o caminho para lá é este.
              Na linha de base do texto do botão ao lado. */}
          <Link className="intimacao-link self-baseline!" to="/prazos">
            Ver todos os prazos
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
          <button
            ref={botaoNovoRef}
            type="button"
            className="btn-new-entity gap-2"
            onClick={() => {
              focoNaRecargaRef.current = null;
              setAviso(null);
              setCriando(true);
            }}
          >
            <Plus size={16} aria-hidden="true" />
            Novo Compromisso
          </button>
        </div>
      </header>

      {/* Sempre montado e visível ao leitor de tela, para anunciar quando o texto muda. */}
      <p className={aviso ? (aviso.erro ? 'alert-error' : 'agenda-aviso-marcado') : undefined} role="status">{aviso?.texto}</p>

      {criando && (
        <ModalDeCompromisso onSalvar={dados => enviar(() => compromissos.criar(dados))} onSalvo={aoCriar} onFechar={fecharNovo} />
      )}

      {/* No body, fora da agenda: o fixed do modal vale pela tela, e não pela
          caixa de um ancestral com transform, como a animação da agenda. */}
      {fluxo?.acao === 'editar' && createPortal(
        <ModalDeCompromisso
          key={fluxo.compromisso.id}
          compromisso={fluxo.compromisso}
          onSalvar={dados => enviar(() => compromissos.atualizar(fluxo.compromisso.id, dados))}
          onSalvo={depois => aoEditar(fluxo.compromisso, depois)}
          onFechar={fecharFluxo}
        />,
        document.body,
      )}
      {fluxo?.acao === 'excluir' && createPortal(
        <Modal isOpen onClose={fecharFluxo} title="Excluir Compromisso" size="sm">
          <ConfirmacaoDoPrazo
            pergunta={`Excluir o compromisso "${fluxo.compromisso.titulo}"?`}
            detalhe="Ele sai da agenda. Não dá para desfazer."
            rotuloConfirmar="Sim, excluir"
            rotuloEnviando="Excluindo…"
            perigo
            enviando={excluindo}
            erro={null}
            onCancelar={fecharFluxo}
            onConfirmar={excluir}
          />
        </Modal>,
        document.body,
      )}

      <div className="agenda-filtro" role="group" aria-label="Visão da agenda">
        {VISOES.map(v => (
          <button
            key={v.valor}
            type="button"
            className="agenda-filtro-opcao"
            aria-pressed={visao === v.valor}
            onClick={() => {
              if (v.valor === visao) return;
              marcarTentativa(null);
              setDetalheAberto(null);
              descartarDiaPedido();
              setVisao(v.valor);
            }}
          >
            {v.rotulo}
          </button>
        ))}
      </div>

      {/* A navegação fica montada durante a carga: o foco não sai do botão. */}
      {visao === 'mes' && (
        <div className="agenda-mes-navegacao">
          <button type="button" className="agenda-mes-botao" aria-label="Mês anterior" onClick={() => mudarMes(-1)}>
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <h3 className="agenda-mes-titulo" aria-live="polite">{rotuloDoMes(mes)}</h3>
          <button type="button" className="agenda-mes-botao" aria-label="Próximo mês" onClick={() => mudarMes(1)}>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* A recarga depois de gravar falhou: a agenda fica na tela, com o aviso
          de que pode estar desatualizada, como o "carregar mais" que falha. */}
      {!loading && !erro && compromissos.erroAoRecarregar && (
        <div className="alert-error justify-between flex-wrap">
          <span>{compromissos.erroAoRecarregar}</span>
          {/* aria-disabled em vez de disabled: o botão desabilitado perderia o foco. */}
          <button type="button" className="btn-repetir" onClick={repetirRecarga} aria-disabled={tentandoRecarga}>
            <RotateCw size={14} aria-hidden="true" />
            {tentandoRecarga ? 'Tentando…' : 'Tentar novamente'}
          </button>
        </div>
      )}
      <p className="sr-only" role="status">{anuncioDaRecarga}</p>

      {loading ? (
        <AgendaCarregando />
      ) : erro ? (
        <div className="alert-error justify-between flex-wrap" role="alert">
          <span>{erro}</span>
          <button type="button" className="btn-repetir" onClick={repetir}>
            <RotateCw size={14} aria-hidden="true" />
            Tentar novamente
          </button>
        </div>
      ) : (
        <>
          {!completo && (
            <p className="prazo-aviso mb-4">
              <Info size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
              <span>
                A agenda mostra os {POR_PAGINA_ABERTOS} prazos abertos que vencem primeiro. Há mais prazos abertos,
                com vencimento a partir de {formatarDataIso(prazos.fronteira ?? periodo.inicio)}.
              </span>
            </p>
          )}
          {visao === 'mes'
            ? <CalendarioDoMes key={`${mes}|${diaPedido ?? ''}`} diaInicial={diaPedido} acoes={acoesDoCompromisso} alvoDoFocoRef={alvoDoFocoRef} mes={mes} hoje={hoje} itens={itens} completo={completo} truncada={prazos.temMais} fronteira={prazos.fronteira} />
            : <ListaDosProximos acoes={acoesDoCompromisso} alvoDoFocoRef={alvoDoFocoRef} hoje={hoje} fim={periodo.fim} itens={itens} vencidos={vencidosEmAberto(prazos.prazos, hoje, prazos.temMais, prazos.fronteira)} completo={completo} />}
        </>
      )}
    </Layout>
  );
}

interface CalendarioDoMesProps {
  // O dia que já abre aberto, vindo da busca; null começa fechado.
  diaInicial: string | null;
  acoes: AcoesDoCompromisso;
  // O título do dia no peek aberto: recebe o foco quando a agenda se atualiza.
  alvoDoFocoRef: Ref<HTMLHeadingElement>;
  mes: string;
  hoje: string;
  // Só os do mês, já em ordem.
  itens: ItemDaAgenda[];
  completo: boolean;
  truncada: boolean;
  fronteira: string | null;
}

// A grade do mês, de domingo a sábado. Clicar num dia abre o peek dele logo
// abaixo da semana, com todos os itens, sem o limite da casa. Um peek por vez;
// começa fechado (ou no dia pedido pela busca), e trocar de mês o fecha (a
// grade remonta pela key do mês).
// O feriado nacional é atributo do dia: não conta como item.
function CalendarioDoMes({ diaInicial, acoes, alvoDoFocoRef, mes, hoje, itens, completo, truncada, fronteira }: CalendarioDoMesProps) {
  const idDoDia = useId();
  const idDoTitulo = `${idDoDia}-titulo`;
  const tabelaRef = useRef<HTMLTableElement>(null);
  const [escolhido, setEscolhido] = useState<string | null>(diaInicial);
  const porDia = itensPorDia(itens);

  // Muda a cada abertura: depois do render, o foco entra no título do peek, e
  // o leitor de tela lê a data.
  const [aberturas, setAberturas] = useState(0);
  useEffect(() => {
    if (aberturas) document.getElementById(idDoTitulo)?.focus();
  }, [aberturas, idDoTitulo]);

  // O dia aberto de novo fecha, e o foco fica na casa.
  function alternar(dia: string) {
    if (dia === escolhido) {
      setEscolhido(null);
      return;
    }
    setEscolhido(dia);
    setAberturas(n => n + 1);
  }

  // Esc ou o fechar: o foco volta para a casa do dia.
  function fechar() {
    if (!escolhido) return;
    const casa = tabelaRef.current?.querySelector<HTMLButtonElement>(`button[data-dia="${escolhido}"]`);
    setEscolhido(null);
    casa?.focus();
  }

  return (
    <div className="agenda-grupos">
      {itens.length === 0 && (
        <p className="agenda-grupo-vazio">
          {completo
            ? `Nenhum prazo aberto ou compromisso em ${rotuloDoMes(mes)}.`
            : `Nenhum compromisso em ${rotuloDoMes(mes)}, e ${PODE_HAVER_PRAZOS}.`}
        </p>
      )}

      <table ref={tabelaRef} className="agenda-mes">
        <caption className="sr-only">Calendário de {rotuloDoMes(mes)}</caption>
        <thead>
          <tr>
            {DIAS_DA_SEMANA_CURTOS.map(d => <th key={d} scope="col" className="agenda-mes-dia-da-semana">{d}</th>)}
          </tr>
        </thead>
        <tbody>
          {semanasDoMes(mes).map(semana => {
            const coluna = escolhido ? semana.indexOf(escolhido) : -1;
            return (
              <Fragment key={semana.find(Boolean)}>
                <tr>
                  {semana.map((dia, i) => {
                    if (!dia) return <td key={`vazio-${i}`} className="agenda-mes-casa-fora" />;
                    const doDiaNaGrade = porDia.get(dia) ?? [];
                    const prazosDoDiaCompletos = prazosCompletosAte(dia, truncada, fronteira);
                    const resto = doDiaNaGrade.length - MARCAS_POR_DIA;
                    const feriados = feriadosDoDia(dia);
                    const aberto = dia === escolhido;
                    return (
                      <td key={dia} className="agenda-mes-casa">
                        <button
                          type="button"
                          className="agenda-dia"
                          data-dia={dia}
                          aria-expanded={aberto}
                          aria-controls={aberto ? idDoDia : undefined}
                          aria-current={dia === hoje ? 'date' : undefined}
                          aria-label={`${rotuloDoDia(dia)}${feriados.map(f => `, ${rotuloNaCasa(f)}`).join('')}, ${resumoDoDia(doDiaNaGrade, prazosDoDiaCompletos)}`}
                          onClick={() => alternar(dia)}
                          onKeyDown={e => { if (e.key === 'Escape' && aberto) fechar(); }}
                        >
                          <span className="agenda-dia-topo">
                            <span className="agenda-dia-numero">{Number(dia.slice(8))}</span>
                            {feriados.length > 0 && <span className={`agenda-dia-feriado-marca ${classeDoFeriado(feriados)}`} aria-hidden="true" />}
                          </span>
                          <span className="agenda-dia-marcas" aria-hidden="true">
                            {doDiaNaGrade.slice(0, MARCAS_POR_DIA).map(item => (
                              <span key={item.chave} className={`agenda-marca ${classeDaMarca(item)}`}>
                                <span className="agenda-marca-texto">{item.hora ? `${item.hora} ` : ''}{item.titulo}</span>
                              </span>
                            ))}
                            {resto > 0 && <span className="agenda-dia-resto">+{resto}<span className="hidden sm:inline"> mais</span></span>}
                          </span>
                          {/* Com itens, o conteúdo tem a casa e o feriado fica só na marca. */}
                          {doDiaNaGrade.length === 0 && feriados.map(f => (
                            <span key={f.nome} className={`agenda-dia-feriado agenda-dia-feriado-${f.tipo}`} aria-hidden="true">
                              <span className="agenda-dia-feriado-tipo">{ROTULO_DO_TIPO_DE_FERIADO[f.tipo]}</span>
                              <span className="truncate">{f.nome}</span>
                            </span>
                          ))}
                        </button>
                      </td>
                    );
                  })}
                </tr>
                {escolhido && coluna >= 0 && (
                  <tr className="agenda-peek-linha">
                    <td colSpan={7}>
                      <PeekDoDia
                        id={idDoDia}
                        idDoTitulo={idDoTitulo}
                        alvoDoFocoRef={alvoDoFocoRef}
                        dia={escolhido}
                        coluna={coluna}
                        itens={porDia.get(escolhido) ?? []}
                        completo={prazosCompletosAte(escolhido, truncada, fronteira)}
                        hoje={hoje}
                        acoes={acoes}
                        onFechar={fechar}
                      />
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

interface PeekDoDiaProps {
  id: string;
  idDoTitulo: string;
  alvoDoFocoRef: Ref<HTMLHeadingElement>;
  dia: string;
  // A coluna da casa, de 0 a 6, para a seta apontar para ela.
  coluna: number;
  itens: ItemDaAgenda[];
  completo: boolean;
  hoje: string;
  acoes: AcoesDoCompromisso;
  onFechar: () => void;
}

// O peek de um dia: a data, o feriado quando há, e os itens na ordem da agenda,
// cada um com o caminho que já tem (o prazo leva à origem, o compromisso abre o
// detalhe). Esc fecha.
function PeekDoDia({ id, idDoTitulo, alvoDoFocoRef, dia, coluna, itens, completo, hoje, acoes, onFechar }: PeekDoDiaProps) {
  const feriados = feriadosDoDia(dia);
  return (
    <section
      id={id}
      className="agenda-peek"
      aria-labelledby={idDoTitulo}
      style={{ '--agenda-peek-coluna': coluna } as CSSProperties}
      onKeyDown={e => { if (e.key === 'Escape') onFechar(); }}
    >
      <div className="agenda-peek-cabecalho">
        <h3 id={idDoTitulo} ref={alvoDoFocoRef} tabIndex={-1} className="agenda-dia-titulo">{rotuloDoDia(dia)}</h3>
        <button type="button" className="agenda-peek-fechar" aria-label="Fechar o dia" onClick={onFechar}>
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      {feriados.length > 0 && (
        <div className="agenda-peek-feriados">
          {feriados.map(f => (
            <p key={f.nome} className={`agenda-peek-feriado agenda-peek-feriado-${f.tipo}`}>
              <Flag size={14} aria-hidden="true" />
              {rotuloDoFeriado(f)}
            </p>
          ))}
        </div>
      )}
      {itens.length > 0 ? (
        <ul className="agenda-lista">
          {itens.map(item => <ItemDaAgendaNaLista key={item.chave} item={item} hoje={hoje} acoes={acoes} />)}
        </ul>
      ) : (
        <p className="agenda-grupo-vazio">
          {completo ? 'Nenhum prazo aberto ou compromisso neste dia.' : `Nenhum compromisso neste dia, e ${PODE_HAVER_PRAZOS}.`}
        </p>
      )}
    </section>
  );
}

// "feriado: Natal", "ponto facultativo: Carnaval", no rótulo da casa.
function rotuloNaCasa(feriado: Feriado): string {
  return `${ROTULO_DO_TIPO_DE_FERIADO[feriado.tipo].toLowerCase()}: ${feriado.nome}`;
}

// A marca da casa é de feriado se algum do dia é; só ponto facultativo, a outra.
function classeDoFeriado(feriados: Feriado[]): string {
  return feriados.some(f => f.tipo === 'feriado') ? 'agenda-dia-feriado-marca-feriado' : 'agenda-dia-feriado-marca-facultativo';
}

// Prazo vencido ou de hoje em alerta; os outros prazos e os compromissos, cada um na sua cor.
function classeDaMarca(item: ItemDaAgenda): string {
  if (item.tipo === 'compromisso') return 'agenda-marca-compromisso';
  return item.urgencia === 'vencidos' || item.urgencia === 'hoje' ? 'agenda-marca-prazo-urgente' : 'agenda-marca-prazo';
}

interface ListaDosProximosProps {
  acoes: AcoesDoCompromisso;
  // O título do primeiro grupo: recebe o foco quando a agenda se atualiza. Com
  // a lista vazia não há grupo, e o foco vai para o título da página.
  alvoDoFocoRef: Ref<HTMLHeadingElement>;
  hoje: string;
  fim: string;
  itens: ItemDaAgenda[];
  // Prazos abertos que venceram antes de hoje: ficam fora do período da lista,
  // mas não podem sumir dela.
  vencidos: VencidosEmAberto;
  completo: boolean;
}

// Os vencidos em aberto no topo, quando há; depois os itens de hoje até o fim
// da lista, por dia, em ordem cronológica.
function ListaDosProximos({ acoes, alvoDoFocoRef, hoje, fim, itens, vencidos, completo }: ListaDosProximosProps) {
  const idVencidos = useId();
  return (
    <div className="agenda-grupos">
      {vencidos.itens.length > 0 && (
        <section className="agenda-grupo agenda-grupo-vencidos agenda-grupo-alerta" aria-labelledby={idVencidos}>
          {/* A contagem da página Prazos: "N+" quando a lista veio cortada. */}
          <h3 id={idVencidos} ref={alvoDoFocoRef} tabIndex={-1} className="agenda-grupo-titulo">
            Vencidos em aberto
            <span className="agenda-grupo-contagem" aria-hidden="true">{vencidos.contagem.visivel}</span>
            <span className="sr-only">, {vencidos.contagem.leitor}</span>
          </h3>
          {!vencidos.completo && (
            <p className="prazo-aviso">
              <Info size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
              <span>{VENCIDOS_ALEM_DO_CORTE}</span>
            </p>
          )}
          <ul className="agenda-lista">
            {vencidos.itens.map(item => <ItemDaAgendaNaLista key={item.chave} item={item} hoje={hoje} acoes={acoes} />)}
          </ul>
        </section>
      )}
      {itens.length === 0 ? (
        <section className="intimacoes-lista">
          <EmptyState
            icon={CalendarDays}
            title={`Nada nos próximos ${DIAS_DA_LISTA} dias`}
            description={completo
              ? `Nenhum prazo aberto ou compromisso de hoje até ${formatarDataIso(fim)}.`
              : `Nenhum compromisso de hoje até ${formatarDataIso(fim)}, e ${PODE_HAVER_PRAZOS}.`}
          />
        </section>
      ) : (
        [...itensPorDia(itens)].map(([dia, doDia], i) => (
          <section key={dia} className="agenda-grupo" aria-labelledby={`dia-${dia}`}>
            <h3
              id={`dia-${dia}`}
              ref={i === 0 && vencidos.itens.length === 0 ? alvoDoFocoRef : undefined}
              tabIndex={-1}
              className="agenda-dia-titulo"
            >
              {dia === hoje ? `Hoje, ${rotuloDoDia(dia)}` : rotuloDoDia(dia)}
            </h3>
            <ul className="agenda-lista">
              {doDia.map(item => <ItemDaAgendaNaLista key={item.chave} item={item} hoje={hoje} acoes={acoes} />)}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}

function AgendaCarregando() {
  return (
    <section className="intimacoes-lista" aria-busy="true">
      <p className="sr-only" role="status">Carregando a agenda</p>
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="flex flex-col gap-2 p-4" aria-hidden="true">
          <div className="skeleton h-5 w-32" />
          <div className="skeleton h-3.5 w-1/3" />
        </div>
      ))}
    </section>
  );
}

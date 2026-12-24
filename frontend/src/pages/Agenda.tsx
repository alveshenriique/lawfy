import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, ChevronLeft, ChevronRight, Info, RotateCw } from 'lucide-react';
import { Layout } from '../components/layout/Layout';
import { EmptyState } from '../components/ui/EmptyState';
import { ItemDaAgendaNaLista } from '../components/ui/ItemDaAgendaNaLista';
import { useCompromissos } from '../hooks/useCompromissos';
import { POR_PAGINA_ABERTOS, usePrazos } from '../hooks/usePrazos';
import {
  DIAS_DA_LISTA, DIAS_DA_SEMANA_CURTOS, itensDaAgenda, itensNoPeriodo, itensPorDia, mesDe, PODE_HAVER_PRAZOS, periodoDaLista,
  periodoDoMes, prazosCompletosAte, resumoDoDia, rotuloDoDia, rotuloDoMes, semanasDoMes, somarMeses, vencidosEmAberto,
  VENCIDOS_ALEM_DO_CORTE, type ItemDaAgenda, type VencidosEmAberto,
} from '../utils/calendario';
import { formatarDataIso, hojeEmSaoPaulo } from '../utils/formatters';

type Visao = 'mes' | 'lista';

const VISOES: { valor: Visao; rotulo: string }[] = [
  { valor: 'mes', rotulo: 'Mês' },
  { valor: 'lista', rotulo: `Próximos ${DIAS_DA_LISTA} dias` },
];

// Marcas visíveis por casa do calendário; o resto vira "+N".
const MARCAS_POR_DIA = 3;

// Agenda, só leitura: prazos abertos e compromissos juntos, num calendário de
// mês ou numa lista dos próximos dias. O hoje é o de São Paulo.
export function Agenda() {
  const hoje = hojeEmSaoPaulo();
  const [visao, setVisao] = useState<Visao>('mes');
  const [mes, setMes] = useState(() => mesDe(hoje));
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

  return (
    <Layout>
      <header className="page-header-actions">
        <div>
          <h2 className="page-title">Agenda</h2>
          <p className="page-subtitle">Prazos abertos e compromissos, por dia.</p>
        </div>
        {/* No celular, a barra de baixo leva à Agenda e não a Prazos: o caminho para lá é este. */}
        <Link className="intimacao-link" to="/prazos">
          Ver todos os prazos
          <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </header>

      <div className="agenda-filtro" role="group" aria-label="Visão da agenda">
        {VISOES.map(v => (
          <button
            key={v.valor}
            type="button"
            className="agenda-filtro-opcao"
            aria-pressed={visao === v.valor}
            onClick={() => setVisao(v.valor)}
          >
            {v.rotulo}
          </button>
        ))}
      </div>

      {/* A navegação fica montada durante a carga: o foco não sai do botão. */}
      {visao === 'mes' && (
        <div className="agenda-mes-navegacao">
          <button type="button" className="agenda-mes-botao" aria-label="Mês anterior" onClick={() => setMes(m => somarMeses(m, -1))}>
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <h3 className="agenda-mes-titulo" aria-live="polite">{rotuloDoMes(mes)}</h3>
          <button type="button" className="agenda-mes-botao" aria-label="Próximo mês" onClick={() => setMes(m => somarMeses(m, 1))}>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
      )}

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
            ? <CalendarioDoMes key={mes} mes={mes} hoje={hoje} itens={itens} completo={completo} truncada={prazos.temMais} fronteira={prazos.fronteira} />
            : <ListaDosProximos hoje={hoje} fim={periodo.fim} itens={itens} vencidos={vencidosEmAberto(prazos.prazos, hoje, prazos.temMais, prazos.fronteira)} completo={completo} />}
        </>
      )}
    </Layout>
  );
}

interface CalendarioDoMesProps {
  mes: string;
  hoje: string;
  // Só os do mês, já em ordem.
  itens: ItemDaAgenda[];
  completo: boolean;
  truncada: boolean;
  fronteira: string | null;
}

// A grade do mês, de domingo a sábado, e abaixo os itens do dia escolhido.
// Começa no hoje, quando o mês é o atual, ou no dia 1.
function CalendarioDoMes({ mes, hoje, itens, completo, truncada, fronteira }: CalendarioDoMesProps) {
  const idDoDia = useId();
  const [escolhido, setEscolhido] = useState(() => (mesDe(hoje) === mes ? hoje : periodoDoMes(mes).inicio));
  const porDia = itensPorDia(itens);
  const doDia = porDia.get(escolhido) ?? [];
  const diaCompleto = prazosCompletosAte(escolhido, truncada, fronteira);

  return (
    <div className="agenda-grupos">
      {itens.length === 0 && (
        <p className="agenda-grupo-vazio">
          {completo
            ? `Nenhum prazo aberto ou compromisso em ${rotuloDoMes(mes)}.`
            : `Nenhum compromisso em ${rotuloDoMes(mes)}, e ${PODE_HAVER_PRAZOS}.`}
        </p>
      )}

      <table className="agenda-mes">
        <caption className="sr-only">Calendário de {rotuloDoMes(mes)}</caption>
        <thead>
          <tr>
            {DIAS_DA_SEMANA_CURTOS.map(d => <th key={d} scope="col" className="agenda-mes-dia-da-semana">{d}</th>)}
          </tr>
        </thead>
        <tbody>
          {semanasDoMes(mes).map(semana => (
            <tr key={semana.find(Boolean)}>
              {semana.map((dia, i) => {
                if (!dia) return <td key={`vazio-${i}`} className="agenda-mes-casa-fora" />;
                const doDiaNaGrade = porDia.get(dia) ?? [];
                const prazosDoDiaCompletos = prazosCompletosAte(dia, truncada, fronteira);
                const resto = doDiaNaGrade.length - MARCAS_POR_DIA;
                return (
                  <td key={dia} className="agenda-mes-casa">
                    <button
                      type="button"
                      className="agenda-dia"
                      aria-pressed={dia === escolhido}
                      aria-current={dia === hoje ? 'date' : undefined}
                      aria-controls={idDoDia}
                      aria-label={`${rotuloDoDia(dia)}, ${resumoDoDia(doDiaNaGrade, prazosDoDiaCompletos)}`}
                      onClick={() => setEscolhido(dia)}
                    >
                      <span className="agenda-dia-numero">{Number(dia.slice(8))}</span>
                      <span className="agenda-dia-marcas" aria-hidden="true">
                        {doDiaNaGrade.slice(0, MARCAS_POR_DIA).map(item => (
                          <span key={item.chave} className={`agenda-marca ${classeDaMarca(item)}`}>
                            <span className="agenda-marca-texto">{item.hora ? `${item.hora} ` : ''}{item.titulo}</span>
                          </span>
                        ))}
                        {resto > 0 && <span className="agenda-dia-resto">+{resto}</span>}
                      </span>
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      <section id={idDoDia} className="agenda-grupo" aria-labelledby={`${idDoDia}-titulo`}>
        <h3 id={`${idDoDia}-titulo`} className="agenda-dia-titulo">{rotuloDoDia(escolhido)}</h3>
        {doDia.length > 0 ? (
          <ul className="agenda-lista">
            {doDia.map(item => <ItemDaAgendaNaLista key={item.chave} item={item} hoje={hoje} />)}
          </ul>
        ) : (
          <p className="agenda-grupo-vazio">
            {diaCompleto ? 'Nenhum prazo aberto ou compromisso neste dia.' : `Nenhum compromisso neste dia, e ${PODE_HAVER_PRAZOS}.`}
          </p>
        )}
      </section>
    </div>
  );
}

// Prazo vencido ou de hoje em alerta; os outros prazos e os compromissos, cada um na sua cor.
function classeDaMarca(item: ItemDaAgenda): string {
  if (item.tipo === 'compromisso') return 'agenda-marca-compromisso';
  return item.urgencia === 'vencidos' || item.urgencia === 'hoje' ? 'agenda-marca-prazo-urgente' : 'agenda-marca-prazo';
}

interface ListaDosProximosProps {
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
function ListaDosProximos({ hoje, fim, itens, vencidos, completo }: ListaDosProximosProps) {
  const idVencidos = useId();
  return (
    <div className="agenda-grupos">
      {vencidos.itens.length > 0 && (
        <section className="agenda-grupo agenda-grupo-vencidos agenda-grupo-alerta" aria-labelledby={idVencidos}>
          {/* A contagem da página Prazos: "N+" quando a lista veio cortada. */}
          <h3 id={idVencidos} className="agenda-grupo-titulo">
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
            {vencidos.itens.map(item => <ItemDaAgendaNaLista key={item.chave} item={item} hoje={hoje} />)}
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
        [...itensPorDia(itens)].map(([dia, doDia]) => (
          <section key={dia} className="agenda-grupo" aria-labelledby={`dia-${dia}`}>
            <h3 id={`dia-${dia}`} className="agenda-dia-titulo">
              {dia === hoje ? `Hoje, ${rotuloDoDia(dia)}` : rotuloDoDia(dia)}
            </h3>
            <ul className="agenda-lista">
              {doDia.map(item => <ItemDaAgendaNaLista key={item.chave} item={item} hoje={hoje} />)}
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

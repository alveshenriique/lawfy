import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { CalendarClock, Info, RotateCw } from 'lucide-react';
import { Layout } from '../components/layout/Layout';
import { EmptyState } from '../components/ui/EmptyState';
import { PrazoDaAgendaItem, type Conclusao } from '../components/ui/PrazoDaAgendaItem';
import { POR_PAGINA_ABERTOS, usePrazos } from '../hooks/usePrazos';
import type { PrazoDaAgenda, PrazoDaIntimacao, StatusPrazo } from '../types/intimacao';
import { agruparPorUrgencia, contagemDoGrupo, urgenciaDoPrazo, type GrupoDeUrgencia, type Urgencia } from '../utils/agenda';
import { formatarDataIso, hojeEmSaoPaulo } from '../utils/formatters';

const FILTROS: { valor: StatusPrazo; rotulo: string; subtitulo: string; vazio: { titulo: string; descricao: string } }[] = [
  {
    valor: 'aberto',
    rotulo: 'Abertos',
    subtitulo: 'Agenda dos prazos abertos nas suas intimações.',
    vazio: {
      titulo: 'Nenhum prazo aberto',
      descricao: 'Os prazos que você abrir nas intimações aparecem aqui, por ordem de vencimento.',
    },
  },
  {
    valor: 'cumprido',
    rotulo: 'Cumpridos',
    subtitulo: 'Prazos que você marcou como cumpridos.',
    vazio: { titulo: 'Nenhum prazo cumprido', descricao: 'Os prazos que você marcar como cumpridos ficam aqui.' },
  },
  {
    valor: 'perdido',
    rotulo: 'Perdidos',
    subtitulo: 'Prazos que você marcou como perdidos.',
    vazio: { titulo: 'Nenhum prazo perdido', descricao: 'Os prazos que você marcar como perdidos ficam aqui.' },
  },
];

// Agenda de prazos: os abertos agrupados por urgência, com o hoje de São
// Paulo, e os concluídos atrás do filtro de situação.
export function Prazos() {
  const [filtro, setFiltro] = useState<StatusPrazo>('aberto');

  return (
    <Layout className="botoes-neutros-realcados">
      <header className="page-header-actions">
        <div>
          <h2 className="page-title">Prazos</h2>
          <p className="page-subtitle">{FILTROS.find(f => f.valor === filtro)!.subtitulo}</p>
        </div>
      </header>

      <div className="agenda-filtro" role="group" aria-label="Situação dos prazos">
        {FILTROS.map(f => (
          <button
            key={f.valor}
            type="button"
            className="agenda-filtro-opcao"
            aria-pressed={filtro === f.valor}
            onClick={() => setFiltro(f.valor)}
          >
            {f.rotulo}
          </button>
        ))}
      </div>

      {/* A key remonta a agenda a cada filtro: começa carregando, sem a lista do anterior. */}
      <AgendaDoFiltro key={filtro} filtro={filtro} />
    </Layout>
  );
}

function AgendaDoFiltro({ filtro }: { filtro: StatusPrazo }) {
  const {
    prazos, loading, carregandoMais, temMais, fronteira, error, erroAoCarregarMais, ultimaCarga, refresh, carregarMais,
    atualizarPrazo, removerPrazo,
  } = usePrazos(filtro);
  const hoje = hojeEmSaoPaulo();
  const filtroAtual = FILTROS.find(f => f.valor === filtro)!;
  // Último prazo marcado, editado ou excluído: o aviso sai no status, e o foco
  // vai para o título do grupo `urgencia`, quando há. `vez` refaz o foco a cada mudança.
  const [marcado, setMarcado] = useState<{ texto: string; urgencia: Urgencia | null; vez: number } | null>(null);

  function aoMarcar(atualizado: PrazoDaIntimacao, conclusao: Conclusao) {
    atualizarPrazo(atualizado);
    setMarcado(anterior => ({
      texto: `Prazo de ${formatarDataIso(atualizado.data_fim)} marcado como ${conclusao}. Ele está agora em ${conclusao === 'cumprido' ? 'Cumpridos' : 'Perdidos'}.`,
      urgencia: urgenciaDoPrazo(atualizado.data_fim, hoje),
      vez: (anterior?.vez ?? 0) + 1,
    }));
  }

  // Editado: se o novo vencimento muda o grupo, o item remonta no outro e
  // perde o foco, que vai para o título desse grupo; senão, o foco fica no item.
  function aoEditar(anterior: PrazoDaAgenda, atualizado: PrazoDaIntimacao) {
    atualizarPrazo(atualizado);
    const urgencia = urgenciaDoPrazo(atualizado.data_fim, hoje);
    const mudouDeGrupo = filtro === 'aberto' && urgencia !== urgenciaDoPrazo(anterior.data_fim, hoje);
    setMarcado(atual => ({
      texto: `Prazo atualizado: vence em ${formatarDataIso(atualizado.data_fim)}.`,
      urgencia: mudouDeGrupo ? urgencia : null,
      vez: (atual?.vez ?? 0) + 1,
    }));
  }

  // Excluído: como ao marcar, o foco vai para o título do grupo de onde o prazo saiu.
  function aoRemover(removido: PrazoDaAgenda) {
    removerPrazo(removido.id);
    setMarcado(atual => ({
      texto: `Prazo de ${formatarDataIso(removido.data_fim)} excluído.`,
      urgencia: filtro === 'aberto' ? urgenciaDoPrazo(removido.data_fim, hoje) : null,
      vez: (atual?.vez ?? 0) + 1,
    }));
  }

  // Anúncio do "carregar mais" para leitor de tela, como na caixa de intimações.
  let anuncio = '';
  if (carregandoMais) anuncio = 'Carregando mais prazos';
  else if (erroAoCarregarMais) anuncio = erroAoCarregarMais;
  else if (ultimaCarga) {
    const n = ultimaCarga.novos;
    anuncio = `${n} ${n === 1 ? 'prazo carregado' : 'prazos carregados'}.${temMais ? '' : ' Fim da lista.'}`;
  }

  const item = (prazo: PrazoDaAgenda) => (
    <PrazoDaAgendaItem
      key={prazo.id}
      prazo={prazo}
      hoje={hoje}
      focarAoMontar={prazo.id === ultimaCarga?.primeiroNovo}
      onAtualizado={aoMarcar}
      onEditado={aoEditar}
      onRemovido={aoRemover}
    />
  );

  return (
    <>
      {/* Sempre montado e visível ao leitor de tela, para anunciar quando o texto muda. */}
      <p className={marcado ? 'agenda-aviso-marcado' : undefined} role="status">{marcado?.texto}</p>

      {loading ? (
        <ListaCarregando />
      ) : error ? (
        <div className="alert-error justify-between flex-wrap" role="alert">
          <span>{error}</span>
          <button type="button" className="btn-repetir" onClick={refresh}>
            <RotateCw size={14} aria-hidden="true" />
            Tentar novamente
          </button>
        </div>
      ) : prazos.length === 0 ? (
        <section className="intimacoes-lista">
          <EmptyState icon={CalendarClock} title={filtroAtual.vazio.titulo} description={filtroAtual.vazio.descricao} />
        </section>
      ) : (
        <>
          {filtro === 'aberto' ? (
            <>
              {temMais && (
                <p className="prazo-aviso mb-4">
                  <Info size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
                  <span>
                    A agenda mostra os {POR_PAGINA_ABERTOS} prazos abertos que vencem primeiro. Há mais
                    prazos abertos, com vencimento no mesmo dia do último mostrado ou depois.
                  </span>
                </p>
              )}
              <div className="agenda-grupos">
                {agruparPorUrgencia(prazos, hoje, temMais, fronteira).map(grupo => (
                  <GrupoDaAgenda
                    key={grupo.urgencia}
                    grupo={grupo}
                    focarTitulo={marcado?.urgencia === grupo.urgencia ? marcado.vez : null}
                  >
                    {grupo.prazos.map(item)}
                  </GrupoDaAgenda>
                ))}
              </div>
            </>
          ) : (
            <div className="agenda-grupos">
              <ul className="agenda-lista" aria-label={`Prazos ${filtroAtual.rotulo.toLowerCase()}`}>
                {prazos.map(item)}
              </ul>
            </div>
          )}

          {/* Só os concluídos paginam; os abertos vêm de uma vez. */}
          {filtro !== 'aberto' && <div className="intimacoes-rodape">
            {erroAoCarregarMais && (
              <div className="alert-error justify-between flex-wrap w-full mb-0">
                <span>{erroAoCarregarMais}</span>
                {/* Monta no lugar do "Carregar mais", que sai da tela: o foco vem para cá. */}
                <button
                  type="button"
                  className="btn-repetir"
                  onClick={carregarMais}
                  aria-disabled={carregandoMais}
                  autoFocus
                >
                  <RotateCw size={14} aria-hidden="true" />
                  {carregandoMais ? 'Tentando…' : 'Tentar novamente'}
                </button>
              </div>
            )}
            {temMais && !erroAoCarregarMais && (
              // aria-disabled em vez de disabled: o botão desabilitado perderia o foco.
              <button
                type="button"
                className="btn-base btn-secondary btn-carregar-mais"
                onClick={carregarMais}
                aria-disabled={carregandoMais}
              >
                {carregandoMais ? 'Carregando…' : 'Carregar mais'}
              </button>
            )}
            {ultimaCarga && !temMais && <p className="intimacoes-fim">Fim da lista.</p>}
            <p className="sr-only" role="status">{anuncio}</p>
          </div>}
        </>
      )}
    </>
  );
}

interface GrupoDaAgendaProps {
  grupo: GrupoDeUrgencia;
  // Muda a cada prazo marcado neste grupo: o título recebe o foco, porque o
  // item que tinha o foco saiu da lista.
  focarTitulo: number | null;
  children: ReactNode;
}

// Um grupo de urgência com a contagem, exata ou com "+" quando a lista veio
// truncada; vazio, diz que não há prazo só quando o grupo está completo.
function GrupoDaAgenda({ grupo, focarTitulo, children }: GrupoDaAgendaProps) {
  const idTitulo = useId();
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const n = grupo.prazos.length;
  const contagem = contagemDoGrupo(grupo);

  useEffect(() => {
    if (focarTitulo) tituloRef.current?.focus();
  }, [focarTitulo]);

  // O alerta só salta quando há prazo vencido; o grupo vazio fica neutro.
  const alerta = grupo.urgencia === 'vencidos' && n > 0;
  return (
    <section
      className={`agenda-grupo agenda-grupo-${grupo.urgencia} ${alerta ? 'agenda-grupo-alerta' : ''}`}
      aria-labelledby={idTitulo}
    >
      <h3 id={idTitulo} ref={tituloRef} tabIndex={-1} className="agenda-grupo-titulo">
        {grupo.titulo}
        <span className="agenda-grupo-contagem" aria-hidden="true">{contagem.visivel}</span>
        <span className="sr-only">, {contagem.leitor}</span>
      </h3>
      {n > 0 ? (
        <ul className="agenda-lista">{children}</ul>
      ) : (
        <p className="agenda-grupo-vazio">{grupo.vazio}</p>
      )}
    </section>
  );
}

const LARGURAS = [['w-32', 'w-1/3', 'w-2/5'], ['w-28', 'w-1/4', 'w-1/3'], ['w-36', 'w-2/5', 'w-1/4']];

function ListaCarregando() {
  return (
    <section className="intimacoes-lista" aria-busy="true">
      <p className="sr-only" role="status">Carregando prazos</p>
      {Array.from({ length: 4 }).map((_, i) => {
        const [vencimento, detalhe, processo] = LARGURAS[i % LARGURAS.length];
        return (
          <div key={i} className="flex flex-col gap-2 p-4" aria-hidden="true">
            <div className={`skeleton h-5 ${vencimento}`} />
            <div className={`skeleton h-3.5 ${detalhe}`} />
            <div className={`skeleton h-3.5 ${processo}`} />
          </div>
        );
      })}
    </section>
  );
}

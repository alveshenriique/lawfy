import { useId } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, RotateCw } from 'lucide-react';
import { agendaNoDia, type CasaDoMes, type ItensDeHoje } from '../../utils/agendaNoDashboard';
import { DIAS_DA_SEMANA_CURTOS, nomeDoMes, PODE_HAVER_PRAZOS, rotuloDoMes, type ItemDaAgenda } from '../../utils/calendario';
import { ROTULO_DO_TIPO } from '../../utils/compromisso';

// Painel "Agenda" do dashboard: o mês de hoje em miniatura, com os dias que
// têm prazo ou compromisso, e os itens de hoje. As duas partes vêm das mesmas
// fontes (prazos abertos e compromissos do mês): carregam e falham juntas, com
// um aviso só. As contas vêm de utils/agendaNoDashboard; aqui só se desenha.

interface Props {
  mes: string;
  hoje: string;
  // Nulos enquanto carrega ou depois de um erro.
  casas: (CasaDoMes | null)[][] | null;
  deHoje: ItensDeHoje | null;
  // Falso quando a lista de prazos veio cortada antes do fim do mês, ou de hoje.
  mesCompleto: boolean;
  hojeCompleto: boolean;
  loading: boolean;
  error: string | null;
  onTentarDeNovo: () => void;
}

const maiuscula = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1);

function MiniCalendario({ mes, casas, completo }: { mes: string; casas: (CasaDoMes | null)[][]; completo: boolean }) {
  const vazio = casas.every(semana => semana.every(casa => !casa || casa.prazos + casa.compromissos === 0));
  // A legenda só fala do que o mês tem.
  const tiposDeFeriado = new Set(casas.flat().flatMap(casa => casa?.feriados.map(f => f.tipo) ?? []));
  return (
    <div className="mini-cal">
      <p className="mini-cal-titulo">{maiuscula(rotuloDoMes(mes))}</p>
      <table className="mini-cal-grade">
        <caption className="sr-only">Calendário de {rotuloDoMes(mes)}</caption>
        <thead>
          <tr>
            {DIAS_DA_SEMANA_CURTOS.map(d => (
              <th key={d} scope="col" className="mini-cal-dia-da-semana">
                <span aria-hidden="true">{d.charAt(0)}</span>
                <span className="sr-only">{d}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {casas.map(semana => (
            <tr key={semana.find(Boolean)!.dia}>
              {semana.map((casa, i) => casa === null ? <td key={`vazio-${i}`} /> : (
                <td key={casa.dia}>
                  <Link
                    className="mini-cal-dia"
                    to={agendaNoDia(casa.dia)}
                    aria-label={casa.rotulo}
                    aria-current={casa.hoje ? 'date' : undefined}
                  >
                    <span className="mini-cal-numero">
                      {casa.numero}
                      {casa.feriados.length > 0 && (
                        <span
                          className={`mini-cal-feriado ${casa.feriados.some(f => f.tipo === 'feriado') ? 'mini-cal-feriado-feriado' : 'mini-cal-feriado-facultativo'}`}
                          aria-hidden="true"
                        />
                      )}
                    </span>
                    <span className="mini-cal-marcas" aria-hidden="true">
                      {casa.prazos > 0 && <span className={`mini-cal-marca ${casa.prazoUrgente ? 'mini-cal-marca-prazo-urgente' : 'mini-cal-marca-prazo'}`} />}
                      {casa.compromissos > 0 && <span className="mini-cal-marca mini-cal-marca-compromisso" />}
                    </span>
                  </Link>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mini-cal-legenda" aria-hidden="true">
        <span>
          <span className="mini-cal-marca mini-cal-marca-prazo-urgente" />
          <span className="mini-cal-marca mini-cal-marca-prazo" />
          {' '}Prazo (vencido ou de hoje em vermelho)
        </span>
        <span><span className="mini-cal-marca mini-cal-marca-compromisso" /> Compromisso</span>
        {tiposDeFeriado.has('feriado') && (
          <span><span className="mini-cal-feriado-legenda mini-cal-feriado-feriado" /> Feriado</span>
        )}
        {tiposDeFeriado.has('facultativo') && (
          <span><span className="mini-cal-feriado-legenda mini-cal-feriado-facultativo" /> Ponto facultativo</span>
        )}
      </p>
      {vazio && (
        <p className="dashboard-panel-empty">
          {completo
            ? `Nenhum prazo aberto ou compromisso em ${nomeDoMes(mes)}.`
            : `Nenhum compromisso em ${nomeDoMes(mes)}, e ${PODE_HAVER_PRAZOS}.`}
        </p>
      )}
      {!vazio && !completo && <p className="mini-cal-ressalva">{maiuscula(PODE_HAVER_PRAZOS)}.</p>}
    </div>
  );
}

function ItemDeHoje({ item, hoje }: { item: ItemDaAgenda; hoje: string }) {
  // O prazo daqui vence hoje: a seção já diz, sem a etiqueta "Vence hoje".
  if (item.tipo === 'prazo') {
    const cliente = item.prazo.intimacao?.processos?.clientes?.nome;
    return (
      <li>
        <Link className="agenda-hoje-item" to={item.destino}>
          <span className="agenda-hoje-hora" />
          <div className="dashboard-list-info">
            <p className="dashboard-list-title">{item.titulo}</p>
            <p className="dashboard-list-sub">{['Prazo', cliente].filter(Boolean).join(' · ')}</p>
          </div>
        </Link>
      </li>
    );
  }
  const { compromisso } = item;
  const detalhe = [
    ROTULO_DO_TIPO[compromisso.tipo],
    compromisso.horaFim ? `${compromisso.horaInicio ? 'até' : 'Até'} ${compromisso.horaFim}` : null,
    compromisso.local,
  ].filter(Boolean).join(' · ');
  return (
    <li>
      <Link className="agenda-hoje-item" to={agendaNoDia(hoje)}>
        <span className="agenda-hoje-hora">{compromisso.horaInicio}</span>
        <div className="dashboard-list-info">
          <p className="dashboard-list-title">{item.titulo}</p>
          <p className="dashboard-list-sub">{detalhe}</p>
        </div>
      </Link>
    </li>
  );
}

function Hoje({ hoje, deHoje, completo }: { hoje: string; deHoje: ItensDeHoje; completo: boolean }) {
  const idDoTitulo = useId();
  return (
    <div className="border-t border-lawfy-border-soft">
      <p className="dashboard-subsecao" id={idDoTitulo}>Hoje</p>
      {deHoje.itens.length === 0 ? (
        <p className="dashboard-panel-empty">
          {completo ? 'Nada para hoje.' : `Nenhum compromisso hoje, e ${PODE_HAVER_PRAZOS}.`}
        </p>
      ) : (
        <>
          <ul className="dashboard-list" aria-labelledby={idDoTitulo}>
            {deHoje.itens.map(item => <ItemDeHoje key={item.chave} item={item} hoje={hoje} />)}
          </ul>
          {deHoje.restantes > 0 && (
            <p className="dashboard-mais">
              <Link className="intimacao-link" to={agendaNoDia(hoje)}>
                e mais {deHoje.restantes} {deHoje.restantes === 1 ? 'item' : 'itens'} hoje
              </Link>
            </p>
          )}
          {!completo && <p className="mini-cal-ressalva">{maiuscula(PODE_HAVER_PRAZOS)}.</p>}
        </>
      )}
    </div>
  );
}

export function PainelDaAgenda({
  mes, hoje, casas, deHoje, mesCompleto, hojeCompleto, loading, error, onTentarDeNovo,
}: Props) {
  let conteudo;
  if (loading) {
    conteudo = (
      <div className="p-4 flex flex-col gap-3" aria-busy="true">
        <p className="sr-only" role="status">Carregando a agenda</p>
        <div className="skeleton h-4 w-1/3" aria-hidden="true" />
        <div className="skeleton h-40 w-full" aria-hidden="true" />
        {[1, 2].map(i => <div key={i} className="skeleton h-3 w-full" aria-hidden="true" />)}
      </div>
    );
  } else if (error || !casas || !deHoje) {
    conteudo = (
      <div className="alert-error justify-between flex-wrap m-4" role="alert">
        <span>{error ?? 'Não foi possível carregar a agenda.'}</span>
        <button type="button" className="btn-repetir" onClick={onTentarDeNovo}>
          <RotateCw size={14} aria-hidden="true" />
          Tentar novamente
        </button>
      </div>
    );
  } else {
    conteudo = (
      <>
        <MiniCalendario mes={mes} casas={casas} completo={mesCompleto} />
        <Hoje hoje={hoje} deHoje={deHoje} completo={hojeCompleto} />
        <div className="px-4 py-3 border-t border-lawfy-border-soft">
          <Link className="intimacao-link" to="/agenda">
            Ver agenda
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </div>
      </>
    );
  }

  return <div className="dashboard-panel">{conteudo}</div>;
}

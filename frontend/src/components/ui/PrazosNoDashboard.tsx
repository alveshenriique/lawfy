import { Link } from 'react-router-dom';
import { ArrowRight, CalendarClock, RotateCw } from 'lucide-react';
import { CardDeEstatistica } from './CardDeEstatistica';
import type { PrazosEmBreve } from '../../utils/agenda';
import { tagDoVencimento } from '../../utils/agenda';
import { formatarDataIso } from '../../utils/formatters';
import { numeroDoProcesso } from '../../utils/intimacao';

// Card de prazos do dashboard, no padrão das parcelas: um stat com a contagem e
// a lista "Prazos vencendo em breve". O resumo vem de prazosEmBreve, com o hoje
// de São Paulo; aqui não se faz conta de data.

interface EstadoDosPrazos {
  // Nulo enquanto carrega ou depois de um erro.
  resumo: PrazosEmBreve | null;
  loading: boolean;
  error: string | null;
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

// Com a agenda cortada antes do fim da semana, a contagem é o mínimo: "N+".
const contagem = (n: number, completo: boolean) => (completo ? String(n) : `${n}+`);

export function StatDePrazos({ resumo, loading, error }: EstadoDosPrazos) {
  return (
    <CardDeEstatistica
      icone={<CalendarClock size={18} />}
      cor="red"
      rotulo="Prazos vencendo"
      destino={{ para: '/prazos', nome: 'Prazos' }}
      loading={loading}
      valor={resumo ? contagem(resumo.total, resumo.completo) : null}
      sublinha={resumo && (
        <>
          {/* Só o vencido ganha destaque, e só quando há. */}
          {resumo.vencidos > 0
            ? <strong className="stat-destaque">{plural(resumo.vencidos, 'vencido', 'vencidos')}</strong>
            : plural(resumo.vencidos, 'vencido', 'vencidos')}
          {` · ${contagem(resumo.ateSeteDias, resumo.completo)} em 7 dias`}
        </>
      )}
      erro={error ?? 'Não foi possível carregar os prazos.'}
    />
  );
}

export function PainelDePrazosEmBreve({
  resumo, loading, error, hoje, onTentarDeNovo,
}: EstadoDosPrazos & { hoje: string; onTentarDeNovo: () => void }) {
  let conteudo;
  if (loading) {
    conteudo = (
      <div className="p-4 flex flex-col gap-3" aria-busy="true">
        <p className="sr-only" role="status">Carregando prazos</p>
        {[1, 2, 3].map(i => (
          <div key={i} className="flex justify-between items-center" aria-hidden="true">
            <div className="flex flex-col gap-1.5">
              <div className="skeleton h-3 w-36" />
              <div className="skeleton h-3 w-24" />
            </div>
            <div className="skeleton h-5 w-20 rounded-full" />
          </div>
        ))}
      </div>
    );
  } else if (error || !resumo) {
    conteudo = (
      <div className="alert-error justify-between flex-wrap m-4" role="alert">
        <span>{error ?? 'Não foi possível carregar os prazos.'}</span>
        <button type="button" className="btn-repetir" onClick={onTentarDeNovo}>
          <RotateCw size={14} aria-hidden="true" />
          Tentar novamente
        </button>
      </div>
    );
  } else if (resumo.total === 0) {
    conteudo = <p className="dashboard-panel-empty">Nenhum prazo vencido ou vencendo nos próximos 7 dias.</p>;
  } else {
    const restantes = resumo.total - resumo.itens.length;
    conteudo = (
      <>
        <ul className="dashboard-list" aria-label="Prazos vencendo em breve">
          {resumo.itens.map(prazo => {
            const tag = tagDoVencimento(prazo.data_fim, hoje);
            const intimacao = prazo.intimacao;
            const numero = intimacao ? numeroDoProcesso(intimacao) : null;
            const titulo = intimacao?.processos?.clientes?.nome ?? numero ?? 'Processo sem número';
            const detalhe = [`Vence em ${formatarDataIso(prazo.data_fim)}`, prazo.descricao].filter(Boolean).join(' · ');
            // Sem a intimação visível, a caixa também não a acharia: vai para a agenda.
            const destino = intimacao ? `/intimacoes?intimacao=${encodeURIComponent(prazo.intimacao_id)}` : '/prazos';
            return (
              <li key={prazo.id}>
                <Link className="dashboard-list-item" to={destino}>
                  <div className="dashboard-list-info">
                    <p className="dashboard-list-title">{titulo}</p>
                    <p className="dashboard-list-sub">{detalhe}</p>
                  </div>
                  <span className={`dashboard-tag ${tag.classe}`}>{tag.rotulo}</span>
                </Link>
              </li>
            );
          })}
        </ul>
        <div className="px-4 py-3 border-t border-lawfy-border-soft">
          <Link className="intimacao-link" to="/agenda">
            {restantes > 0 || !resumo.completo
              ? `Ver ${resumo.completo ? plural(restantes, 'outro', 'outros') : 'os outros'} na agenda`
              : 'Ver agenda de prazos'}
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </div>
      </>
    );
  }

  return <div className="dashboard-panel">{conteudo}</div>;
}

import { useId } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, RotateCw } from 'lucide-react';
import {
  detalheDaParcela, financeiroNoLancamento, formatarCentavos, plural, tagDaParcela, type FaixaDosRecebiveis, type ParcelaAReceber,
} from '../../utils/dashboard';

// Painel "Recebíveis" do dashboard: o total a receber do card, decomposto por
// vencimento em quatro faixas com barras em CSS, e as próximas parcelas, cada
// uma levando ao seu lançamento no Financeiro. As contas vêm de
// utils/dashboard; aqui só se desenha.

interface Props {
  // Nulos enquanto carrega ou depois de um erro.
  faixas: FaixaDosRecebiveis[] | null;
  proximas: { itens: ParcelaAReceber[]; restantes: number } | null;
  hoje: string;
  loading: boolean;
  error: string | null;
  onTentarDeNovo: () => void;
}

// Uma faixa com valor nunca some, por menor que seja.
const LARGURA_MINIMA = 2;

function Faixas({ faixas }: { faixas: FaixaDosRecebiveis[] }) {
  const total = faixas.reduce((soma, f) => soma + f.centavos, 0);
  const atraso = faixas.find(f => f.faixa === 'atraso')!;
  // Ao menos 1, para não dividir por zero quando só há parcelas de R$ 0,00.
  const maior = Math.max(1, ...faixas.map(f => f.centavos));
  return (
    <div className="recebiveis">
      <div>
        <p className="recebiveis-titulo">
          {atraso.parcelas > 0
            ? `${formatarCentavos(atraso.centavos)} em atraso, em ${plural(atraso.parcelas, 'parcela', 'parcelas')}`
            : 'Nada em atraso'}
        </p>
        <p className="recebiveis-subtitulo">{formatarCentavos(total)} a receber, por vencimento</p>
      </div>
      <ul className="recebiveis-faixas" aria-label="Recebíveis por vencimento">
        {faixas.map(faixa => {
          const largura = faixa.centavos === 0 ? 0 : Math.max(LARGURA_MINIMA, (faixa.centavos / maior) * 100);
          const emAtraso = faixa.faixa === 'atraso' && faixa.centavos > 0;
          return (
            <li key={faixa.faixa} className={`recebiveis-faixa${emAtraso ? ' recebiveis-faixa-atraso' : ''}`}>
              <span className="recebiveis-rotulo">{faixa.rotulo}</span>
              <div className="recebiveis-trilho" aria-hidden="true">
                <div className="recebiveis-barra" style={{ width: `${largura}%` }} />
              </div>
              <span className="recebiveis-valor">
                <span className="recebiveis-centavos">{formatarCentavos(faixa.centavos)}</span>
                <span className="recebiveis-contagem">{plural(faixa.parcelas, 'parcela', 'parcelas')}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Proximas({ proximas, hoje }: { proximas: { itens: ParcelaAReceber[]; restantes: number }; hoje: string }) {
  const idDoTitulo = useId();
  return (
    <div className="border-t border-lawfy-border-soft">
      <p className="dashboard-subsecao" id={idDoTitulo}>Próximas parcelas</p>
      <ul className="dashboard-list" aria-labelledby={idDoTitulo}>
        {proximas.itens.map(parcela => {
          const tag = tagDaParcela(parcela.vencimento, hoje);
          return (
            <li key={parcela.id}>
              <Link className="dashboard-list-item" to={financeiroNoLancamento(parcela.lancamento)}>
                <div className="dashboard-list-info">
                  <p className="dashboard-list-title">{parcela.titulo}</p>
                  <p className="dashboard-list-sub">
                    {detalheDaParcela(parcela).map((parte, i) => (
                      <span key={i}>
                        {i > 0 && ' · '}
                        <span className="whitespace-nowrap">{parte}</span>
                      </span>
                    ))}
                  </p>
                </div>
                <span className={`dashboard-tag ${tag.classe}`}>{tag.rotulo}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      {proximas.restantes > 0 && (
        <p className="dashboard-mais">e mais {plural(proximas.restantes, 'parcela', 'parcelas')} a receber</p>
      )}
    </div>
  );
}

export function PainelDeRecebiveis({ faixas, proximas, hoje, loading, error, onTentarDeNovo }: Props) {
  let conteudo;
  if (loading) {
    conteudo = (
      <div className="p-4 flex flex-col gap-3" aria-busy="true">
        <p className="sr-only" role="status">Carregando os recebíveis</p>
        <div className="skeleton h-4 w-2/3" aria-hidden="true" />
        {[1, 2, 3, 4].map(i => <div key={i} className="skeleton h-3 w-full" aria-hidden="true" />)}
      </div>
    );
  } else if (error || !faixas || !proximas) {
    conteudo = (
      <div className="alert-error justify-between flex-wrap m-4" role="alert">
        <span>{error ?? 'Não foi possível carregar o financeiro.'}</span>
        <button type="button" className="btn-repetir" onClick={onTentarDeNovo}>
          <RotateCw size={14} aria-hidden="true" />
          Tentar novamente
        </button>
      </div>
    );
  } else {
    // Vazio pela contagem: uma parcela de R$ 0,00 em aberto (sobra de rateio)
    // ainda é uma parcela a receber. Sem nenhuma, as faixas e a lista ficam
    // vazias juntas: uma mensagem só.
    const vazio = faixas.every(f => f.parcelas === 0);
    conteudo = (
      <>
        {vazio ? (
          <p className="dashboard-panel-empty">Nenhum recebível em aberto.</p>
        ) : (
          <>
            <Faixas faixas={faixas} />
            <Proximas proximas={proximas} hoje={hoje} />
          </>
        )}
        <div className="px-4 py-3 border-t border-lawfy-border-soft">
          <Link className="intimacao-link" to="/financeiro?tipo=receita&status=pendente">
            Ver lançamentos
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </div>
      </>
    );
  }

  return <div className="dashboard-panel">{conteudo}</div>;
}

import { RotateCw } from 'lucide-react';
import { formatarCentavos, formatarCentavosNoCard, plural } from '../../utils/dashboard';
import { rotuloDoMes } from '../../utils/calendario';
import {
  caminhosDoGrafico, historicoRalo, mesCurto, periodoDoHistorico, pontosDoGrafico, type HistoricoDeRecebidos,
} from '../../utils/historicoDeRecebidos';

// Painel "Recebido nos últimos 6 meses": linha com área em SVG puro. O SVG só
// desenha a linha e a área, numa caixa 0 a 100 esticada; pontos e rótulos são
// HTML na mesma porcentagem, para não deformarem com a largura. As contas vêm
// de utils/historicoDeRecebidos; aqui só se desenha.

interface Props {
  // Nulo enquanto carrega ou depois de um erro.
  historico: HistoricoDeRecebidos | null;
  loading: boolean;
  error: string | null;
  onTentarDeNovo: () => void;
}

function Grafico({ historico }: { historico: HistoricoDeRecebidos }) {
  const ralo = historicoRalo(historico);
  const pontos = pontosDoGrafico(historico.meses);
  const { linha, area } = caminhosDoGrafico(pontos);
  return (
    <div className="historico-grafico" aria-hidden="true">
      <div className="historico-plano">
        {!ralo && (
          <svg className="historico-svg" viewBox="0 0 100 100" preserveAspectRatio="none">
            <path className="historico-area" d={area} />
            <path className="historico-linha" d={linha} vectorEffect="non-scaling-stroke" />
          </svg>
        )}
        {pontos.map((ponto, i) => (ralo && historico.meses[i].parcelas === 0 ? null : (
          <span key={ponto.mes} className="historico-ponto" style={{ left: `${ponto.x}%`, top: `${ponto.y}%` }} />
        )))}
      </div>
      <div className="historico-eixo">
        {pontos.map((ponto, i) => (
          <span key={ponto.mes} className="historico-rotulo" style={{ left: `${ponto.x}%` }}>
            <span className="historico-rotulo-valor">
              {historico.meses[i].parcelas > 0 ? formatarCentavosNoCard(historico.meses[i].centavos) : '—'}
            </span>
            <span className="historico-rotulo-mes">{mesCurto(ponto.mes)}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

// As pagas sem data de pagamento válida não têm mês: a contagem do que ficou de fora.
function NotaSemData({ semData }: { semData: number }) {
  if (semData === 0) return null;
  return (
    <p className="historico-nota historico-nota-sem-data">
      {plural(semData, 'parcela paga', 'parcelas pagas')} sem data de pagamento válida {semData === 1 ? 'ficou' : 'ficaram'} de fora.
    </p>
  );
}

export function PainelDeRecebidos({ historico, loading, error, onTentarDeNovo }: Props) {
  let conteudo;
  if (loading) {
    conteudo = (
      <div className="p-4 flex flex-col gap-3" aria-busy="true">
        <p className="sr-only" role="status">Carregando o histórico de recebidos</p>
        <div className="skeleton h-4 w-1/3" aria-hidden="true" />
        <div className="skeleton h-32 w-full" aria-hidden="true" />
      </div>
    );
  } else if (error || !historico) {
    conteudo = (
      <div className="alert-error justify-between flex-wrap m-4" role="alert">
        <span>{error ?? 'Não foi possível carregar o financeiro.'}</span>
        <button type="button" className="btn-repetir" onClick={onTentarDeNovo}>
          <RotateCw size={14} aria-hidden="true" />
          Tentar novamente
        </button>
      </div>
    );
  } else if (historico.mesesComDado === 0) {
    conteudo = (
      <>
        <p className="dashboard-panel-empty">Nenhum recebimento nos últimos 6 meses.</p>
        <NotaSemData semData={historico.semData} />
      </>
    );
  } else {
    conteudo = (
      <div className="historico">
        <div>
          <p className="recebiveis-titulo">{formatarCentavos(historico.centavos)} recebidos</p>
          <p className="recebiveis-subtitulo">De {periodoDoHistorico(historico.meses)}</p>
        </div>
        <Grafico historico={historico} />
        <table className="sr-only">
          <caption>Recebido por mês</caption>
          <thead>
            <tr><th scope="col">Mês</th><th scope="col">Recebido</th></tr>
          </thead>
          <tbody>
            {historico.meses.map(m => (
              <tr key={m.mes}>
                <th scope="row">{rotuloDoMes(m.mes)}</th>
                <td>{formatarCentavos(m.centavos)}, {plural(m.parcelas, 'parcela', 'parcelas')}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {historicoRalo(historico) && <p className="historico-nota">O histórico aparece conforme os meses passam.</p>}
        <NotaSemData semData={historico.semData} />
      </div>
    );
  }

  return <div className="dashboard-panel">{conteudo}</div>;
}

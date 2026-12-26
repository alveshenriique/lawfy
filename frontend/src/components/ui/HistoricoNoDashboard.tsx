import { useRef, useState, type KeyboardEvent } from 'react';
import { RotateCw } from 'lucide-react';
import { formatarCentavos, formatarCentavosNoCard, plural } from '../../utils/dashboard';
import { rotuloDoMes } from '../../utils/calendario';
import {
  caminhosDoGrafico, historicoRalo, mesCurto, periodoDoHistorico, pontosDoGrafico, type HistoricoDeRecebidos,
} from '../../utils/historicoDeRecebidos';

// Painel "Recebido nos últimos 6 meses": linha com área em SVG puro. O SVG só
// desenha a linha e a área, numa caixa 0 a 100 esticada; pontos, dica e rótulos
// são HTML na mesma porcentagem, para não deformarem com a largura. As contas
// vêm de utils/historicoDeRecebidos; aqui só se desenha.

interface Props {
  // Nulo enquanto carrega ou depois de um erro.
  historico: HistoricoDeRecebidos | null;
  loading: boolean;
  error: string | null;
  onTentarDeNovo: () => void;
}

// A dica fica à direita ou à esquerda do ponto nas pontas, para não sair do
// painel, e abaixo dele quando o ponto está alto.
function ladoDaDica(x: number, y: number): string {
  const lado = x <= 20 ? 'historico-dica-inicio' : x >= 80 ? 'historico-dica-fim' : 'historico-dica-meio';
  return `${lado}${y < 45 ? ' historico-dica-abaixo' : ''}`;
}

const maiuscula = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1);

function Grafico({ historico }: { historico: HistoricoDeRecebidos }) {
  const ralo = historicoRalo(historico);
  const pontos = pontosDoGrafico(historico.meses);
  const { linha, area } = caminhosDoGrafico(pontos);
  // No ralo, mês sem dado não tem marcador.
  const comPonto = pontos.map((_, i) => i).filter(i => !(ralo && historico.meses[i].parcelas === 0));

  // Uma parada de Tab só, no último mês; as setas andam entre os pontos. A dica
  // é de um ponto por vez: o do mouse, ou o do foco.
  const [tabulavel, setTabulavel] = useState<number | null>(null);
  const [emFoco, setEmFoco] = useState<number | null>(null);
  const [sobMouse, setSobMouse] = useState<number | null>(null);
  // Esc esconde a dica até o próximo ponto.
  const [dispensada, setDispensada] = useState(false);
  const botoes = useRef<(HTMLButtonElement | null)[]>([]);
  const daVez = tabulavel !== null && comPonto.includes(tabulavel) ? tabulavel : comPonto[comPonto.length - 1];
  const ativo = dispensada ? null : sobMouse ?? emFoco;

  function focar(i: number) {
    setTabulavel(i);
    botoes.current[i]?.focus();
  }

  function aoTeclar(evento: KeyboardEvent<HTMLButtonElement>, i: number) {
    const posicao = comPonto.indexOf(i);
    const destino = {
      ArrowRight: comPonto[Math.min(posicao + 1, comPonto.length - 1)],
      ArrowLeft: comPonto[Math.max(posicao - 1, 0)],
      Home: comPonto[0],
      End: comPonto[comPonto.length - 1],
    }[evento.key];
    if (evento.key === 'Escape') {
      setDispensada(true);
    } else if (destino !== undefined) {
      evento.preventDefault();
      focar(destino);
    }
  }

  const dica = ativo === null ? null : historico.meses[ativo];
  return (
    <div className="historico-grafico">
      <div className="historico-plano">
        {!ralo && (
          <svg className="historico-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <path className="historico-area" d={area} />
            <path className="historico-linha" d={linha} vectorEffect="non-scaling-stroke" />
          </svg>
        )}
        <div role="group" aria-label="Pontos do gráfico, use as setas para ver cada mês">
          {comPonto.map(i => {
            const ponto = pontos[i];
            const mes = historico.meses[i];
            return (
              <button
                key={ponto.mes}
                ref={el => { botoes.current[i] = el; }}
                type="button"
                className="historico-ponto"
                style={{ left: `${ponto.x}%`, top: `${ponto.y}%` }}
                tabIndex={i === daVez ? 0 : -1}
                aria-label={`${maiuscula(rotuloDoMes(ponto.mes))}: ${formatarCentavos(mes.centavos)} recebidos, em ${plural(mes.parcelas, 'parcela', 'parcelas')}`}
                onMouseEnter={() => { setSobMouse(i); setDispensada(false); }}
                onMouseLeave={() => setSobMouse(null)}
                onFocus={() => { setEmFoco(i); setTabulavel(i); setDispensada(false); }}
                onBlur={() => setEmFoco(null)}
                onKeyDown={evento => aoTeclar(evento, i)}
              >
                <span className="historico-ponto-marca" />
              </button>
            );
          })}
        </div>
        {dica && (
          <div
            className={`historico-dica ${ladoDaDica(pontos[ativo!].x, pontos[ativo!].y)}`}
            style={{ left: `${pontos[ativo!].x}%`, top: `${pontos[ativo!].y}%` }}
            aria-hidden="true"
          >
            <span className="historico-dica-mes">{maiuscula(rotuloDoMes(dica.mes))}</span>
            <span className="historico-dica-valor">{formatarCentavos(dica.centavos)}</span>
            <span className="historico-dica-parcelas">{plural(dica.parcelas, 'parcela', 'parcelas')}</span>
          </div>
        )}
      </div>
      <div className="historico-eixo" aria-hidden="true">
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

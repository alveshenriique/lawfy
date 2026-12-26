import { RotateCw } from 'lucide-react';
import { POR_PAGINA_ABERTOS } from '../../hooks/usePrazos';
import {
  contagemDaSemana, descricaoDaSemana, nomeCurtoDoFeriado, rotuloCurtoDaSemana, SEMANAS_DA_CARGA, tituloDaCarga, type CargaDePrazos,
} from '../../utils/cargaDePrazos';

// Painel "Carga de prazos" do dashboard: uma barra por semana, com a contagem no
// topo e o início da semana no eixo. As contas vêm de cargaDePrazos; aqui só se
// desenha. Barras em CSS: o tema vem dos tokens, sem biblioteca de gráfico.

interface Props {
  // Nula enquanto carrega ou depois de um erro.
  carga: CargaDePrazos | null;
  loading: boolean;
  error: string | null;
  onTentarDeNovo: () => void;
}

// A barra mais alta ocupa esta fração da coluna; o resto fica para o número.
const ALTURA_MAXIMA = 85;
// Uma semana com prazo nunca some, por menor que seja.
const ALTURA_MINIMA = 3;
// Uma coluna por semana, amarrada à constante da conta.
const COLUNAS = { gridTemplateColumns: `repeat(${SEMANAS_DA_CARGA}, minmax(0, 1fr))` };

export function PainelDeCargaDePrazos({ carga, loading, error, onTentarDeNovo }: Props) {
  let conteudo;
  if (loading) {
    conteudo = (
      <div className="p-4 flex flex-col gap-3" aria-busy="true">
        <p className="sr-only" role="status">Carregando a carga de prazos</p>
        <div className="skeleton h-4 w-3/4" aria-hidden="true" />
        <div className="skeleton h-3 w-full" aria-hidden="true" />
        <div className="skeleton h-40 w-full rounded-lg mt-2" aria-hidden="true" />
      </div>
    );
  } else if (error || !carga) {
    conteudo = (
      <div className="alert-error justify-between flex-wrap m-4" role="alert">
        <span>{error ?? 'Não foi possível carregar os prazos.'}</span>
        <button type="button" className="btn-repetir" onClick={onTentarDeNovo}>
          <RotateCw size={14} aria-hidden="true" />
          Tentar novamente
        </button>
      </div>
    );
  } else {
    const maior = Math.max(0, ...carga.semanas.map(s => s.prazos));
    conteudo = (
      <div className="carga">
        <div>
          <p className="carga-titulo">{tituloDaCarga(carga)}</p>
          <p className="carga-subtitulo">Prazos abertos por semana de vencimento, a partir da segunda-feira</p>
        </div>
        <ol className="carga-grafico" aria-label="Prazos abertos por semana" style={COLUNAS}>
          {carga.semanas.map(semana => {
            const doPico = semana === carga.pico;
            // Só o pico certo ganha destaque; o incerto é dito como o maior até o corte.
            const pico = doPico && carga.picoCerto;
            const sobreOPico = !doPico ? '' : carga.picoCerto ? ', a semana de maior carga' : ', a maior até onde a agenda mostra';
            const altura = semana.prazos === 0 ? 0 : Math.max(ALTURA_MINIMA, (semana.prazos / maior) * ALTURA_MAXIMA);
            return (
              <li key={semana.inicio} className={`carga-semana${pico ? ' carga-semana-pico' : ''}`}>
                <span className="sr-only">{descricaoDaSemana(semana)}{sobreOPico}</span>
                <div className="carga-coluna" aria-hidden="true">
                  <span className="carga-numero">{contagemDaSemana(semana)}</span>
                  <div className="carga-barra" style={{ height: `${altura}%` }} />
                </div>
                <div className="carga-eixo" aria-hidden="true">
                  <span className="carga-data">{rotuloCurtoDaSemana(semana)}</span>
                  {/* "semana" não parte no meio: na coluna estreita demais para
                      ela inteira (uma container query no CSS), vira "atual". */}
                  {semana.atual && (
                    <span className="carga-anotacao carga-anotacao-atual">
                      <span className="carga-atual-longo">esta semana</span>
                      <span className="carga-atual-curto">atual</span>
                    </span>
                  )}
                  {/* Um feriado por linha, com o nome inteiro no title. No celular
                      some: não cabe e o toque não mostra o title. O leitor de
                      tela tem o nome inteiro no sr-only acima. */}
                  {semana.feriados.map(feriado => (
                    <span key={feriado.nome} className="carga-anotacao carga-anotacao-feriado" title={feriado.nome}>
                      {nomeCurtoDoFeriado(feriado)}
                    </span>
                  ))}
                </div>
              </li>
            );
          })}
        </ol>
        {!carga.completa && (
          <p className="carga-nota">
            Os números com + podem ser maiores: a agenda carrega os {POR_PAGINA_ABERTOS} prazos que vencem primeiro.
          </p>
        )}
      </div>
    );
  }

  return <div className="dashboard-panel">{conteudo}</div>;
}

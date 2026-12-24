import { useId, useState } from 'react';
import { ChevronDown, ExternalLink } from 'lucide-react';
import type { Intimacao, PrazoDaIntimacao } from '../../types/intimacao';
import { formatarDataIso } from '../../utils/formatters';
import { linkSeguro, numeroDoProcesso, seloDoPrazo } from '../../utils/intimacao';
import { PrazosDaIntimacao } from './PrazosDaIntimacao';
import { TextoDjen } from './TextoDjen';

interface IntimacaoItemProps {
  intimacao: Intimacao;
  // 'YYYY-MM-DD' de São Paulo, para o selo saber se o prazo aberto já venceu.
  hoje: string;
  // Recebe o foco ao montar: a primeira intimação de um "carregar mais", ou a
  // que a agenda de prazos pediu.
  focarAoMontar?: boolean;
  // Já monta com o detalhe aberto: a intimação que a agenda de prazos pediu.
  abertaAoMontar?: boolean;
  onPrazoCriado: (prazo: PrazoDaIntimacao) => void;
  onPrazoEditado: (prazo: PrazoDaIntimacao) => void;
  onPrazoRemovido: (prazo: PrazoDaIntimacao) => void;
}

// Uma intimação da lista: o resumo é um botão que abre e fecha o detalhe logo abaixo.
export function IntimacaoItem({
  intimacao, hoje, focarAoMontar = false, abertaAoMontar = false, onPrazoCriado, onPrazoEditado, onPrazoRemovido,
}: IntimacaoItemProps) {
  const [aberta, setAberta] = useState(abertaAoMontar);
  // O detalhe monta na primeira abertura e depois só se esconde: um prazo em
  // envio, com a trava e o erro dele, sobrevive a fechar e reabrir a intimação.
  const [jaAbriu, setJaAbriu] = useState(abertaAoMontar);
  const idDetalhe = useId();

  const numero = numeroDoProcesso(intimacao);
  const cliente = intimacao.processos?.clientes?.nome ?? null;
  const selo = seloDoPrazo(intimacao.prazos, hoje);
  const link = linkSeguro(intimacao.link);
  const data = intimacao.data_disponibilizacao;

  return (
    <li>
      <button
        type="button"
        className="intimacao-resumo"
        aria-expanded={aberta}
        aria-controls={idDetalhe}
        autoFocus={focarAoMontar}
        onClick={() => { setAberta(a => !a); setJaAbriu(true); }}
      >
        <span className="block flex-1 min-w-0">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {intimacao.sigla_tribunal && (
              <span className="badge-tipo badge-tipo-judicial">{intimacao.sigla_tribunal}</span>
            )}
            <span className="text-sm font-semibold text-lawfy-text">
              {intimacao.tipo_comunicacao ?? 'Comunicação'}
            </span>
            {selo && <span className={`badge-prazo badge-prazo-${selo.tipo}`}>{selo.rotulo}</span>}
          </span>
          <span className="intimacao-numero">{numero ?? 'Processo sem número'}</span>
          <span className="intimacao-cliente">
            {intimacao.processos
              ? (cliente ?? 'Processo vinculado, sem cliente visível')
              : 'Sem processo vinculado'}
          </span>
        </span>

        <span className="block shrink-0">
          {data ? (
            <time className="text-xs text-lawfy-text-soft" dateTime={data}>
              <span className="sr-only">Disponibilizada em </span>{formatarDataIso(data)}
            </time>
          ) : (
            <span className="text-xs text-lawfy-text-soft">Sem data</span>
          )}
        </span>

        <ChevronDown
          size={18}
          aria-hidden="true"
          className={`mt-0.5 shrink-0 text-lawfy-text-soft transition-transform ${aberta ? 'rotate-180' : ''}`}
        />
      </button>

      {jaAbriu && (
        <div id={idDetalhe} className="intimacao-detalhe" hidden={!aberta}>
          <dl className="intimacao-detalhe-campos">
            <div className="cliente-detalhe-grupo">
              <dt className="cliente-detalhe-label">Processo vinculado</dt>
              <dd className="cliente-detalhe-valor wrap-anywhere">
                {intimacao.processos
                  ? `${intimacao.processos.numero_processo ?? 'Sem número'} · ${cliente ?? 'cliente não visível'}`
                  : 'Nenhum processo vinculado'}
              </dd>
            </div>
            {intimacao.nome_orgao && (
              <div className="cliente-detalhe-grupo">
                <dt className="cliente-detalhe-label">Órgão</dt>
                <dd className="cliente-detalhe-valor wrap-anywhere">{intimacao.nome_orgao}</dd>
              </div>
            )}
            {intimacao.nome_classe && (
              <div className="cliente-detalhe-grupo">
                <dt className="cliente-detalhe-label">Classe</dt>
                <dd className="cliente-detalhe-valor wrap-anywhere">{intimacao.nome_classe}</dd>
              </div>
            )}
            {intimacao.tipo_documento && (
              <div className="cliente-detalhe-grupo">
                <dt className="cliente-detalhe-label">Documento</dt>
                <dd className="cliente-detalhe-valor wrap-anywhere">{intimacao.tipo_documento}</dd>
              </div>
            )}
          </dl>

          <div className="cliente-detalhe-grupo">
            <h3 className="cliente-detalhe-label">Texto da intimação</h3>
            {intimacao.texto
              ? <TextoDjen html={intimacao.texto} />
              : <p className="text-sm text-lawfy-text-soft">O DJEN não enviou o texto desta intimação.</p>}
          </div>

          {link && (
            <a className="intimacao-link" href={link} target="_blank" rel="noopener noreferrer">
              Abrir no site do tribunal
              <ExternalLink size={14} aria-hidden="true" />
              <span className="sr-only">(abre em nova aba)</span>
            </a>
          )}

          <PrazosDaIntimacao
            intimacao={intimacao}
            hoje={hoje}
            onPrazoCriado={onPrazoCriado}
            onPrazoEditado={onPrazoEditado}
            onPrazoRemovido={onPrazoRemovido}
          />
        </div>
      )}
    </li>
  );
}

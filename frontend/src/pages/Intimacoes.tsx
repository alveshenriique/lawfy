import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Inbox, RotateCw } from 'lucide-react';
import { Layout } from '../components/layout/Layout';
import { EmptyState } from '../components/ui/EmptyState';
import { FiltrosDasIntimacoes } from '../components/ui/FiltrosDasIntimacoes';
import { IntimacaoItem } from '../components/ui/IntimacaoItem';
import { useIntimacoes } from '../hooks/useIntimacoes';
import type { FiltrosDaCaixa } from '../types/intimacao';
import { hojeEmSaoPaulo } from '../utils/formatters';
import { FILTROS_VAZIOS, erroDosFiltros, estadoDaBusca, focoSoNoAlvo, temFiltro } from '../utils/intimacao';

// Caixa de intimações, só leitura: lista as comunicações do DJEN das OABs da
// usuária, das mais recentes para as mais antigas, com o detalhe de cada uma.
// Os filtros vão para a API: a lista e o "carregar mais" já vêm filtrados.
export function Intimacoes() {
  // O que está nos controles, e o último filtro válido, que é o da lista.
  const [filtros, setFiltros] = useState<FiltrosDaCaixa>(FILTROS_VAZIOS);
  const [aplicados, setAplicados] = useState<FiltrosDaCaixa>(FILTROS_VAZIOS);
  const erroDoFiltro = erroDosFiltros(filtros);
  const {
    intimacoes, loading, carregandoMais, temMais, error, erroAoCarregarMais, ultimaCarga, pagina, refresh, carregarMais,
    adicionarPrazo, atualizarPrazo, removerPrazo,
  } = useIntimacoes(aplicados);
  const hoje = hojeEmSaoPaulo();

  // Vindo da agenda de prazos (?intimacao=id): a intimação abre e recebe o foco.
  // Ela pode estar além da primeira página, então a lista carrega até achar,
  // até acabar ou até o limite de páginas da busca. A rota GET /intimacoes/:id,
  // no backlog, troca esta busca por uma leitura direta.
  // A busca corre na caixa sem filtro: com filtro aplicado, o parâmetro não vale
  // (mudarFiltros o tira da URL, mas a navegação pode chegar depois da lista).
  const [params, setParams] = useSearchParams();
  const alvo = temFiltro(aplicados) ? null : params.get('intimacao');
  const achou = alvo !== null && intimacoes.some(i => i.id === alvo);
  const busca = estadoDaBusca({
    alvo, achou, carregandoOuComErro: loading || Boolean(error) || Boolean(erroAoCarregarMais), temMais, pagina,
  });
  const procurando = busca === 'procurando';
  const focarAlvo = focoSoNoAlvo({ alvo, achou, pagina });
  useEffect(() => {
    if (procurando && !carregandoMais) carregarMais();
  }, [procurando, carregandoMais, carregarMais]);
  // Achou: o parâmetro sai da URL e a lista volta ao comportamento normal.
  useEffect(() => {
    if (achou) setParams(atuais => { atuais.delete('intimacao'); return atuais; }, { replace: true });
  }, [achou, setParams]);

  // Filtro novo recomeça a lista da primeira página (useIntimacoes). Filtrar
  // durante a busca a encerra, senão o aviso de "não encontramos" valeria para
  // a lista filtrada.
  function mudarFiltros(novos: FiltrosDaCaixa) {
    setFiltros(novos);
    if (!erroDosFiltros(novos)) setAplicados(novos);
    if (params.has('intimacao')) setParams(atuais => { atuais.delete('intimacao'); return atuais; }, { replace: true });
  }

  // Anúncio do "carregar mais" para leitor de tela: carga, erro, sucesso e fim
  // da lista. O erro sai daqui, não de um role=alert, porque o texto do status
  // muda a cada tentativa e uma segunda falha seguida também é lida.
  let anuncio = '';
  if (procurando) anuncio = 'Procurando a intimação';
  else if (carregandoMais) anuncio = 'Carregando mais intimações';
  else if (erroAoCarregarMais) anuncio = erroAoCarregarMais;
  else if (ultimaCarga) {
    const n = ultimaCarga.novas;
    anuncio = `${n} ${n === 1 ? 'intimação carregada' : 'intimações carregadas'}.${temMais ? '' : ' Fim da lista.'}`;
  }

  // Contagem da lista filtrada, como nas outras listas. A API não dá o total:
  // é o que já veio, com "+" quando há mais páginas.
  const n = intimacoes.length;
  const contagem = temFiltro(aplicados) && !loading && !error
    ? `${n}${temMais ? '+' : ''} resultado${n === 1 && !temMais ? '' : 's'} encontrado${n === 1 && !temMais ? '' : 's'}`
    : null;

  return (
    <Layout>
      <header className="page-header-actions">
        <div>
          <h2 className="page-title">Intimações</h2>
          <p className="page-subtitle">Comunicações do DJEN das OABs que você monitora.</p>
        </div>
      </header>

      <FiltrosDasIntimacoes filtros={filtros} erro={erroDoFiltro} onMudar={mudarFiltros} contagem={contagem} />

      {busca === 'nao-achou' && (
        <div className="alert-error" role="alert">
          Não encontramos essa intimação na sua lista. Ela pode ter sido removida.
        </div>
      )}
      {busca === 'limite' && (
        <div className="alert-error" role="alert">
          Essa intimação não está entre as mais recentes da caixa. Procure por ela na lista abaixo,
          com o "Carregar mais".
        </div>
      )}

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
      ) : intimacoes.length === 0 ? (
        <section className="intimacoes-lista">
          {temFiltro(aplicados) ? (
            <EmptyState
              icon={Inbox}
              title="Nenhuma intimação com esses filtros"
              description="Ajuste ou limpe os filtros para ver as outras intimações."
            />
          ) : (
            <EmptyState
              icon={Inbox}
              title="Nenhuma intimação por aqui"
              description="As intimações das suas OABs monitoradas aparecem aqui assim que forem publicadas no DJEN."
            />
          )}
        </section>
      ) : (
        <>
          <ul className="intimacoes-lista" aria-label="Intimações">
            {intimacoes.map(intimacao => (
              <IntimacaoItem
                key={intimacao.id}
                intimacao={intimacao}
                hoje={hoje}
                focarAoMontar={focarAlvo ? intimacao.id === alvo : intimacao.id === ultimaCarga?.primeiraNova}
                abertaAoMontar={intimacao.id === alvo}
                onPrazoCriado={prazo => adicionarPrazo(intimacao.id, prazo)}
                onPrazoEditado={prazo => atualizarPrazo(intimacao.id, prazo)}
                onPrazoRemovido={prazo => removerPrazo(intimacao.id, prazo.id)}
              />
            ))}
          </ul>

          <div className="intimacoes-rodape">
            {erroAoCarregarMais && (
              <div className="alert-error justify-between flex-wrap w-full mb-0">
                <span>{erroAoCarregarMais}</span>
                {/* Monta no lugar do "Carregar mais", que sai da tela: o foco vem para
                    cá. Na nova tentativa fica montado, com aria-disabled, e o foco fica. */}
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
              // aria-disabled em vez de disabled: o botão desabilitado perderia o
              // foco durante a carga. O hook ignora o clique repetido.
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
          </div>
        </>
      )}
    </Layout>
  );
}

const LARGURAS = [['w-12', 'w-1/3', 'w-2/5'], ['w-12', 'w-1/4', 'w-1/3'], ['w-12', 'w-2/5', 'w-1/4']];

function ListaCarregando() {
  return (
    <section className="intimacoes-lista" aria-busy="true">
      <p className="sr-only" role="status">Carregando intimações</p>
      {Array.from({ length: 5 }).map((_, i) => {
        const [selo, numero, cliente] = LARGURAS[i % LARGURAS.length];
        return (
          <div key={i} className="flex items-start gap-4 p-4 border-b border-lawfy-border-soft last:border-b-0" aria-hidden="true">
            <div className="flex-1 flex flex-col gap-2">
              <div className={`skeleton h-4 ${selo}`} />
              <div className={`skeleton h-3.5 ${numero}`} />
              <div className={`skeleton h-3.5 ${cliente}`} />
            </div>
            <div className="skeleton h-3.5 w-20" />
          </div>
        );
      })}
    </section>
  );
}

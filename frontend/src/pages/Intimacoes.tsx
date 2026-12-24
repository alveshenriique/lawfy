import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Inbox, RotateCw } from 'lucide-react';
import { Layout } from '../components/layout/Layout';
import { EmptyState } from '../components/ui/EmptyState';
import { IntimacaoItem } from '../components/ui/IntimacaoItem';
import { useIntimacoes } from '../hooks/useIntimacoes';
import { hojeEmSaoPaulo } from '../utils/formatters';
import { estadoDaBusca, focoSoNoAlvo } from '../utils/intimacao';

// Caixa de intimações, só leitura: lista as comunicações do DJEN das OABs da
// usuária, das mais recentes para as mais antigas, com o detalhe de cada uma.
export function Intimacoes() {
  const {
    intimacoes, loading, carregandoMais, temMais, error, erroAoCarregarMais, ultimaCarga, pagina, refresh, carregarMais,
    adicionarPrazo, atualizarPrazo, removerPrazo,
  } = useIntimacoes();
  const hoje = hojeEmSaoPaulo();

  // Vindo da agenda de prazos (?intimacao=id): a intimação abre e recebe o foco.
  // Ela pode estar além da primeira página, então a lista carrega até achar,
  // até acabar ou até o limite de páginas da busca. A rota GET /intimacoes/:id,
  // no backlog, troca esta busca por uma leitura direta.
  const [params, setParams] = useSearchParams();
  const alvo = params.get('intimacao');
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

  return (
    <Layout>
      <header className="page-header-actions">
        <div>
          <h2 className="page-title">Intimações</h2>
          <p className="page-subtitle">Comunicações do DJEN das OABs que você monitora.</p>
        </div>
      </header>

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
          <EmptyState
            icon={Inbox}
            title="Nenhuma intimação por aqui"
            description="As intimações das suas OABs monitoradas aparecem aqui assim que forem publicadas no DJEN."
          />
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

import type { KeyboardEvent, ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';

// Card de estatística do dashboard: ícone e rótulo, o número grande e uma
// sublinha. Sem valor (a fonte falhou), mostra "—" e o erro no lugar da sublinha.
// Com destino, o card inteiro é um link: clique, Enter ou Espaço, e o leitor de
// tela ouve para onde vai. Sem destino, é só leitura, sem cara de clicável.

export type CorDoIcone = 'blue' | 'teal' | 'red' | 'green';

interface Props {
  icone: ReactNode;
  cor: CorDoIcone;
  rotulo: string;
  // Rota e nome da tela, para o leitor de tela: "abre Prazos".
  destino?: { para: string; nome: string };
  loading: boolean;
  valor: ReactNode | null;
  sublinha: ReactNode;
  erro?: string | null;
}

export function CardDeEstatistica({ icone, cor, rotulo, destino, loading, valor, sublinha, erro }: Props) {
  const navigate = useNavigate();

  if (loading) {
    return (
      <article className="stat-card">
        <div className="stat-card-top">
          <div className="skeleton w-9 h-9 rounded-lg" />
          <div className="skeleton h-3 w-24" />
        </div>
        <div className="skeleton h-8 w-20 mt-1 mb-2" />
        <div className="skeleton h-3 w-28" />
      </article>
    );
  }

  const conteudo = (
    <>
      <div className="stat-card-top">
        <div className={`stat-icon stat-icon-${cor}`}>{icone}</div>
        <p className="stat-label">{rotulo}</p>
      </div>
      <h4 className="stat-value">{valor ?? '—'}</h4>
      <span className="stat-indicator">{valor === null ? (erro ?? 'Não foi possível carregar.') : sublinha}</span>
    </>
  );

  if (!destino) return <article className="stat-card">{conteudo}</article>;

  const ir = () => navigate(destino.para);
  const teclar = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    // Sem isto o Espaço rola a página.
    e.preventDefault();
    ir();
  };

  return (
    <article className="stat-card stat-card-link" role="link" tabIndex={0} onClick={ir} onKeyDown={teclar}>
      {conteudo}
      <span className="sr-only">, abre {destino.nome}</span>
    </article>
  );
}

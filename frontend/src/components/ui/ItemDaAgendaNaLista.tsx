import { useId } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronDown } from 'lucide-react';
import type { ItemDaAgenda } from '../../utils/calendario';
import { tagDoVencimento } from '../../utils/agenda';
import { horarioDoCompromisso, idDoVerDados, ROTULO_DO_TIPO } from '../../utils/compromisso';
import { DetalheDoCompromisso, type AcoesDoCompromisso } from './DetalheDoCompromisso';

interface ItemDaAgendaNaListaProps {
  item: ItemDaAgenda;
  // 'YYYY-MM-DD' de São Paulo, para a etiqueta de vencimento do prazo.
  hoje: string;
  // Editar e excluir o compromisso, pela página.
  acoes: AcoesDoCompromisso;
}

// Um item da página da Agenda. O prazo leva à origem dele; o compromisso abre
// o detalhe no lugar, com editar e excluir.
export function ItemDaAgendaNaLista({ item, hoje, acoes }: ItemDaAgendaNaListaProps) {
  if (item.tipo === 'prazo') {
    const tag = tagDoVencimento(item.data, hoje);
    const intimacao = item.prazo.intimacao;
    return (
      <li className="agenda-item agenda-item-prazo">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="agenda-item-tipo">Prazo</span>
          <span className={`dashboard-tag ${tag.classe}`}>{tag.rotulo}</span>
        </span>
        <span className="agenda-item-titulo">{item.titulo}</span>
        {intimacao?.processos?.clientes?.nome && (
          <span className="prazo-detalhe">{intimacao.processos.clientes.nome}</span>
        )}
        <Link className="intimacao-link mt-1" to={item.destino}>
          {intimacao ? 'Ver na intimação' : 'Ver em Prazos'}
          <span className="sr-only">: {item.titulo}</span>
          <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </li>
    );
  }
  return <CompromissoNaLista item={item} acoes={acoes} />;
}

function CompromissoNaLista({ item, acoes }: { item: Extract<ItemDaAgenda, { tipo: 'compromisso' }>; acoes: AcoesDoCompromisso }) {
  const idDados = useId();
  const c = item.compromisso;
  const aberto = acoes.detalheAberto === c.id;

  return (
    <li className="agenda-item agenda-item-compromisso">
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="agenda-item-tipo">{ROTULO_DO_TIPO[c.tipo]}</span>
        <span className="agenda-item-hora">{horarioDoCompromisso(c)}</span>
      </span>
      <span className="agenda-item-titulo">{c.titulo}</span>
      <button
        id={idDoVerDados(c.id)}
        type="button"
        className="intimacao-link mt-1"
        aria-expanded={aberto}
        aria-controls={idDados}
        onClick={() => acoes.alternarDetalhe(c.id)}
      >
        {aberto ? 'Ocultar dados' : 'Ver dados'}
        <span className="sr-only">: {c.titulo}</span>
        <ChevronDown size={14} aria-hidden="true" className={aberto ? 'rotate-180' : undefined} />
      </button>
      {aberto && <DetalheDoCompromisso id={idDados} compromisso={c} acoes={acoes} />}
    </li>
  );
}

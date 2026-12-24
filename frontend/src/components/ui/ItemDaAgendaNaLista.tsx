import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronDown } from 'lucide-react';
import type { ItemDaAgenda } from '../../utils/calendario';
import { tagDoVencimento } from '../../utils/agenda';
import { horarioDoCompromisso, ROTULO_DO_TIPO, textoDoLembrete } from '../../utils/compromisso';

interface ItemDaAgendaNaListaProps {
  item: ItemDaAgenda;
  // 'YYYY-MM-DD' de São Paulo, para a etiqueta de vencimento do prazo.
  hoje: string;
}

// Um item da página da Agenda, só leitura. O prazo leva à origem dele; o
// compromisso abre os dados no lugar, até a edição chegar.
export function ItemDaAgendaNaLista({ item, hoje }: ItemDaAgendaNaListaProps) {
  if (item.tipo === 'prazo') {
    const tag = tagDoVencimento(item.data, hoje);
    const intimacao = item.prazo.intimacao;
    return (
      <li className="agenda-item agenda-item-prazo">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="agenda-item-tipo">Prazo</span>
          <span className={tag.classe}>{tag.rotulo}</span>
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
  return <CompromissoNaLista item={item} />;
}

function CompromissoNaLista({ item }: { item: Extract<ItemDaAgenda, { tipo: 'compromisso' }> }) {
  const [aberto, setAberto] = useState(false);
  const idDados = useId();
  const c = item.compromisso;
  const vinculo = c.processoId !== null ? 'Processo vinculado' : c.clienteId !== null ? 'Cliente vinculado' : 'Sem vínculo';

  return (
    <li className="agenda-item agenda-item-compromisso">
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="agenda-item-tipo">{ROTULO_DO_TIPO[c.tipo]}</span>
        <span className="agenda-item-hora">{horarioDoCompromisso(c)}</span>
      </span>
      <span className="agenda-item-titulo">{c.titulo}</span>
      <button
        type="button"
        className="intimacao-link mt-1"
        aria-expanded={aberto}
        aria-controls={idDados}
        onClick={() => setAberto(a => !a)}
      >
        {aberto ? 'Ocultar dados' : 'Ver dados'}
        <span className="sr-only">: {c.titulo}</span>
        <ChevronDown size={14} aria-hidden="true" className={aberto ? 'rotate-180' : undefined} />
      </button>
      {aberto && (
        <dl id={idDados} className="agenda-item-dados">
          <div><dt>Local</dt><dd>{c.local ?? 'Sem local'}</dd></div>
          <div><dt>Lembrete</dt><dd>{textoDoLembrete(c.lembreteDias)}</dd></div>
          <div><dt>Vínculo</dt><dd>{vinculo}</dd></div>
          {c.descricao && <div className="sm:col-span-2"><dt>Descrição</dt><dd className="whitespace-pre-line">{c.descricao}</dd></div>}
        </dl>
      )}
    </li>
  );
}

import { useClientes } from '../../hooks/useClientes';
import { useProcessos } from '../../hooks/useProcessos';
import type { Compromisso } from '../../types/compromisso';
import { opcoesDeClientes, opcoesDeProcessos, textoDoLembrete } from '../../utils/compromisso';
import { formatarDataIso } from '../../utils/formatters';
import { Button } from './Button';

// O que a página oferece ao item: o detalhe aberto, um por vez, e abrir o
// editar ou o excluir de um compromisso. O fluxo mora na página, para o modal
// e o erro sobreviverem à recarga que tira o item da agenda.
export interface AcoesDoCompromisso {
  detalheAberto: string | null;
  alternarDetalhe: (id: string) => void;
  // abriu: o botão que recebe o foco de volta quando a ação fecha sem gravar.
  editar: (compromisso: Compromisso, abriu: HTMLElement) => void;
  excluir: (compromisso: Compromisso, abriu: HTMLElement) => void;
}

interface DetalheDoCompromissoProps {
  id: string;
  compromisso: Compromisso;
  acoes: AcoesDoCompromisso;
}

// Os dados do compromisso, só leitura, com Editar e Excluir.
export function DetalheDoCompromisso({ id, compromisso: c, acoes }: DetalheDoCompromissoProps) {
  return (
    <div id={id}>
      <dl className="agenda-item-dados">
        <div><dt>Data</dt><dd>{formatarDataIso(c.data)}</dd></div>
        <div><dt>Local</dt><dd>{c.local ?? 'Sem local'}</dd></div>
        <div><dt>Lembrete</dt><dd>{textoDoLembrete(c.lembreteDias)}</dd></div>
        <div><dt>Vínculo</dt><dd><VinculoDoCompromisso compromisso={c} /></dd></div>
        {c.descricao && <div className="sm:col-span-2"><dt>Descrição</dt><dd className="whitespace-pre-line">{c.descricao}</dd></div>}
      </dl>
      <div className="agenda-acoes">
        <Button type="button" variant="secondary" fullWidth={false} onClick={e => acoes.editar(c, e.currentTarget)}>
          Editar<span className="sr-only">: {c.titulo}</span>
        </Button>
        <Button type="button" variant="secondary" fullWidth={false} onClick={e => acoes.excluir(c, e.currentTarget)}>
          Excluir<span className="sr-only">: {c.titulo}</span>
        </Button>
      </div>
    </div>
  );
}

// O vínculo pelo nome, com o mesmo rótulo do form. Só a lista do vínculo que
// existe é pedida. Fora da lista (o RLS não o mostra mais), "não disponível",
// sem mostrar nada do que foi gravado.
function VinculoDoCompromisso({ compromisso: c }: { compromisso: Compromisso }) {
  if (c.processoId !== null) return <NomeDoProcesso id={c.processoId} />;
  if (c.clienteId !== null) return <NomeDoCliente id={c.clienteId} />;
  return 'Sem vínculo';
}

function NomeDoProcesso({ id }: { id: number }) {
  const { processos, loading, error } = useProcessos();
  if (loading) return 'Carregando o processo…';
  if (error) return 'Processo vinculado (não foi possível carregar o nome)';
  const opcao = opcoesDeProcessos(processos).find(o => o.id === id);
  return opcao ? `Processo: ${opcao.rotulo}` : 'Processo não disponível';
}

function NomeDoCliente({ id }: { id: number }) {
  const { clientes, loading, error } = useClientes();
  if (loading) return 'Carregando o cliente…';
  if (error) return 'Cliente vinculado (não foi possível carregar o nome)';
  const opcao = opcoesDeClientes(clientes).find(o => o.id === id);
  return opcao ? `Cliente: ${opcao.rotulo}` : 'Cliente não disponível';
}

import { useRef, useState } from 'react';
import { Info } from 'lucide-react';
import { useClientes } from '../../hooks/useClientes';
import { useProcessos } from '../../hooks/useProcessos';
import type { CompromissoValidado } from '../../lib/validations/compromisso';
import type { Compromisso, DadosDoCompromisso } from '../../types/compromisso';
import {
  opcoesDeClientes, opcoesDeProcessos, valoresDoCompromisso, type ErroAoSalvarCompromisso, type ResultadoDaGravacao,
} from '../../utils/compromisso';
import { FormDeCompromisso } from './FormDeCompromisso';
import { Modal } from './Modal';

interface ModalDeCompromissoProps {
  // O compromisso que está sendo editado; sem ele, o modal cria um novo.
  compromisso?: Compromisso;
  // criar ou atualizar do useCompromissos: grava e já recarrega a agenda.
  onSalvar: (dados: DadosDoCompromisso) => Promise<ResultadoDaGravacao>;
  // Gravou: quem abriu fecha o modal e avisa.
  onSalvo: (compromisso: Compromisso) => void;
  onFechar: () => void;
}

// Modal de criar ou editar compromisso. Só monta aberto: os processos e os
// clientes do vínculo são pedidos quando a usuária abre o form, não a cada
// visita à Agenda. A trava e o erro do envio moram aqui, não no form, como no prazo.
export function ModalDeCompromisso({ compromisso, onSalvar, onSalvo, onFechar }: ModalDeCompromissoProps) {
  const titulo = compromisso ? 'Editar Compromisso' : 'Novo Compromisso';
  const { processos, loading: carregandoProcessos, error: erroDosProcessos } = useProcessos();
  const { clientes, loading: carregandoClientes, error: erroDosClientes } = useClientes();
  const [enviando, setEnviando] = useState(false);
  // Trava síncrona: um segundo clique ou Enter antes do re-render não cria outro compromisso.
  const enviandoRef = useRef(false);
  const [erro, setErro] = useState<string | null>(null);

  // Devolve os erros por campo, para o form marcar; vazio quando gravou.
  async function enviar(dados: CompromissoValidado): Promise<ErroAoSalvarCompromisso['campos']> {
    if (enviandoRef.current) return {};
    enviandoRef.current = true;
    setEnviando(true);
    setErro(null);
    let resultado: ResultadoDaGravacao;
    try {
      resultado = await onSalvar(dados);
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
    // A mensagem geral fica acima dos botões; sem resposta, ela já avisa que o
    // compromisso pode ter sido salvo e pede para conferir a agenda.
    if (!resultado.ok) {
      setErro(resultado.erro.mensagem);
      return resultado.erro.campos;
    }
    onSalvo(resultado.compromisso);
    return {};
  }

  // Fechar no meio do envio deixaria a gravação sem resposta na tela.
  function fechar() {
    if (enviandoRef.current) return;
    onFechar();
  }

  return (
    <Modal isOpen onClose={fechar} title={titulo} size="lg">
      {(erroDosProcessos || erroDosClientes) && (
        <p className="prazo-aviso mb-4">
          <Info size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
          <span>
            Não foi possível carregar {erroDosProcessos && erroDosClientes ? 'os processos e os clientes' : erroDosProcessos ? 'os processos' : 'os clientes'} para
            o vínculo. Você pode salvar o compromisso sem vínculo.
          </span>
        </p>
      )}
      <FormDeCompromisso
        titulo={titulo}
        valoresIniciais={compromisso && valoresDoCompromisso(compromisso)}
        processos={opcoesDeProcessos(processos)}
        clientes={opcoesDeClientes(clientes)}
        processosCarregados={!carregandoProcessos && !erroDosProcessos}
        clientesCarregados={!carregandoClientes && !erroDosClientes}
        enviando={enviando}
        erro={erro}
        onEnviar={enviar}
        onFormInvalido={() => setErro(null)}
        onCancelar={fechar}
      />
    </Modal>
  );
}

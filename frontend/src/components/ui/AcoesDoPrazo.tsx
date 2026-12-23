import { useRef, useState, type ReactNode } from 'react';
import { prazosService } from '../../services/prazos';
import type { PrazoDaIntimacao } from '../../types/intimacao';
import type { PrazoValidado } from '../../lib/validations/prazo';
import { formatarDataIso } from '../../utils/formatters';
import {
  erroAoEditarPrazo, erroAoRemoverPrazo, paraEdicaoDePrazo, respostaDoErro, valoresDoPrazo,
  type ErroAoAbrirPrazo,
} from '../../utils/prazo';
import { Button } from './Button';
import { ConfirmacaoDoPrazo } from './ConfirmacaoDoPrazo';
import { FormDePrazo } from './FormDePrazo';

type Acao = 'editar' | 'excluir';

interface AcoesDoPrazoProps {
  prazo: PrazoDaIntimacao;
  // Já gravado: as datas e o selo vêm recalculados do servidor.
  onEditado: (atualizado: PrazoDaIntimacao) => void;
  // Já apagado: quem lista tira o prazo, e com ele este componente.
  onRemovido: (prazo: PrazoDaIntimacao) => void;
  // Ações da tela na mesma linha, antes de Editar e Excluir, como marcar
  // cumprido na agenda. Somem enquanto a edição ou a exclusão está aberta.
  outrasAcoes?: ReactNode;
  // Outra confirmação do item está aberta: nada aparece, e o estado fica.
  oculto?: boolean;
}

// Editar e excluir um prazo, no lugar, na agenda e na intimação. Editar abre o
// form de prazo com os valores atuais; excluir pede confirmação no item.
export function AcoesDoPrazo({ prazo, onEditado, onRemovido, outrasAcoes, oculto = false }: AcoesDoPrazoProps) {
  const [acao, setAcao] = useState<Acao | null>(null);
  // Foco de volta no botão que abriu a ação, quando ela fecha.
  const [focarBotao, setFocarBotao] = useState<Acao | null>(null);
  const [enviando, setEnviando] = useState(false);
  // Trava síncrona: um segundo clique antes do re-render não manda outro pedido.
  const enviandoRef = useRef(false);
  const [erro, setErro] = useState<string | null>(null);

  function abrir(nova: Acao) {
    setErro(null);
    setFocarBotao(null);
    setAcao(nova);
  }

  function fechar() {
    if (enviandoRef.current || !acao) return;
    setErro(null);
    setFocarBotao(acao);
    setAcao(null);
  }

  // Devolve os erros por campo, para o form marcar; vazio quando deu certo.
  async function editar(dados: PrazoValidado): Promise<ErroAoAbrirPrazo['campos']> {
    if (enviandoRef.current) return {};
    enviandoRef.current = true;
    setEnviando(true);
    setErro(null);
    let atualizado: PrazoDaIntimacao;
    try {
      atualizado = await prazosService.editar(prazo.id, paraEdicaoDePrazo(dados));
    } catch (e) {
      console.error(e);
      const { mensagem, campos } = erroAoEditarPrazo(respostaDoErro(e));
      setErro(mensagem);
      return campos;
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
    // Fora do try: uma falha daqui não pode virar erro de uma edição já gravada.
    setAcao(null);
    setFocarBotao('editar');
    onEditado(atualizado);
    return {};
  }

  async function excluir() {
    if (enviandoRef.current) return;
    enviandoRef.current = true;
    setEnviando(true);
    setErro(null);
    try {
      await prazosService.remover(prazo.id);
    } catch (e) {
      console.error(e);
      setErro(erroAoRemoverPrazo(respostaDoErro(e)));
      return;
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
    onRemovido(prazo);
  }

  if (oculto) return null;

  if (acao === 'editar') {
    return (
      <div className="mt-2">
        <FormDePrazo
          titulo="Editar prazo"
          valoresIniciais={valoresDoPrazo(prazo)}
          enviando={enviando}
          erro={erro}
          onEnviar={editar}
          onFormInvalido={() => setErro(null)}
          onCancelar={fechar}
        />
      </div>
    );
  }

  if (acao === 'excluir') {
    return (
      <ConfirmacaoDoPrazo
        pergunta={`Excluir o prazo que vence em ${formatarDataIso(prazo.data_fim)}?`}
        detalhe="Ele sai da agenda e da intimação. Não dá para desfazer."
        rotuloConfirmar="Sim, excluir"
        perigo
        enviando={enviando}
        erro={erro}
        onCancelar={fechar}
        onConfirmar={excluir}
      />
    );
  }

  return (
    <div className="agenda-acoes">
      {outrasAcoes}
      <Button type="button" variant="secondary" fullWidth={false} autoFocus={focarBotao === 'editar'} onClick={() => abrir('editar')}>
        Editar
      </Button>
      <Button type="button" variant="secondary" fullWidth={false} autoFocus={focarBotao === 'excluir'} onClick={() => abrir('excluir')}>
        Excluir
      </Button>
    </div>
  );
}

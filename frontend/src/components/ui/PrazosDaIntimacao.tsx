import { useEffect, useId, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { intimacoesService } from '../../services/intimacoes';
import type { Intimacao, PrazoDaIntimacao } from '../../types/intimacao';
import type { PrazoValidado } from '../../lib/validations/prazo';
import { formatarDataIso } from '../../utils/formatters';
import {
  erroAoAbrirPrazo, paraNovoPrazo, respostaDoErro, resumoDoPrazo, situacaoDoPrazo,
  type ErroAoAbrirPrazo,
} from '../../utils/prazo';
import { AcoesDoPrazo } from './AcoesDoPrazo';
import { Button } from './Button';
import { FormDePrazo } from './FormDePrazo';
import { SeloDoCalendario } from './SeloDoCalendario';

interface PrazosDaIntimacaoProps {
  intimacao: Intimacao;
  // 'YYYY-MM-DD' de São Paulo, para marcar o prazo aberto já vencido.
  hoje: string;
  onPrazoCriado: (prazo: PrazoDaIntimacao) => void;
  onPrazoEditado: (prazo: PrazoDaIntimacao) => void;
  onPrazoRemovido: (prazo: PrazoDaIntimacao) => void;
}

// Prazos de uma intimação, no detalhe dela: os que já existem e o form de abrir
// outro. Uma intimação pode ter vários prazos, então o botão fica sempre ali.
export function PrazosDaIntimacao({
  intimacao, hoje, onPrazoCriado, onPrazoEditado, onPrazoRemovido,
}: PrazosDaIntimacaoProps) {
  const idTitulo = useId();
  const tituloRef = useRef<HTMLHeadingElement>(null);
  // Aviso da última edição ou exclusão, para o leitor de tela.
  const [aviso, setAviso] = useState('');
  const [formAberto, setFormAberto] = useState(false);
  // Foco de volta no "Abrir prazo" quando o form fecha sem criar.
  const [focarBotao, setFocarBotao] = useState(false);
  const [idDoNovo, setIdDoNovo] = useState<string | null>(null);
  const novoRef = useRef<HTMLLIElement>(null);

  const prazos = [...intimacao.prazos].sort((a, b) => a.data_fim.localeCompare(b.data_fim));

  // O prazo recém-criado recebe o foco, e o leitor de tela lê o vencimento dele.
  useEffect(() => {
    if (idDoNovo) novoRef.current?.focus();
  }, [idDoNovo]);

  // A trava e o erro do envio moram aqui, não no form: a seção segue montada
  // com o form fechado e com o detalhe da intimação escondido.
  const [enviando, setEnviando] = useState(false);
  // Trava síncrona: um segundo clique ou Enter antes do re-render não cria outro prazo.
  const enviandoRef = useRef(false);
  const [erro, setErro] = useState<string | null>(null);

  // Devolve os erros por campo, para o form marcar; vazio quando deu certo.
  async function criar(dados: PrazoValidado): Promise<ErroAoAbrirPrazo['campos']> {
    if (enviandoRef.current) return {};
    enviandoRef.current = true;
    setEnviando(true);
    setErro(null);
    let prazo: PrazoDaIntimacao;
    try {
      prazo = await intimacoesService.criarPrazo(intimacao.id, paraNovoPrazo(dados));
    } catch (e) {
      console.error(e);
      const { mensagem, campos } = erroAoAbrirPrazo(respostaDoErro(e));
      setErro(mensagem);
      return campos;
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
    // Fora do try: uma falha daqui não pode virar "erro ao abrir" de um prazo já gravado.
    onPrazoCriado(prazo);
    setIdDoNovo(prazo.id);
    setFormAberto(false);
    return {};
  }

  return (
    <section className="prazos-secao" aria-labelledby={idTitulo}>
      <h3 id={idTitulo} ref={tituloRef} tabIndex={-1} className="cliente-detalhe-label outline-none">Prazos</h3>
      <p className="sr-only" role="status">{aviso}</p>

      {prazos.length > 0 ? (
        <ul className="prazos-lista">
          {prazos.map(prazo => {
            const resumo = resumoDoPrazo(prazo);
            const situacao = situacaoDoPrazo(prazo, hoje);
            const novo = prazo.id === idDoNovo;
            return (
              <li
                key={prazo.id}
                ref={novo ? novoRef : undefined}
                tabIndex={novo ? -1 : undefined}
                className={`prazo-item ${novo ? 'prazo-item-novo' : ''}`}
              >
                {novo && <span className="prazo-novo-tag">Prazo aberto agora</span>}
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="prazo-vencimento">{resumo.vencimento}</span>
                  <span className={`badge-prazo badge-prazo-${situacao.tipo}`}>{situacao.rotulo}</span>
                  <SeloDoCalendario confirmado={prazo.calendario_confirmado} />
                </span>
                <span className="prazo-detalhe">{resumo.detalhe}</span>
                {prazo.descricao && <span className="prazo-texto">{prazo.descricao}</span>}
                {prazo.responsavel && (
                  <span className="prazo-texto">
                    <span className="text-lawfy-text-soft">Responsável: </span>{prazo.responsavel}
                  </span>
                )}
                <AcoesDoPrazo
                  prazo={prazo}
                  onEditado={atualizado => {
                    onPrazoEditado(atualizado);
                    setAviso(`Prazo atualizado: vence em ${formatarDataIso(atualizado.data_fim)}.`);
                  }}
                  onRemovido={removido => {
                    onPrazoRemovido(removido);
                    setAviso(`Prazo de ${formatarDataIso(removido.data_fim)} excluído.`);
                    // O item some com o foco dentro: o foco vai para o título da seção.
                    tituloRef.current?.focus();
                  }}
                />
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-lawfy-text-soft">Nenhum prazo aberto para esta intimação.</p>
      )}

      {formAberto ? (
        <FormDePrazo
          titulo="Abrir prazo"
          enviando={enviando}
          erro={erro}
          onEnviar={criar}
          onFormInvalido={() => setErro(null)}
          onCancelar={() => {
            if (enviandoRef.current) return;
            setErro(null);
            setFormAberto(false);
            setFocarBotao(true);
          }}
        />
      ) : (
        <div className="prazo-abrir">
          <Button
            type="button"
            variant="secondary"
            fullWidth={false}
            autoFocus={focarBotao}
            onClick={() => { setFormAberto(true); setFocarBotao(false); setIdDoNovo(null); }}
          >
            <span className="inline-flex items-center gap-2">
              <Plus size={16} aria-hidden="true" />
              Abrir prazo
            </span>
          </Button>
        </div>
      )}
    </section>
  );
}

import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { prazosService } from '../../services/prazos';
import type { PrazoDaAgenda, PrazoDaIntimacao } from '../../types/intimacao';
import { erroAoMarcarPrazo } from '../../utils/agenda';
import { formatarDataIso } from '../../utils/formatters';
import { numeroDoProcesso } from '../../utils/intimacao';
import { respostaDoErro, resumoDoPrazo, situacaoDoPrazo } from '../../utils/prazo';
import { Button } from './Button';
import { SeloDoCalendario } from './SeloDoCalendario';

export type Conclusao = 'cumprido' | 'perdido';

const ROTULO: Record<Conclusao, string> = { cumprido: 'cumprido', perdido: 'perdido' };
const DESTINO: Record<Conclusao, string> = { cumprido: 'Cumpridos', perdido: 'Perdidos' };

interface PrazoDaAgendaItemProps {
  prazo: PrazoDaAgenda;
  // 'YYYY-MM-DD' de São Paulo, para o selo saber se o prazo aberto já venceu.
  hoje: string;
  // Recebe o foco ao montar: o primeiro prazo de um "carregar mais".
  focarAoMontar?: boolean;
  // Já gravado: a agenda tira o prazo dos abertos e avisa a mudança.
  onAtualizado: (prazo: PrazoDaIntimacao, conclusao: Conclusao) => void;
}

// Um prazo da agenda: vencimento, situação, o contexto da intimação e, se
// aberto, as ações de marcar cumprido ou perdido, com confirmação no lugar.
export function PrazoDaAgendaItem({ prazo, hoje, focarAoMontar = false, onAtualizado }: PrazoDaAgendaItemProps) {
  const idPergunta = useId();
  const itemRef = useRef<HTMLLIElement>(null);

  const [confirmando, setConfirmando] = useState<Conclusao | null>(null);
  // Foco de volta no botão que abriu a confirmação, quando ela é cancelada.
  const [focarBotao, setFocarBotao] = useState<Conclusao | null>(null);
  const [enviando, setEnviando] = useState(false);
  // Trava síncrona: um segundo clique antes do re-render não manda outro PATCH.
  const enviandoRef = useRef(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (focarAoMontar) itemRef.current?.focus();
  }, [focarAoMontar]);

  const resumo = resumoDoPrazo(prazo);
  const situacao = situacaoDoPrazo(prazo, hoje);
  const intimacao = prazo.intimacao;
  const numero = intimacao ? numeroDoProcesso(intimacao) : null;
  const cliente = intimacao?.processos?.clientes?.nome ?? null;
  const vencimento = formatarDataIso(prazo.data_fim);

  function abrirConfirmacao(conclusao: Conclusao) {
    setErro(null);
    setFocarBotao(null);
    setConfirmando(conclusao);
  }

  function cancelar() {
    if (enviandoRef.current || !confirmando) return;
    setErro(null);
    setFocarBotao(confirmando);
    setConfirmando(null);
  }

  async function confirmar() {
    if (enviandoRef.current || !confirmando) return;
    enviandoRef.current = true;
    setEnviando(true);
    setErro(null);
    let atualizado: PrazoDaIntimacao;
    try {
      atualizado = await prazosService.atualizarStatus(prazo.id, confirmando);
    } catch (e) {
      console.error(e);
      setErro(erroAoMarcarPrazo(respostaDoErro(e)));
      return;
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
    // Fora do try: uma falha daqui não pode virar erro de uma mudança já gravada.
    // O prazo sai da lista de abertos, e com ele este item.
    onAtualizado(atualizado, confirmando);
  }

  return (
    <li ref={itemRef} tabIndex={-1} className="agenda-item">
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

      <div className="agenda-intimacao">
        {intimacao ? (
          <>
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {intimacao.sigla_tribunal && (
                <span className="badge-tipo badge-tipo-judicial">{intimacao.sigla_tribunal}</span>
              )}
              <span className="text-xs font-semibold text-lawfy-text-soft">
                {intimacao.tipo_comunicacao ?? 'Comunicação'}
              </span>
            </span>
            <span className="intimacao-numero">{numero ?? 'Processo sem número'}</span>
            <span className="intimacao-cliente">
              {intimacao.processos
                ? (cliente ?? 'Processo vinculado, sem cliente visível')
                : 'Sem processo vinculado'}
            </span>
          </>
        ) : (
          <span className="intimacao-cliente">Intimação indisponível</span>
        )}
        {/* Sem a intimação visível, a caixa também não a acharia: nada de link. */}
        {intimacao && (
          <Link className="intimacao-link mt-1" to={`/intimacoes?intimacao=${encodeURIComponent(prazo.intimacao_id)}`}>
            Ver intimação
            <span className="sr-only"> do processo {numero ?? 'sem número'}</span>
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        )}
      </div>

      {prazo.status === 'aberto' && !confirmando && (
        <div className="agenda-acoes">
          <Button
            type="button"
            variant="secondary"
            fullWidth={false}
            autoFocus={focarBotao === 'cumprido'}
            onClick={() => abrirConfirmacao('cumprido')}
          >
            Marcar cumprido
          </Button>
          <Button
            type="button"
            variant="secondary"
            fullWidth={false}
            autoFocus={focarBotao === 'perdido'}
            onClick={() => abrirConfirmacao('perdido')}
          >
            Marcar perdido
          </Button>
        </div>
      )}

      {confirmando && (
        <div
          className="agenda-confirmacao"
          role="group"
          aria-labelledby={idPergunta}
          onKeyDown={e => { if (e.key === 'Escape') cancelar(); }}
        >
          <p id={idPergunta} className="text-sm font-semibold text-lawfy-text">
            Marcar como {ROTULO[confirmando]} o prazo que vence em {vencimento}?
          </p>
          <p className="text-xs text-lawfy-text-soft">
            Ele sai dos prazos abertos e passa para {DESTINO[confirmando]}.
          </p>
          {erro && <div className="alert-error mb-0" role="alert">{erro}</div>}
          <div className="agenda-acoes">
            {/* aria-disabled em vez de disabled: o botão desabilitado perderia o foco. */}
            <Button type="button" variant="secondary" fullWidth={false} aria-disabled={enviando} autoFocus onClick={cancelar}>
              Cancelar
            </Button>
            <Button
              type="button"
              variant={confirmando === 'perdido' ? 'danger' : 'primary'}
              fullWidth={false}
              aria-disabled={enviando}
              onClick={confirmar}
            >
              <span className="inline-flex items-center gap-2">
                {enviando && (
                  <span
                    className="h-4 w-4 animate-spin rounded-full border-2 border-current/30 border-t-current"
                    aria-hidden="true"
                  />
                )}
                {enviando ? 'Salvando…' : `Sim, marcar ${ROTULO[confirmando]}`}
              </span>
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}

import { useId } from 'react';
import { Button } from './Button';

interface ConfirmacaoDoPrazoProps {
  // Rotula o grupo, para o leitor de tela ler a pergunta ao entrar.
  pergunta: string;
  detalhe: string;
  rotuloConfirmar: string;
  // Ação destrutiva: o botão de confirmar sai em vermelho.
  perigo?: boolean;
  enviando: boolean;
  erro: string | null;
  onCancelar: () => void;
  onConfirmar: () => void;
}

// Confirmação no lugar, dentro do item do prazo, sem modal: marcar cumprido ou
// perdido e excluir. O foco entra no Cancelar; Esc cancela.
export function ConfirmacaoDoPrazo({
  pergunta, detalhe, rotuloConfirmar, perigo = false, enviando, erro, onCancelar, onConfirmar,
}: ConfirmacaoDoPrazoProps) {
  const idPergunta = useId();
  return (
    <div
      className="agenda-confirmacao"
      role="group"
      aria-labelledby={idPergunta}
      onKeyDown={e => { if (e.key === 'Escape') onCancelar(); }}
    >
      <p id={idPergunta} className="text-sm font-semibold text-lawfy-text">{pergunta}</p>
      <p className="text-xs text-lawfy-text-soft">{detalhe}</p>
      {erro && <div className="alert-error mb-0" role="alert">{erro}</div>}
      <div className="agenda-acoes">
        {/* aria-disabled em vez de disabled: o botão desabilitado perderia o foco. */}
        <Button type="button" variant="secondary" fullWidth={false} aria-disabled={enviando} autoFocus onClick={onCancelar}>
          Cancelar
        </Button>
        <Button
          type="button"
          variant={perigo ? 'danger' : 'primary'}
          fullWidth={false}
          aria-disabled={enviando}
          onClick={onConfirmar}
        >
          <span className="inline-flex items-center gap-2">
            {enviando && (
              <span
                className="h-4 w-4 animate-spin rounded-full border-2 border-current/30 border-t-current"
                aria-hidden="true"
              />
            )}
            {enviando ? 'Salvando…' : rotuloConfirmar}
          </span>
        </Button>
      </div>
    </div>
  );
}

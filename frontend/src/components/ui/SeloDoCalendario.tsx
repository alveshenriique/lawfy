import { useId } from 'react';

export const DICA_PRELIMINAR =
  'Vencimento calculado sem calendário forense confirmado para todo o período; pode ser mais cedo que o definitivo.';

// Selo do calendário que valeu na criação do prazo (migration 008). Confirmado:
// calendário oficial do tribunal em todos os anos do prazo. Preliminar: não; a
// dica abre no hover e no foco, e o leitor de tela a lê como descrição do selo.
export function SeloDoCalendario({ confirmado }: { confirmado: boolean }) {
  const idDica = useId();
  if (confirmado) {
    return <span className="badge-prazo badge-calendario-confirmado">Prazo confirmado</span>;
  }
  return (
    <span className="selo-dica">
      {/* Focável para a dica abrir pelo teclado; Esc tira o foco e a fecha. */}
      <span
        className="badge-prazo badge-calendario-preliminar"
        tabIndex={0}
        aria-describedby={idDica}
        onKeyDown={e => { if (e.key === 'Escape') e.currentTarget.blur(); }}
      >
        Prazo preliminar
      </span>
      <span id={idDica} role="tooltip" className="selo-dica-texto">{DICA_PRELIMINAR}</span>
    </span>
  );
}

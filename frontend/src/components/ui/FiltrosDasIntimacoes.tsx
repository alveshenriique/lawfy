import { CalendarRange } from 'lucide-react';
import type { FiltrosDaCaixa } from '../../types/intimacao';
import { FILTROS_VAZIOS, temFiltro } from '../../utils/intimacao';

interface FiltrosDasIntimacoesProps {
  filtros: FiltrosDaCaixa;
  // Período ao contrário (erroDosFiltros): aparece sob as datas.
  erro: string | null;
  onMudar: (filtros: FiltrosDaCaixa) => void;
}

const ID_DO_ERRO = 'filtros-intimacoes-erro';

// Controles da caixa de intimações: tribunal, situação do prazo e período de
// disponibilização, no molde da barra de filtros do Financeiro. Cada mudança
// sobe inteira; quem usa decide quando vai para a API.
export function FiltrosDasIntimacoes({ filtros, erro, onMudar }: FiltrosDasIntimacoesProps) {
  const mudar = <K extends keyof FiltrosDaCaixa>(chave: K, valor: FiltrosDaCaixa[K]) =>
    onMudar({ ...filtros, [chave]: valor });

  return (
    <div className="mb-4" role="group" aria-label="Filtros das intimações">
      <div className="search-bar mb-0">
        <select
          className="search-filter"
          aria-label="Tribunal"
          value={filtros.tribunal}
          onChange={e => mudar('tribunal', e.target.value as FiltrosDaCaixa['tribunal'])}
        >
          <option value="">Todos os tribunais</option>
          <option value="TJMG">TJMG</option>
          <option value="TRF6">TRF6</option>
        </select>
        <select
          className="search-filter"
          aria-label="Prazo"
          value={filtros.prazo}
          onChange={e => mudar('prazo', e.target.value as FiltrosDaCaixa['prazo'])}
        >
          <option value="">Com e sem prazo</option>
          <option value="com">Com prazo</option>
          <option value="sem">Sem prazo</option>
        </select>
        <div className="flex items-center gap-2 shrink-0">
          <CalendarRange size={15} className="text-lawfy-text-soft shrink-0" aria-hidden="true" />
          <input
            type="date"
            className={`search-filter w-34.5! ${erro ? 'input-error' : ''}`}
            aria-label="Disponibilizada a partir de"
            value={filtros.inicio}
            aria-invalid={erro ? true : undefined}
            aria-describedby={erro ? ID_DO_ERRO : undefined}
            onChange={e => mudar('inicio', e.target.value)}
          />
          <span className="text-lawfy-text-soft text-sm shrink-0">até</span>
          <input
            type="date"
            className={`search-filter w-34.5! ${erro ? 'input-error' : ''}`}
            aria-label="Disponibilizada até"
            value={filtros.fim}
            aria-invalid={erro ? true : undefined}
            aria-describedby={erro ? ID_DO_ERRO : undefined}
            onChange={e => mudar('fim', e.target.value)}
          />
        </div>
        {temFiltro(filtros) && (
          <button
            type="button"
            className="text-sm text-lawfy-text-soft hover:text-lawfy-primary-strong transition-colors shrink-0"
            onClick={() => onMudar(FILTROS_VAZIOS)}
          >
            Limpar filtros
          </button>
        )}
      </div>
      {erro && <p id={ID_DO_ERRO} className="input-error-msg mt-2" role="alert">{erro}</p>}
    </div>
  );
}

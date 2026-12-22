import { useSyncExternalStore } from 'react';
import { assinarClasseDoHtml } from './useCoresTema';

// A chave e os valores são os mesmos do script do index.html, que aplica o tema antes do
// primeiro desenho e segue o sistema enquanto não houver escolha salva.
const CHAVE = 'lawfy-tema';

export type Tema = 'claro' | 'escuro';

function temaAtual(): Tema {
  return document.documentElement.classList.contains('dark') ? 'escuro' : 'claro';
}

export function useTema() {
  const tema = useSyncExternalStore(assinarClasseDoHtml, temaAtual);

  function alternar() {
    const novo: Tema = tema === 'escuro' ? 'claro' : 'escuro';
    try {
      localStorage.setItem(CHAVE, novo);
    } catch {
      // sem localStorage a troca vale só para esta aba
    }
    document.documentElement.classList.toggle('dark', novo === 'escuro');
  }

  return { tema, alternar };
}

import { useSyncExternalStore } from 'react';

// Cores do tema para quem não aceita classe CSS: gráficos SVG do Recharts e o Toaster.
// Os valores vêm das variáveis --lawfy-* do global.css, nunca de hex no código.
export interface CoresTema {
  success: string;
  error: string;
  onStatus: string;
  surface: string;
  border: string;
  borderSoft: string;
  textSoft: string;
}

let cache: { chave: string; cores: CoresTema } | null = null;

// O tema vai trocar por classe no <html>. A leitura é refeita só quando essa classe
// muda, e o objeto fica estável entre renders enquanto ela não muda.
function lerCores(): CoresTema {
  const raiz = document.documentElement;
  if (cache?.chave === raiz.className) return cache.cores;

  const estilo = getComputedStyle(raiz);
  const token = (nome: string) => estilo.getPropertyValue(`--lawfy-${nome}`).trim();
  cache = {
    chave: raiz.className,
    cores: {
      success: token('success'),
      error: token('error'),
      onStatus: token('on-status'),
      surface: token('surface'),
      border: token('border'),
      borderSoft: token('border-soft'),
      textSoft: token('text-soft'),
    },
  };
  return cache.cores;
}

export function assinarClasseDoHtml(aoMudar: () => void) {
  const observador = new MutationObserver(aoMudar);
  observador.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  return () => observador.disconnect();
}

export function useCoresTema(): CoresTema {
  return useSyncExternalStore(assinarClasseDoHtml, lerCores);
}

import { useMemo } from 'react';
import { sanitizarTextoDjen } from '../../utils/intimacao';

// Único ponto que põe HTML do DJEN na tela, sempre sanitizado antes. Texto sem
// marcação nenhuma ganha a classe que preserva o \n como quebra de linha.
export function TextoDjen({ html }: { html: string }) {
  const seguro = useMemo(() => sanitizarTextoDjen(html), [html]);
  const classe = seguro.includes('<') ? 'intimacao-texto' : 'intimacao-texto intimacao-texto-puro';
  return <div className={classe} dangerouslySetInnerHTML={{ __html: seguro }} />;
}

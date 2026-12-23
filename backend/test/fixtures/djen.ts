import { readFileSync } from 'node:fs';
import path from 'node:path';

// Resposta real do DJEN para a OAB 483/MG, de 2026-12-01 a 2026-12-15, com 6
// comunicações, com os nomes de pessoas trocados por fictícios. Uma delas foi
// endereçada a 4 OABs; duas são do mesmo processo.
// Cada chamada devolve uma cópia nova, para um teste não alterar o outro.
export function respostaDjenOab483MG(): { status: string; message: string; count: number; items: Record<string, unknown>[] } {
  return JSON.parse(readFileSync(path.join(__dirname, 'djen-oab-483-mg.json'), 'utf8'));
}

/** Resposta HTTP com corpo JSON, como o fetch devolveria. */
export function respostaJson(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });
}

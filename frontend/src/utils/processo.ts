import type { Processo } from '../types/processo';

// Linhas da coluna "Partes", na mesma regra para a tabela e para a exportação:
// 1. com devedores vinculados, um nome de devedor por linha;
// 2. sem devedores, as observações (nome_partes), uma linha por quebra;
// 3. sem nenhum dos dois, lista vazia (quem exibe mostra "—").
export function partesDoProcesso(processo: Processo): string[] {
  if (processo.devedores && processo.devedores.length > 0) {
    return processo.devedores.map(d => d.nome);
  }
  if (processo.nome_partes && processo.nome_partes.trim()) {
    return processo.nome_partes.split('\n');
  }
  return [];
}

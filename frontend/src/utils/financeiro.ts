// O lançamento pedido no endereço do Financeiro (?lancamento=id, vindo do
// dashboard): um inteiro positivo, só em dígitos. O resto vale como sem pedido.
export function lancamentoDaBusca(valor: string | null): number | null {
  if (valor === null || !/^[1-9]\d*$/.test(valor)) return null;
  const id = Number(valor);
  return Number.isSafeInteger(id) ? id : null;
}

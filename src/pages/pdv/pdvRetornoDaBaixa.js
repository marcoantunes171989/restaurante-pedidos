// Leitura do que a baixa da conta devolveu ao caixa.

/** O retorno da baixa indica que o pagamento ficou gravado (mesmo com erro só no estoque, histórico ou caixa)? */
export function pagamentoDaBaixaFoiGravado(baixa) {
  if (!baixa || typeof baixa !== "object") return false;
  return !baixa.erro || baixa.pagamentoGravado === true;
}

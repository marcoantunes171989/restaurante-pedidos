// Decisões do botão "Fechar" e da reemissão de nota que não dependem da tela.

const ESTADOS_NOTA_GERADA = ["autorizada", "contingencia"];

/** O que o botão de fechar deve fazer agora: "sem-conta", "pagar", "avancar" ou "fechar". */
export function proximaAcaoDoFechar({ conta, podeFechar, passo }) {
  if (!conta) return "sem-conta";
  if (!podeFechar) return "pagar";
  return passo === 2 ? "fechar" : "avancar";
}

/** Junta ao catálogo em memória os vínculos fiscais recém-lidos do banco (por id do produto). */
export function mesclarVinculosFiscais(produtos, vinculos) {
  if (!vinculos.length) return produtos;
  const porId = new Map(vinculos.map((v) => [String(v.id), v]));
  return produtos.map((produto) => {
    const vinculo = porId.get(String(produto.id));
    return vinculo ? { ...produto, ...vinculo } : produto;
  });
}

/** "Título: detalhe" (ou só o título) do resultado de uma emissão. */
export function textoDaNota(nota) {
  return [nota.titulo, nota.detalhe].filter(Boolean).join(": ");
}

/** Resultado da reemissão: se a venda sai da fila, se a nota foi gerada e o aviso para o operador. */
export function desfechoDaReemissao(nota) {
  const geradaComSucesso = ESTADOS_NOTA_GERADA.includes(nota.estado);
  if (!nota.documentoId && !geradaComSucesso) {
    return { sairDaFila: false, geradaComSucesso, tipo: "error", mensagem: textoDaNota(nota) };
  }
  return geradaComSucesso
    ? { sairDaFila: true, geradaComSucesso, tipo: "success", mensagem: `${nota.titulo}. Confira em Notas emitidas.` }
    : { sairDaFila: true, geradaComSucesso, tipo: "error", mensagem: `${nota.titulo}${nota.detalhe ? `: ${nota.detalhe}` : ""}. A nota está em Notas emitidas.` };
}

/** Por que o pagamento parcial não pode abrir agora (texto para o operador), ou null quando pode. */
export function motivoSemPagamentoParcial({ conta, pedidos, caixaAberto, restante, semControle = false }) {
  if (!conta || pedidos.length === 0) return "Selecione uma conta com produtos.";
  if (conta.multiPagamento) return "Pagamento parcial é por conta: desmarque \"Pagar vários\".";
  // Loja sem controle de caixa recebe sem caixa: a referência do recebimento é o registro (migration 396).
  if (!caixaAberto && !semControle) return "Abra o caixa para receber um pagamento parcial.";
  if (restante <= 0.001) return "Conta já quitada. Feche a conta para concluir.";
  return null;
}

/**
 * Parcelas lançadas na tela que viram pagamento parcial gravado: cada uma recebe no máximo
 * o que ainda falta da conta (total menos o que já está gravado), em ordem.
 */
export function planoDeParcelasAGuardar({ parcelas, totalCobrar, jaGravadas }) {
  const somaGravada = jaGravadas.reduce((soma, p) => soma + (Number(p.valor) || 0), 0);
  let falta = Math.max(0, totalCobrar - somaGravada);
  return parcelas.map((parcela) => {
    const valor = Math.min(Number(parcela.valor) || 0, falta);
    falta = Math.max(0, Math.round((falta - valor) * 100) / 100);
    return { parcela, valor };
  });
}

/** Número de cupom interno: os 6 últimos dígitos do código da venda (ou o código inteiro, sem dígitos). */
export function numeroDoCupomInterno(codigoVenda) {
  if (!codigoVenda) return "";
  const texto = String(codigoVenda);
  return texto.replace(/\D/g, "").slice(-4) || texto;
}

/** Dados de controle impressos junto do cupom fiscal; o operador do caixa vale mais que o usuário do painel. */
export function extrasDoCupomFiscal({ operadorCaixa, usuario, codigoVenda }) {
  return {
    pdv: "PDV-CAIXA",
    operadorNome: operadorCaixa?.nome || usuario?.name || "",
    operadorCodigo: operadorCaixa?.codigo || (usuario?.id != null ? String(usuario.id) : ""),
    numeroCupom: numeroDoCupomInterno(codigoVenda),
  };
}

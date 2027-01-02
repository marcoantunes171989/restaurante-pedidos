// Gorjeta (taxa de serviço) como item próprio da nota — tratamento "item_separado", escolhido pela loja com o contador.
//
// Base (SP): RICMS/2000, art. 37, § 4º-A. A gorjeta de até 10% da conta fica fora da base do ICMS quando sai separada
// no documento fiscal: CFOP 5.949 e NCM "99" (RC 33566/2026 e RC 32925/2025). O cBenef é o SP019090 (tabela cBenef SP).
//   CSOSN: 103 na NF-e (RC 32925/2025, Simples); 900 na NFC-e, que só aceita 5.949 com ele (NT 2023.003).
//   IBS/CBS: CST 410 e cClassTrib 410019 (LC 214/2025, art. 274), com alíquota zero no grupo do Simples.
// O que passar de 10% é tributado: continua em outras despesas, rateado nos produtos.
// Só atende Simples Nacional (CRT 1) em SP. Nos demais casos a taxa entra como outras despesas.

export const NOME_DA_GORJETA = "GORJETA (TAXA DE SERVICO)";
export const CBENEF_GORJETA_SP = "SP019090";
const LIMITE = 0.1;
const MODELO_NFE = 55;

/** Parte da taxa (centavos) que cabe nos 10% da conta. */
export const gorjetaNoLimite = (taxaC, contaC) => Math.min(Math.max(0, taxaC), Math.round(Math.max(0, contaC) * LIMITE));

/** Maior gorjeta possível (centavos) para a soma dos produtos: cada venda do lote arredonda no máximo meio centavo a mais. */
export const tetoDaGorjeta = (produtosC, qtdVendas) => Math.floor(produtosC * LIMITE) + Math.max(1, qtdVendas);

export function gorjetaPodeSerItem(emitente) {
  return String(emitente?.crt ?? "") === "1" && String(emitente?.uf ?? "").trim().toUpperCase() === "SP";
}

/** Regras da venda para este emitente: sem suporte ao item próprio, a taxa entra como outras despesas. */
export function regrasParaEmitente(regras = {}, emitente = null) {
  if (regras?.taxaServico !== "item_separado" || gorjetaPodeSerItem(emitente)) return regras || {};
  return { ...regras, taxaServico: "outras_despesas" };
}

/** Tributação do item, definida aqui e nunca pelo que vem do navegador. */
export function fiscalDaGorjeta(modelo) {
  return {
    ncm: "99", cfop: "5949", csosn: Number(modelo) === MODELO_NFE ? "103" : "900", beneficioCbenef: CBENEF_GORJETA_SP,
    origemMercadoria: "0", unidadeComercial: "UN", cstPis: "49", cstCofins: "49",
    cstIbsCbs: "410", cClassTrib: "410019", cAtivSN: "90",
  };
}

/** Item da venda com a gorjeta (valor em reais). */
export function itemDaGorjeta(valor, seq) {
  return {
    seq, gorjeta: true, pedidoId: null, produtoId: null, vinculo: "gorjeta", nome: NOME_DA_GORJETA, quantidade: 1,
    valorUnitario: valor, valorBruto: valor, vDesc: 0, vOutro: 0, valorLiquido: valor, fiscal: fiscalDaGorjeta(MODELO_NFE), pendencias: [],
  };
}

const brl = (v) => `R$ ${Number(v).toFixed(2).replace(".", ",")}`;

/** Dados adicionais da NF-e do convênio: quanto há de gorjeta, taxa de serviço, acréscimo e entrega, e onde cada um está. */
export function textoDosAcrescimos(a) {
  const partes = [
    a?.gorjeta > 0 ? `gorjeta ${brl(a.gorjeta)}, em item próprio, excluída da base do ICMS (art. 37, § 4º-A, do RICMS/SP)` : "",
    a?.taxaServico > 0 ? `${a.gorjeta > 0 ? "taxa de serviço acima de 10%" : "taxa de serviço"} ${brl(a.taxaServico)}, em outras despesas` : "",
    a?.acrescimo > 0 ? `acréscimo ${brl(a.acrescimo)}, em outras despesas` : "",
    a?.entrega > 0 ? `taxa de entrega ${brl(a.entrega)}, em frete` : "",
  ].filter(Boolean);
  return partes.length ? `Valores incluídos nesta nota: ${partes.join("; ")}.` : "";
}

// ════════════════════════════════════════════════════════════
//  Máscaras de campo — padrão ÚNICO do painel administrativo (Pedido Prime)
//  Fonte de verdade das funções puras usadas pelos campos de valor em reais
//  e de CPF/CNPJ em QUALQUER tela do admin — ver skill padrao-visual-admin.
//  Reaproveita o mesmo algoritmo já usado no PDV/App.jsx (rawParaMoeda/
//  moedaParaNum), só que exportado para poder ser usado fora de App.jsx.
// ════════════════════════════════════════════════════════════

/** Só dígitos — base de toda máscara (documento, telefone, moeda). */
export function soDigitos(valor) {
  return String(valor ?? "").replace(/\D/g, "");
}

/** CNPJ (14) ou CPF (11) válido pelo tamanho (não verifica dígito verificador). */
export function documentoValido(valor) {
  const d = soDigitos(valor);
  return d.length === 11 || d.length === 14;
}

/** "12345678901" → "123.456.789-01" · "11222333000181" → "11.222.333/0001-81". */
export function formatarDocumento(valor) {
  const d = soDigitos(valor).slice(0, 14);
  if (d.length <= 11) {
    return d.replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2");
  }
  return d.replace(/(\d{2})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1/$2").replace(/(\d{4})(\d{1,2})$/, "$1-$2");
}

/**
 * Campo de valor em reais, digitado "a partir dos centavos" (igual caixa de
 * loja/calculadora): cada dígito novo empurra os anteriores para a esquerda —
 * "1" → R$ 0,01 · "150" → R$ 1,50 · "15000" → R$ 150,00. Nunca aceita vírgula/
 * ponto digitado à mão — só dígitos contam.
 */
export function formatarCentavosParaReais(rawDigits) {
  const digits = soDigitos(rawDigits).replace(/^0+(?=\d)/, "").padStart(3, "0");
  const centavos = digits.slice(-2);
  const reais = digits.slice(0, -2) || "0";
  return `R$ ${Number(reais).toLocaleString("pt-BR")},${centavos}`;
}

/** Dígitos crus do campo de moeda → número em reais (ex.: "150" → 1.5). */
export function centavosParaNumero(rawDigits) {
  const digits = soDigitos(rawDigits);
  return digits ? Number(digits) / 100 : 0;
}

/** Número em reais (ex.: 1.5) → dígitos crus do campo de moeda (ex.: "150"). */
export function numeroParaCentavos(valor) {
  const n = Number(valor);
  return Number.isFinite(n) && n > 0 ? String(Math.round(n * 100)) : "";
}

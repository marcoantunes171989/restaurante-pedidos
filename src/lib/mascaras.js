// ════════════════════════════════════════════════════════════
//  Máscaras de campo do painel administrativo. Dinheiro não fica aqui: a digitação entra pelos centavos
//  (src/components/EntradaReais.jsx e src/lib/valorEmReais.js).
//  CPF/CNPJ NÃO fica aqui: o campo/máscara/validação canônicos do sistema
//  são `CampoDocumentoFiscal` + `normalizarDocumentoFiscal`/
//  `validarDocumentoFiscal` (src/lib/emitenteFiscalService.js) e
//  `mascaraDocumentoFiscal` (src/lib/masks.js) — não duplicar aqui.
// ════════════════════════════════════════════════════════════

/** Só dígitos. */
export function soDigitos(valor) {
  return String(valor ?? "").replace(/\D/g, "");
}

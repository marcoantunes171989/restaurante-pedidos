// Formato da comanda: prefixo de 1 a 5 letras, hífen e 4 a 8 números
// (ex.: CMD-000001, RST-0001).
const FORMATO_COMANDA = /^[A-Z]{1,5}-\d{4,8}$/;

export function isValidCommand(codigo) {
  return FORMATO_COMANDA.test(String(codigo || "").trim().toUpperCase());
}

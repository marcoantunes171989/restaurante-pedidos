// Só os dígitos do texto (usado em documento, NCM e CEST).
export function soDigitos(s) { return String(s || "").replace(/\D/g, ""); }

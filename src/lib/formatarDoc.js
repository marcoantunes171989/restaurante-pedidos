import { soDigitos } from "./mascaras.js";

/** CPF (até 11 dígitos) ou CNPJ com a pontuação, mesmo enquanto ainda está sendo digitado. */
export function formatarDoc(valor) {
  const d = soDigitos(valor).slice(0, 14);
  if (d.length <= 11) {
    return d.replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2");
  }
  return d.replace(/(\d{2})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1/$2").replace(/(\d{4})(\d{1,2})$/, "$1-$2");
}

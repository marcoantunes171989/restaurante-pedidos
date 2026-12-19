// Pequenos cálculos de tempo e de contato usados pelos relatórios.

// Minutos entre dois instantes ISO; nulo se faltar um deles ou não avançar.
export function minutosEntreISO(a, b) {
  if (!a || !b) return null;
  const ms = new Date(b) - new Date(a);
  return ms > 0 ? ms / 60000 : null;
}

// Telefone com DDD (10 ou 11 dígitos) é o mínimo para abrir WhatsApp/copiar.
export function telefoneValidoParaBadgeE(telefone) {
  const digitos = String(telefone || "").replace(/\D/g, "");
  return digitos.length >= 10 && digitos.length <= 11;
}

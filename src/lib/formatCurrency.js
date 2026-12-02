// Fonte única de formatação de valores em R$ do projeto — App.jsx e
// pdvHelpers.js reexportam daqui (evita a duplicação literal que existia
// entre os dois por causa do import circular entre eles).
export function formatCurrency(value) {
  return Number(value || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

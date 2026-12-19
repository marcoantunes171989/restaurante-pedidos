// Única fonte de formatação de valores em R$ do projeto: App.jsx e pdvHelpers.js
// reexportam daqui, o que evita a cópia literal que existia entre os dois por causa
// do import circular entre eles.
const OPCOES_REAL = { style: "currency", currency: "BRL" };

export const formatCurrency = (value) => Number(value || 0).toLocaleString("pt-BR", OPCOES_REAL);

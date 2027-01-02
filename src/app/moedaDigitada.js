// Texto de dinheiro guardado nos formulários ("R$ 1234,56") e a conversão para número.
// A digitação entra pelos centavos e mora em src/components/EntradaReais.jsx.

const FORMATO_REAIS = { minimumFractionDigits: 2, maximumFractionDigits: 2 };

const soNumeros = (texto) => texto.replace(/\D/g, "");

// Dígitos puros -> "R$ 1.234,56" sem separador de milhar: "R$ 1234,56".
export function rawParaMoeda(raw) {
  const digitos = soNumeros(raw).padStart(3, "0");
  const centavos = digitos.slice(-2);
  const reais = digitos.slice(0, -2).replace(/^0+/, "") || "0";
  return `R$ ${reais},${centavos}`;
}

// Texto de exibição ("R$ 1234,56") -> número. Sem dígitos (ou zerado) vale 0.
export function moedaParaNum(raw) {
  const digitos = soNumeros(raw);
  if (!digitos || digitos === "000") return 0;
  return Number((parseInt(digitos, 10) / 100).toFixed(2));
}

// Ligação com o campo EntradaReais (número em reais): texto guardado -> número (null = vazio) e a volta.
export const numeroDaMoeda = (texto) => (texto === "" || texto == null ? null : moedaParaNum(String(texto)));
export const moedaDoNumero = (valor) => (valor == null ? "" : rawParaMoeda(String(Math.round(valor * 100))));

// Normaliza um valor já salvo ("20", "20.5", "20,00") para o formato "20,00".
export function normalizaMoedaReais(valor) {
  if (valor == null || valor === "") return "";
  let texto = String(valor).replace(/[^\d.,]/g, "");
  if (!texto) return "";
  if (texto.includes(",")) texto = texto.replace(/\./g, "").replace(",", ".");
  const numero = parseFloat(texto);
  if (!isFinite(numero)) return "";
  return numero.toLocaleString("pt-BR", FORMATO_REAIS);
}

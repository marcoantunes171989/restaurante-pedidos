// Campos de dinheiro digitados "da direita para a esquerda": o usuário digita
// só números e o campo vai formatando como reais (centavos nas duas últimas casas).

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

// Recebe o evento do <input> e devolve o texto a exibir e o valor numérico.
export function handleMoeda(evento) {
  const digitos = soNumeros(evento.target.value);
  return { display: rawParaMoeda(digitos), num: moedaParaNum(digitos) };
}

// Campo de reais sem prefixo: "1234" -> "12,34"; vazio continua vazio.
export function fmtMoedaDigitando(valor) {
  const digitos = soNumeros(String(valor ?? ""));
  if (!digitos) return "";
  return (parseInt(digitos, 10) / 100).toLocaleString("pt-BR", FORMATO_REAIS);
}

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

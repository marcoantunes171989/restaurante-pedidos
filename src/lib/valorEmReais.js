// Valor em dinheiro digitado em reais, como se fala: "157" = R$ 157,00; "157,5" = R$ 157,50. Vale para o sistema todo.
const COM_MILHAR = /^[1-9]\d{0,2}(\.\d{3})+$/; // "1.500", "1.234.567"
const COLADO_EM_INGLES = /^\d{1,3}(,\d{3})+\.\d{1,2}$/; // "1,234.56"

// Reais e centavos de um texto. Com vírgula, o ponto é de milhar; sem ela, o ponto só é de milhar com 3 casas depois ("1.500"; "157.50" é decimal).
function partes(texto) {
  let limpo = String(texto ?? "").replace(/[^\d.,]/g, "");
  if (COLADO_EM_INGLES.test(limpo)) limpo = limpo.replace(/,/g, "").replace(".", ",");
  if (!limpo.includes(",") && !COM_MILHAR.test(limpo)) limpo = limpo.replace(/\.(?=\d*$)/, ",");
  const [inteiro, ...resto] = limpo.replace(/\./g, "").split(",");
  return { inteiro: inteiro.replace(/^0+(?=\d)/, ""), centavos: resto.length ? resto.join("").slice(0, 2) : null };
}

/** O que fica no campo enquanto se digita ou cola. O ponto espera: só ao sair do campo dá para saber se era de milhar. */
export function textoDeReais(bruto) {
  const limpo = String(bruto ?? "").replace(/[^\d.,]/g, "");
  if (limpo.includes(".") && !limpo.includes(",")) return limpo.replace(/^0+(?=\d)/, "").replace(/\.{2,}/g, ".").replace(/(\.\d{3})\d+$/, "$1");
  const { inteiro, centavos } = partes(limpo);
  return centavos === null ? inteiro : `${inteiro},${centavos}`;
}
/** Ao sair do campo, mostra os centavos: "157" vira "157,00"; "157,5" vira "157,50"; ",5" vira "0,50"; "1.500" vira "1500,00". */
export function completarReais(texto) {
  const { inteiro, centavos } = partes(texto);
  return inteiro || centavos ? `${inteiro || "0"},${(centavos || "").padEnd(2, "0")}` : "";
}
/** Texto do campo para número em reais; vazio (ou só a vírgula) vira null. */
export function numeroDeTexto(texto) {
  const { inteiro, centavos } = partes(texto);
  return inteiro || centavos ? Number(`${inteiro || "0"}.${centavos || "0"}`) : null;
}
/** Número em reais para o texto do campo: 1045.5 vira "1045,50"; vazio segue vazio. */
export const textoDoNumero = (v) => (v == null || v === "" || Number.isNaN(Number(v)) ? "" : Number(v).toFixed(2).replace(".", ","));

// Telas que guardam o valor em centavos, como texto ("15750"): só o campo muda, a conta delas não.
export const reaisDeCentavos = (digitos) => (digitos === "" || digitos == null ? null : Number(digitos) / 100);
export const centavosDeReais = (v) => (v == null ? "" : String(Math.round(v * 100)));

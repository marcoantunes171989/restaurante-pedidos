/** Texto digitado em reais: só dígitos e uma vírgula (ou ponto), até 2 decimais. "10" = R$ 10,00; "10,5" = R$ 10,50. */
export function textoDeReais(bruto) {
  const limpo = String(bruto ?? "").replace(/[^\d.,]/g, "").replace(/\./g, ",");
  const [inteiro, ...resto] = limpo.split(",");
  const inteiroSem0 = inteiro.replace(/^0+(?=\d)/, "");
  return resto.length ? `${inteiroSem0},${resto.join("").slice(0, 2)}` : inteiroSem0;
}
export const numeroDeTexto = (t) => (t === "" || t === "," ? null : Number(t.replace(",", ".")));

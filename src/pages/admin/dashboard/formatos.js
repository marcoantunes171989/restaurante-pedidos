// Textos dos números do Dashboard: um formato só em todas as abas. Sem base de cálculo = "—".
export const SEM_VALOR = "—";

const casas = (v, n) => Number(v).toLocaleString("pt-BR", { minimumFractionDigits: n, maximumFractionDigits: n });
/** Tira o "−0,00" que sobra de soma em ponto flutuante. */
const semZeroNegativo = (v, n) => (Math.abs(v) < 0.5 / 10 ** n ? 0 : v);

export const inteiro = (v) => (v == null ? SEM_VALOR : casas(Math.round(v), 0));

/** Quantidade vendida: produto por peso mostra as casas que tiver (até 3). */
export const quantidade = (v) => (v == null ? SEM_VALOR : Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 3 }));

export function reais(v) {
  if (v == null) return SEM_VALOR;
  const x = semZeroNegativo(v, 2);
  return `${x < 0 ? "−" : ""}R$ ${casas(Math.abs(x), 2)}`;
}

/** Número curto para cima da barra: com poucas barras, "7,0 mil"; com mais, o inteiro. Sem "R$". */
export const textoDaBarra = (v, barras) => (barras <= 5 && Math.abs(v) >= 1000 ? `${casas(v / 1000, 1)} mil` : casas(v, 0));

export const pct = (v) => (v == null ? SEM_VALOR : `${v < 0 && semZeroNegativo(v, 1) ? "−" : ""}${casas(Math.abs(v), 1)}%`);

/** Até 10, com uma casa (média de 0,4 pedido não pode virar 0); depois, inteiro. */
export const media = (v) => (v == null || v <= 0 ? "" : v < 9.95 ? casas(v, 1).replace(/,0$/, "") : casas(v, 0));

/** Duração em minutos: "8 min", "1 h 05 min". */
export function duracao(minutos) {
  if (minutos == null) return SEM_VALOR;
  const m = Math.round(minutos);
  if (m < 1) return "menos de 1 min";
  return m < 60 ? `${m} min` : `${inteiro(Math.floor(m / 60))} h ${String(m % 60).padStart(2, "0")} min`;
}

/** Quanto `v` é de `total`, em %; sem total = null. */
export const parteDe = (v, total) => (v != null && total > 0 ? (v / total) * 100 : null);

/**
 * Seta, texto e tom de uma variação. `unidade` "%" ou " p.p."; `menorMelhor` para custo e cancelamento.
 * Tom: "bom", "ruim" ou "neutro".
 */
export function variacao(v, { unidade = "%", menorMelhor = false } = {}) {
  if (v == null) return { texto: SEM_VALOR, tom: "neutro" };
  if (Math.abs(v) < 0.05) return { texto: `0,0${unidade}`, tom: "neutro" };
  return { texto: `${v > 0 ? "▲" : "▼"} ${casas(Math.abs(v), 1)}${unidade}`, tom: v > 0 !== menorMelhor ? "bom" : "ruim" };
}

/** Marcas do eixo em números redondos, de zero até cobrir o maior valor. */
export function marcasDoEixo(maior, soInteiros) {
  if (!(maior > 0)) return [0, 1];
  const bruto = maior / 4;
  const base = 10 ** Math.floor(Math.log10(bruto));
  let passo = [1, 2, 2.5, 5, 10].find((k) => k * base >= bruto - 1e-9) * base;
  if (soInteiros) passo = Math.max(1, Math.ceil(passo));
  return Array.from({ length: Math.ceil(maior / passo - 1e-9) + 1 }, (_, i) => i * passo);
}

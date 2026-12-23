/** Comparação entre o período escolhido e o anterior, usada na Análise Gerencial. */
import { intervaloAnterior, intervaloPeriodo, variacaoPct } from "./analiseVendas.js";

const centavos = (v) => Math.round(v * 100) / 100;
const diaMes = (d) => d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });

/** Diferença e variação de um número. Sem os dois lados não há comparação (null). */
export function comparar(atual, anterior) {
  const completo = atual != null && anterior != null;
  return { atual, anterior, diferenca: completo ? centavos(atual - anterior) : null, pct: variacaoPct(atual, anterior) };
}

/**
 * Junta dois agrupamentos ({ rotulo, valor }) por nome. Quem só existe em um
 * dos períodos entra com zero no outro. A ordem é da maior diferença positiva
 * para a maior negativa.
 */
export function compararGrupos(atuais = [], anteriores = []) {
  const mapa = new Map();
  atuais.forEach((g) => mapa.set(g.rotulo, { rotulo: g.rotulo, atual: g.valor, anterior: 0 }));
  anteriores.forEach((g) => {
    const linha = mapa.get(g.rotulo) || { rotulo: g.rotulo, atual: 0, anterior: 0 };
    linha.anterior = g.valor;
    mapa.set(g.rotulo, linha);
  });
  return [...mapa.values()]
    .map((l) => ({ rotulo: l.rotulo, ...comparar(l.atual, l.anterior) }))
    .sort((a, b) => b.diferenca - a.diferenca);
}

/** Maiores altas e maiores quedas; quem ficou igual fica de fora. */
export function altasEQuedas(linhas, limite = 5) {
  return {
    altas: linhas.filter((l) => l.diferenca > 0).slice(0, limite),
    quedas: linhas.filter((l) => l.diferenca < 0).reverse().slice(0, limite),
  };
}

/** "17/12 a 23/12", ou só "23/12" quando o intervalo é de um dia. */
export function textoDoIntervalo(intervalo) {
  if (!intervalo) return "";
  const [a, b] = intervalo.map(diaMes);
  return a === b ? a : `${a} a ${b}`;
}

/** Os dois intervalos da comparação; `null` quando o período não tem anterior. */
export function intervalosComparados(periodo, ini, fim, agora = new Date()) {
  const anterior = intervaloAnterior(periodo, ini, fim, agora);
  return anterior ? { atual: intervaloPeriodo(periodo, ini, fim, agora), anterior } : null;
}

/**
 * Fornecedores → Resumo: quanto falta pagar, quanto foi pago e quanto foi comprado de cada um. Valores em centavos inteiros.
 * A pagar, vencido e 7 dias saem de `resumoDasContas`, a mesma conta dos cartões de Contas a Pagar.
 */
import { diaNaLista, ehConta, intervaloDasContas, noIntervalo, resumoDasContas } from "./contas.js";
import { jaEhVenda } from "./financeiro.js";
import { hojeISO } from "./periodos.js";
import { intervaloPeriodo } from "./relatorios/analiseVendas.js";

const soma = (contas) => contas.reduce((s, l) => s + l.valor, 0);

/** [de, até] em AAAA-MM-DD. "Este mês" é o mês inteiro, como em "Pago neste mês". */
export function intervaloDoResumo(periodo, ini = "", fim = "", agora = new Date()) {
  if (periodo === "tudo" || periodo === "mes") return intervaloDasContas(periodo, "", "", agora);
  if (periodo === "periodo") return [ini || null, fim || hojeISO(agora)];
  return intervaloPeriodo(periodo, "", "", agora).map((d) => hojeISO(d));
}

/** Cancelada, venda e a conta que se repete ainda por chegar não são compra. */
const ehCompra = (l, hoje) => l.status !== "cancelado" && !jaEhVenda(l) && (!l.serieId || !!l.parcelas || l.data <= hoje);
/** Parcelada: a data da compra, igual em todas as parcelas, ou `null` se ninguém informou. As outras: a data do lançamento. */
const diaDaCompra = (l, compras) => (l.parcelas ? compras[l.serieId] || null : l.data);

function numerosDe(contas, compras, intervalo, agora) {
  const r = resumoDasContas(contas, agora);
  const compradas = contas.filter((l) => ehCompra(l, hojeISO(agora)));
  const semData = compradas.filter((l) => !diaDaCompra(l, compras));
  return {
    aPagar: r.abertas.valor, vencido: r.vencidas.valor, semana: r.semana.valor,
    pago: soma(contas.filter((l) => l.status === "pago" && noIntervalo(diaNaLista(l, true), intervalo))),
    comprado: soma(compradas.filter((l) => diaDaCompra(l, compras) && noIntervalo(diaDaCompra(l, compras), intervalo))),
    semData: soma(semData), comprasSemData: new Set(semData.map((l) => l.serieId)).size,
  };
}

/**
 * { total, linhas }: quem se compra mais primeiro, empate com a mesma `posicao` e em ordem alfabética. "Sem fornecedor"
 * (id "sem") fica no fim, fora do ranking. Quem não tem nada a mostrar não aparece.
 */
export function resumoDosFornecedores({ contas, fornecedores, compras, intervalo, agora = new Date() }) {
  const aPagar = contas.filter((l) => ehConta(l, "despesa")).map((l) => ({ ...l, valor: Math.round((Number(l.valor) || 0) * 100) }));
  const porFornecedor = new Map();
  for (const l of aPagar) { const id = l.fornecedorId || "sem"; if (!porFornecedor.has(id)) porFornecedor.set(id, []); porFornecedor.get(id).push(l); }
  const cadastro = new Map(fornecedores.map((f) => [f.id, f]));
  const todas = [...porFornecedor].map(([id, lista]) => ({
    id, nome: id === "sem" ? "Sem fornecedor" : cadastro.get(id)?.nome || "Fornecedor não encontrado", inativo: cadastro.get(id)?.ativo === false,
    ...numerosDe(lista, compras, intervalo, agora),
  })).filter((f) => f.aPagar || f.pago || f.comprado || f.semData);
  const ranking = todas.filter((f) => f.id !== "sem").sort((a, b) => b.comprado - a.comprado || a.nome.localeCompare(b.nome, "pt-BR"));
  return {
    total: numerosDe(aPagar, compras, intervalo, agora),
    linhas: [...ranking.map((f) => ({ ...f, posicao: f.comprado > 0 ? 1 + ranking.findIndex((x) => x.comprado === f.comprado) : null })), ...todas.filter((f) => f.id === "sem")],
  };
}

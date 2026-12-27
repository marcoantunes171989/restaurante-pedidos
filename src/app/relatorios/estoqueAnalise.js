// Cálculos do relatório de estoque, derivados das vendas do período: saída por
// produto, cobertura, giro, valor parado e as exportações (CSV e PDF).
import { formatCurrency } from "../../lib/formatCurrency.js";
import { estiloFonteImpressao } from "../../lib/fonteImpressao.js";
import { custoDoItem } from "../../lib/custoDaVenda.js";
import { intervaloPeriodo, mapaDeProdutos, situacaoEstoque } from "../../lib/relatorios/analiseVendas.js";
import { escHtml } from "../../lib/relatorios/exportacao.js";
import { ESTOQUE_STATUS } from "./coresDosEmblemas.js";

const MS_POR_DIA = 864e5;

export const COLUNAS_DO_ESTOQUE = [
  ["nome", "Produto"], ["categoria", "Categoria"], ["vendido", "Vendido"], ["posterior", "Atual"], ["minimo", "Mínimo"],
  ["cobertura", "Cobertura"], ["giro", "Giro"], ["custoUnit", "Custo un."], ["valorEstoque", "Valor"], ["status", "Situação"],
];
export const COR_DA_SITUACAO_DO_ESTOQUE = { critico: "#C81E4A", atencao: "#F38525", excesso: "#5591B0", semMovimento: "#9CA3AF", normal: "#2F9E52", semControle: "#D0D5DD" };
export const FILTROS_DO_ESTOQUE_VAZIOS = { categoria: "todas", status: "todos", min: "", max: "" };

// Unidades vendidas por nome de produto.
export function unidadesVendidas(pedidos) {
  const porNome = {};
  pedidos.forEach((o) => o.items.forEach((it) => { porNome[it.name] = (porNome[it.name] || 0) + it.quantity; }));
  return porNome;
}

// Dias do período; em "Tudo" contam a partir da primeira venda.
export function diasDoPeriodo(pagos, periodo, ini, fim) {
  const [inicio, termino] = intervaloPeriodo(periodo, ini, fim);
  const primeiraVenda = pagos.reduce((m, o) => (o.createdAtISO ? Math.min(m, new Date(o.createdAtISO).getTime()) : m), Date.now());
  const comecou = inicio.getTime() > 0 ? inicio.getTime() : primeiraVenda;
  return Math.max(1, Math.ceil((Math.min(termino.getTime(), Date.now()) - comecou) / MS_POR_DIA));
}

// Uma linha por produto ativo, com estoque, saída, cobertura e giro.
export function linhasDoEstoque(products, vendido, dias) {
  const mapaProd = mapaDeProdutos(products);
  return products.filter((p) => p.active !== false).map((p) => {
    const controla = p.controlaEstoque === true;
    const posterior = Number(p.estoque) || 0;
    const minimo = Number(p.estoqueMinimo) || 0;
    const saida = vendido[p.name] || 0;
    const custoUnit = mapaProd.get(p.name)?.custo ?? null;
    const anterior = controla ? posterior + saida : null;
    const estoqueMedio = controla ? (anterior + posterior) / 2 : 0;
    return {
      nome: p.name, categoria: p.category || "Outros", controla, posterior, minimo, vendido: saida, anterior, custoUnit,
      valorEstoque: controla && custoUnit != null ? Math.max(0, posterior) * custoUnit : null,
      cobertura: controla && saida > 0 ? Math.max(0, posterior) / (saida / dias) : null,
      giro: controla && estoqueMedio > 0 ? saida / estoqueMedio : null,
      mediaDia: saida / dias,
      status: situacaoEstoque({ controla, estoque: posterior, minimo, vendido: saida, dias }),
    };
  });
}

// Custo do que foi vendido, com o custo do dia de cada venda.
export const custoDasVendas = (pagos, products) => {
  const mapaProd = mapaDeProdutos(products);
  return pagos.reduce((s, o) => s + (o.items || []).reduce((x, it) => x + (custoDoItem(it, mapaProd.get(it.name)?.custo) ?? 0) * (Number(it.quantity) || 0), 0), 0);
};

export function resumoDoEstoque(linhas) {
  const controladas = linhas.filter((l) => l.controla);
  const estoqueMedioTotal = controladas.reduce((s, l) => s + (l.anterior + Math.max(0, l.posterior)) / 2, 0);
  return {
    controladas,
    unidades: controladas.reduce((s, l) => s + Math.max(0, l.posterior), 0),
    valorTotal: controladas.reduce((s, l) => s + (l.valorEstoque || 0), 0),
    parado: controladas.filter((l) => l.vendido === 0 && l.valorEstoque > 0).reduce((s, l) => s + l.valorEstoque, 0),
    giroGeral: estoqueMedioTotal > 0 ? controladas.reduce((s, l) => s + l.vendido, 0) / estoqueMedioTotal : null,
    semCusto: linhas.filter((l) => l.custoUnit == null).length,
  };
}

export function filtrarProdutosDoEstoque(linhas, { busca, filtros, somenteCriticos }) {
  const termo = busca.trim().toLowerCase();
  return linhas.filter((l) => {
    if (termo && !`${l.nome} ${l.categoria}`.toLowerCase().includes(termo)) return false;
    if (filtros.categoria !== "todas" && l.categoria !== filtros.categoria) return false;
    if (filtros.status !== "todos" && l.status !== filtros.status) return false;
    if (somenteCriticos && l.status !== "critico" && l.status !== "atencao") return false;
    if (filtros.min && l.posterior < Number(filtros.min)) return false;
    if (filtros.max && l.posterior > Number(filtros.max)) return false;
    return true;
  });
}

export function ordenarProdutosDoEstoque(linhas, { campo, dir }) {
  const sentido = dir === "asc" ? 1 : -1;
  return [...linhas].sort((x, y) => {
    if (campo === "nome" || campo === "categoria" || campo === "status") return sentido * String(x[campo]).localeCompare(String(y[campo]), "pt-BR");
    if (x[campo] == null || y[campo] == null) return (x[campo] == null ? 1 : 0) - (y[campo] == null ? 1 : 0);
    return sentido * (x[campo] - y[campo]);
  });
}

export const emDias = (v) => (v == null ? "—" : `${Math.round(v).toLocaleString("pt-BR")} dia(s)`);
export const moedaOuTraco = (v) => (v == null ? "—" : formatCurrency(v));

export const CABECALHO_DO_CSV_DE_ESTOQUE = ["Produto", "Categoria", "Estoque anterior", "Vendido no período", "Estoque atual", "Estoque mínimo", "Cobertura (dias)", "Custo unitário", "Valor em estoque", "Situação"];

export const linhasDoCsvDeEstoque = (lista) => lista.map((l) => [
  l.nome, l.categoria, l.anterior ?? "", l.vendido, l.controla ? l.posterior : "", l.controla ? l.minimo : "",
  l.cobertura == null ? "" : Math.round(l.cobertura), l.custoUnit ?? "", l.valorEstoque == null ? "" : Number(l.valorEstoque.toFixed(2)), ESTOQUE_STATUS[l.status].label,
]);

export function htmlDoEstoque(lista, nomeDaLoja, valorTotal) {
  const empresa = escHtml(nomeDaLoja || "Restaurante");
  const celulaNumerica = (v) => `<td class="r">${v}</td>`;
  const linhas = lista.map((l) => `<tr><td>${escHtml(l.nome)}</td><td>${escHtml(l.categoria)}</td>${[
    l.anterior ?? "—", l.vendido, l.controla ? l.posterior : "—", l.controla ? l.minimo : "—", moedaOuTraco(l.valorEstoque),
  ].map(celulaNumerica).join("")}<td>${ESTOQUE_STATUS[l.status].label}</td></tr>`).join("");
  const css = [
    "@page { size: A4; margin: 14mm; }",
    "* { box-sizing: border-box; }",
    "body { font-family: 'Inter', 'Segoe UI', Arial, sans-serif; color:#0f172a; margin:0; }",
    "h1 { font-size: 18px; margin-bottom: 4px; }",
    "p.sub { color:#64748b; font-size: 11px; margin-bottom: 16px; }",
    "table { width: 100%; border-collapse: collapse; font-size: 10px; }",
    "th { text-align: left; text-transform: uppercase; letter-spacing: .5px; font-size: 8px; color: #64748b; border-bottom: 2px solid #e2e8f0; padding: 6px 6px; }",
    "td { padding: 6px 6px; border-bottom: 1px solid #f1f5f9; }",
    "td.r, th.r { text-align: right; }",
  ].join("\n      ");
  return [
    `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8">${estiloFonteImpressao()}<title>Estoque — ${empresa}</title>`,
    "    <style>",
    `      ${css}`,
    "    </style></head><body>",
    `      <h1>Relatório de Estoque — ${empresa}</h1>`,
    `      <p class="sub">${lista.length} produto(s) · Valor em estoque ${formatCurrency(valorTotal)}</p>`,
    '      <table><thead><tr><th>Produto</th><th>Categoria</th><th class="r">Anterior</th><th class="r">Vendido</th><th class="r">Atual</th><th class="r">Mínimo</th><th class="r">Valor</th><th>Situação</th></tr></thead>',
    `      <tbody>${linhas}</tbody></table>`,
    "      <script>window.onload=function(){window.print();}</script>",
    "    </body></html>",
  ].join("\n");
}

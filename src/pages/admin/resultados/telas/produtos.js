// Produtos: o que vende, quanto sobra e o que precisa de atenção.
import { paresDeProdutos, porCategoria, rankingProdutos, subtotalPedido, variacaoPct } from "../../../../lib/relatorios/analiseVendas.js";
import { MARGEM_BAIXA } from "../../copiloto/motor.js";
import { pct, quantidade } from "../../../../components/painel/valores.js";
import { noPeriodo, parDe, pontosDosPedidos } from "../base.js";
import { plural } from "../../../../components/painel/formatos.js";

const VENDEM_BEM = 10;
const MINIMO_JUNTOS = 3;

function avisos(b, ranking) {
  const lista = [];
  const tres = ranking.slice(0, 3);
  if (ranking.length > 5) lista.push({ bom: true, texto: `3 produtos fazem ${pct(tres.reduce((s, p) => s + p.participacao, 0))} das vendas`, detalhe: tres.map((p) => p.nome).join(", ") });
  const [par] = paresDeProdutos(b.pagos, 1, MINIMO_JUNTOS);
  if (par) lista.push({ bom: true, texto: "Saem juntos: monte um combo", detalhe: `${par.rotulo}, em ${plural(par.qtd, ["pedido", "pedidos"])}` });
  const apertado = ranking.slice(0, VENDEM_BEM).filter((p) => p.margemPct != null && p.margemPct < MARGEM_BAIXA).sort((x, y) => y.valor - x.valor)[0];
  if (apertado) lista.push({ texto: `${apertado.nome} dá pouco lucro`, detalhe: apertado.margemPct < 0 ? "Custa mais do que o preço de venda" : `Sobram ${pct(apertado.margemPct)}. Reveja o preço ou o custo`, abrir: { tela: "products" } });
  const vendidos = new Set(ranking.map((p) => p.nome));
  const parados = b.products.filter((p) => p.active !== false && !vendidos.has(p.name));
  if (ranking.length && parados.length) lista.push({ texto: `${plural(parados.length, ["produto ativo não vendeu", "produtos ativos não venderam"])}`, detalhe: parados.slice(0, 2).map((p) => p.name).join(" e "), abrir: { tela: "products" } });
  return lista;
}

export function montarProdutos(b) {
  const r = b.resumo;
  const ranking = rankingProdutos(b.pagos, b.products);
  const antes = new Map(rankingProdutos(b.pagosAntes, b.products).map((p) => [p.nome, p.valor]));
  const linhas = ranking.map((p) => ({ ...p, id: p.nome, custo: p.margem == null ? null : p.valor - p.margem, mudanca: b.resumoAntes ? variacaoPct(p.valor, antes.get(p.nome)) : null }));
  const lucro = linhas.filter((p) => p.margem > 0).sort((x, y) => y.margem - x.margem).slice(0, 5);
  return {
    titulo: "Produtos",
    topo: { rotulo: "Vendas de produtos", par: parDe(b, (x) => x.subtotal) },
    numeros: [
      { rotulo: "Lucro", par: parDe(b, (x) => x.margem), vazio: "Cadastre o custo" },
      { rotulo: "Margem", valor: r.margemPct == null ? "—" : pct(r.margemPct), detalhe: r.margemPct == null ? "Cadastre o custo" : r.cobertura < 99.5 ? `em ${pct(r.cobertura)} das vendas` : b.resumoAntes?.margemPct != null ? `antes ${pct(b.resumoAntes.margemPct)}` : "" },
      { rotulo: "Itens vendidos", par: parDe(b, (x) => x.itens), texto: quantidade },
      { rotulo: "Preço médio", par: parDe(b, (x) => (x.itens ? x.subtotal / x.itens : null)) },
    ],
    grafico: { titulo: "Vendas de produtos", ...noPeriodo(b, pontosDosPedidos(b.pagos, subtotalPedido)) },
    avisos: avisos(b, ranking),
    quadros: [
      { titulo: "Categorias", itens: porCategoria(b.pagos, b.products).slice(0, 5).map((c) => ({ nome: c.rotulo, valor: c.valor })) },
      { titulo: "Mais lucro", itens: lucro.map((p) => ({ nome: p.nome, valor: p.margem })), vazio: "Cadastre o custo dos produtos para ver o lucro." },
    ],
    tabela: {
      titulo: "Todos os produtos", unidade: ["produto", "produtos"], busca: "Buscar produto", linhas, abre: "cupons",
      colunas: [
        { id: "nome", titulo: "Produto" }, { id: "categoria", titulo: "Categoria", filtro: true, todos: "todas" }, { id: "qtd", titulo: "Quantidade", tipo: "quantidade" }, { id: "valor", titulo: "Vendas", tipo: "reais", forte: true },
        { id: "custo", titulo: "Custo", tipo: "reais" }, { id: "margem", titulo: "Lucro", tipo: "reais" }, { id: "margemPct", titulo: "Margem", tipo: "pct" }, { id: "mudanca", titulo: "Mudança", tipo: "mudanca" },
        { id: "precoMedio", titulo: "Preço médio", tipo: "reais", soExcel: true }, { id: "participacao", titulo: "Parte das vendas", tipo: "pct", soExcel: true }, { id: "classe", titulo: "Classe ABC", soExcel: true },
      ],
      total: { qtd: r.itens, valor: r.subtotal, custo: r.margem == null ? null : r.custo, margem: r.margem, margemPct: r.margemPct, mudanca: b.resumoAntes ? variacaoPct(r.subtotal, b.resumoAntes.subtotal) : null },
      noCelular: (p) => ({ detalhe: `${quantidade(p.qtd)} vendidos${p.margemPct == null ? "" : `, margem ${pct(p.margemPct)}`}`, ruim: p.margemPct != null && p.margemPct < MARGEM_BAIXA }),
    },
  };
}

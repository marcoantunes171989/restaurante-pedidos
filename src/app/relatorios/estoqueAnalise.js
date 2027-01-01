// Cálculos do relatório de estoque, derivados das vendas do período: saída por
// produto, cobertura, giro, valor parado e as exportações (CSV e PDF).
import { custoDoItem } from "../../lib/custoDaVenda.js";
import { intervaloPeriodo, mapaDeProdutos, situacaoEstoque } from "../../lib/relatorios/analiseVendas.js";
const MS_POR_DIA = 864e5;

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

export const emDias = (v) => (v == null ? "—" : `${Math.round(v).toLocaleString("pt-BR")} dia(s)`);

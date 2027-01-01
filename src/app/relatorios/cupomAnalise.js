// Regras do relatório de cupons: tempos de cada etapa, margem, anomalias,
// filtros e ordenação. Tudo calculado sobre os pedidos já carregados.
import { custoDoItem } from "../../lib/custoDaVenda.js";
import { somaDosItens } from "../../lib/valorDoItem.js";
import { minutosEntreISO } from "./tempoEContato.js";

// Cada etapa mede o intervalo entre dois horários que o pedido já registra.
export const tempoDaVenda = (o) => minutosEntreISO(o.createdAtISO, o.updatedAtISO);
export const tempoDePreparo = (o) => minutosEntreISO(o.preparoEmISO, o.prontoEmISO);
export const tempoAteACozinha = (o) => minutosEntreISO(o.createdAtISO, o.preparoEmISO);
export const tempoDeFechamento = (o) => minutosEntreISO(o.prontoEmISO, o.updatedAtISO);

// Média dos tempos que existem; 0 quando nenhum pedido tem o registro.
export function mediaDoTempo(pedidos, tempoDe) {
  const validos = pedidos.map(tempoDe).filter((v) => v != null);
  return validos.length ? validos.reduce((s, v) => s + v, 0) / validos.length : 0;
}

export function mapaDeCustos(products) {
  return Object.fromEntries(products.map((p) => [p.name, Number(p.cost) || 0]));
}

// Venda e custo dos itens com custo conhecido no dia da venda. Item sem custo fica fora do lucro, como no Dashboard.
export function custoDoPedido(o, custoPorNome) {
  const conhecidos = o.items.map((it) => ({ it, custo: custoDoItem(it, custoPorNome[it.name]) })).filter((x) => x.custo != null);
  return {
    vendido: somaDosItens(conhecidos.map((x) => x.it)),
    custo: conhecidos.reduce((s, x) => s + x.custo * x.it.quantity, 0),
    completo: conhecidos.length === o.items.length,
  };
}

// Lucro estimado do pedido: o que os itens com custo renderam.
export function margemDoCupom(o, custoPorNome) {
  const { vendido, custo } = custoDoPedido(o, custoPorNome);
  return vendido - custo;
}

export const categoriaDoItem = (it, catPorNomeProd) => catPorNomeProd[it.name] || "Outros";


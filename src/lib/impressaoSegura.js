// Nome, observação, mesa e comanda vêm de quem faz o pedido (inclusive pelo cardápio público).
// As impressões montam a página em texto HTML: sem este tratamento, o que o cliente digitou seria
// executado na tela de quem imprime.
import { escHtml } from "./relatorios/exportacao.js";

const texto = (v) => (typeof v === "string" ? escHtml(v) : v);
const lista = (v) => (Array.isArray(v) ? v.map(texto) : v);

export function pedidoSeguro(pedido) {
  return {
    ...pedido,
    customer: texto(pedido.customer),
    table: texto(pedido.table),
    command: texto(pedido.command),
    createdAt: texto(pedido.createdAt),
    items: (pedido.items || []).map((it) => ({
      ...it,
      name: texto(it.name),
      observation: texto(it.observation),
      removedIngredients: lista(it.removedIngredients),
      extraIngredients: lista(it.extraIngredients),
      selectedIngredients: lista(it.selectedIngredients),
    })),
  };
}

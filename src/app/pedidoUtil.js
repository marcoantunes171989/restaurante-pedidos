// Utilitários puros de pedido, carrinho, acesso e impressão térmica usados em
// várias telas do app.
import { totalPedido } from "../lib/relatorios/analiseVendas.js";
import { somaDosItens } from "../lib/valorDoItem.js";

// Item novo no carrinho: quantidade 1 e os ingredientes do produto marcados.
export function createCartItem(produto) {
  return {
    ...produto,
    quantity: 1,
    observation: "",
    selectedIngredients: [...(produto.ingredients || [])],
    removedIngredients: [],
    extraIngredients: [],
    extraIngredientInput: "",
  };
}

// Total cobrado do pedido: a mesma conta dos relatórios (lib/relatorios/analiseVendas.js).
export function totalComTaxa(pedido) {
  return totalPedido(pedido);
}

// Soma dos itens (cada um arredondado ao centavo, como no caixa), sem taxa de serviço.
export function orderTotal(pedido) {
  return somaDosItens(pedido.items);
}
// Pedido externo de RETIRADA ou ENTREGA (o cliente leva o produto embora):
// só pode ser liberado depois do pagamento confirmado no caixa. "Consumo no
// local", mesmo vindo do canal externo, não entra aqui: esse pagamento é
// sempre no fechamento da conta. Função pura, usada tanto pela trava real
// (marcarEntregue) quanto pelo aviso do card da cozinha.
export function pedidoExigePagamentoAntesDeEntregar(pedido) {
  const externo = pedido?.table === "Externo" || /^EXT-/.test(pedido?.command || "");
  return externo && /retirada|entrega/i.test(pedido?.table || "");
}

export function pedidoAguardandoPagamento(pedido) {
  return pedidoExigePagamentoAntesDeEntregar(pedido) && pedido?.paymentStatus !== "paid";
}

// Escolhas do produto (ponto da carne, sabor, tamanho…), só os nomes.
export const nomesDasOpcoes = (item) => (item?.selectedOptions || []).map((o) => o?.nome).filter(Boolean).join(", ");

// "Opções: …", "Sem: …", "Adicionar: …" e "Obs.: …" do item, separados por " • ".
export function itemDetails(item) {
  const lista = (rotulo, itens) => (itens?.length ? `${rotulo}: ${itens.join(", ")}` : null);
  const opcoes = nomesDasOpcoes(item);
  return [
    opcoes ? `Opções: ${opcoes}` : null,
    lista("Sem", item.removedIngredients),
    lista("Adicionar", item.extraIngredients),
    item.observation ? `Obs.: ${item.observation}` : null,
  ].filter(Boolean).join(" • ");
}

// Pedido do iFood ainda aberto é fechado pela tela iFood (valores do iFood), não pelo caixa.
export const semIfoodAberto = (lista) => lista.filter((o) => !(o.origem === "ifood" && o.paymentStatus !== "paid"));

// O usuário precisa estar ativo e ter o acesso na lista.
export function canAccess(usuario, idAcesso) {
  return Boolean(usuario && usuario.active && usuario.accessIds.includes(idAcesso));
}

const REGRAS_CUPOM_TERMICO = [
  "",
  "    @page { size: 80mm auto; margin: 0; }",
  "    * { box-sizing: border-box; }",
  "    body { width: 80mm; margin: 0 auto; padding: 6mm 5mm; font-family: 'Inter', system-ui, -apple-system, 'Segoe UI', Arial, sans-serif; font-size: 12px; color:#000; }",
  "    .c{text-align:center} .b{font-weight:bold} .big{font-size:15px} .sm{font-size:10px} .mut{color:#444}",
  "    .row{display:flex;justify-content:space-between;gap:8px}",
  "    .obs{font-size:10px;color:#333;padding-left:8px}",
  "    .hr{border-top:1px dashed #000;margin:6px 0}",
  "    .hr2{border-top:2px solid #000;margin:6px 0}",
  "",
];
const ESTILO_CUPOM_TERMICO = REGRAS_CUPOM_TERMICO.join("\n");

// Abre a janela de impressão no padrão térmico 80mm (automação comercial, não
// fiscal). Recebe o corpo já em HTML, aplica o estilo padrão e imprime.
export function abrirImpressaoTermica(tituloDoc, corpoHTML) {
  const janela = window.open("", "_blank", "width=400,height=680");
  if (!janela) return;
  janela.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>${tituloDoc}</title>
  <style>${ESTILO_CUPOM_TERMICO}  </style></head><body>${corpoHTML}
  <script>window.onload=function(){window.print();}</script></body></html>`);
  janela.document.close();
}

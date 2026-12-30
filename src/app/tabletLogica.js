// Regras puras da tela do tablet do cliente (cardápio de mesa): ícones de
// categoria, promoções por produto, combos, validade de ofertas e o resumo da
// conta da mesa. Nada aqui toca em React nem em rede.
import { CakeSlice, Coffee, CupSoda, Drumstick, Gift, Hamburger, IceCreamBowl, Pizza, Salad, Soup, Star, Tag, UtensilsCrossed } from "lucide-react";
import { ingredientesRetiraveis } from "../lib/descricaoDoProduto.js";
import { formatCurrency } from "../lib/formatCurrency.js";
import { somaDosItens } from "../lib/valorDoItem.js";

// Primeira regra que casar com o nome da categoria define o ícone (Lucide).
const ICONES_POR_TERMO = [
  [["entrada"], Salad],
  [["prato", "principal"], UtensilsCrossed],
  [["massa"], Soup],
  [["pizza"], Pizza],
  [["hamb", "lanche", "burg"], Hamburger],
  [["bebida", "suco", "drink"], CupSoda],
  [["sobremesa", "doce"], CakeSlice],
  [["combo"], Gift],
  [["promo"], Tag],
  [["açaí", "acai", "copo", "tigela", "bowl"], IceCreamBowl],
  [["café", "cafe"], Coffee],
  [["vitamina", "shake"], CupSoda],
  [["porç", "porc"], Drumstick],
];

export function iconeCategoria(nome) {
  const texto = (nome || "").toLowerCase();
  if (texto === "todos") return Star;
  const regra = ICONES_POR_TERMO.find(([termos]) => termos.some((t) => texto.includes(t)));
  return regra ? regra[1] : UtensilsCrossed;
}

// Unidades do produto no carrinho (fora de combo), somando as linhas com personalização diferente. null = nenhuma.
export function noCarrinhoDoProduto(cart, produtoId) {
  const quantity = cart.filter((c) => c.id === produtoId && !c.comboId).reduce((soma, c) => soma + c.quantity, 0);
  return quantity > 0 ? { quantity } : null;
}

// { idDaCategoria: nomeDaCategoria } a partir das categorias do banco.
export function nomesDeCategoriaPorId(categoriasDb) {
  const mapa = {};
  (categoriasDb || []).forEach((c) => {
    mapa[c.id] = c.nome;
  });
  return mapa;
}

// Ids de produto de uma promoção (lista nova ou o campo único legado).
function idsDaPromocao(promo) {
  if (Array.isArray(promo.produtoIds) && promo.produtoIds.length) return promo.produtoIds;
  return promo.produtoId ? [promo.produtoId] : [];
}

// Melhor desconto vigente para um produto (combos não descontam por produto).
// Devolve { preco, original, label } ou null.
export function melhorPromocaoDoProduto(item, promocoes, nomePorIdCategoria) {
  const base = Number(item?.price) || 0;
  if (!base) return null;
  let melhor = null;
  for (const promo of promocoes) {
    if (promo.tipo === "combo") continue;
    const ids = idsDaPromocao(promo);
    const temAlvo = ids.length > 0 || promo.categoriaId != null;
    const alvoProduto = ids.includes(item.id);
    const alvoCategoria = promo.categoriaId != null && nomePorIdCategoria[promo.categoriaId] === item.category;
    if (temAlvo && !(alvoProduto || alvoCategoria)) continue;

    let preco;
    let label;
    if (promo.descontoPercent != null && promo.descontoPercent > 0) {
      preco = base * (1 - promo.descontoPercent / 100);
      label = `-${promo.descontoPercent}%`;
    } else if (promo.descontoValor != null && promo.descontoValor > 0) {
      preco = Math.max(0, base - promo.descontoValor);
      label = `-${formatCurrency(promo.descontoValor)}`;
    } else {
      continue;
    }
    preco = Math.round(preco * 100) / 100;
    if (preco < base && (melhor == null || preco < melhor.preco)) melhor = { preco, original: base, label };
  }
  return melhor;
}

// Combos: pacote de preço fechado (descontoValor) com os produtos cadastrados.
export function montarCombos(promocoes, produtos) {
  return promocoes
    .filter((p) => p.tipo === "combo" && Number(p.descontoValor) > 0)
    .map((promo) => {
      const itens = idsDaPromocao(promo)
        .map((id) => (produtos || []).find((x) => x.id === id))
        .filter(Boolean);
      const somaOriginal = itens.reduce((soma, it) => soma + (Number(it.price) || 0), 0);
      return { promo, itens, somaOriginal, precoCombo: Number(promo.descontoValor) };
    })
    .filter((c) => c.itens.length >= 1 && c.somaOriginal > 0);
}

const DIAS_ABREVIADOS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

// "18:00:00" -> "18h"; "18:30:00" -> "18h30".
function horaCurta(hora) {
  if (!hora) return "";
  const hh = hora.slice(0, 2);
  const mm = hora.slice(3, 5);
  return mm === "00" ? `${hh}h` : `${hh}h${mm}`;
}

// Texto de validade da oferta: dias da semana (se restritos) e janela de horário.
export function validadeDaOferta(promo) {
  const partes = [];
  const dias = promo.diasSemana;
  if (Array.isArray(dias) && dias.length > 0 && dias.length < 7) {
    partes.push(dias.map((d) => DIAS_ABREVIADOS[d]).join(", "));
  }
  if (promo.horaInicio || promo.horaFim) {
    partes.push(`${horaCurta(promo.horaInicio) || "…"}–${horaCurta(promo.horaFim) || "…"}`);
  }
  return partes.join(" · ");
}

// Só é "personalizável" quem tem de fato grupos de opções, adicionais ou
// ingredientes cadastrados — nunca um selo genérico.
export function produtoPersonalizavel(item, gruposOpcoes) {
  const temGrupo = (gruposOpcoes || []).some((g) => g.produtoId === item.id && g.ativo !== false);
  const temAdicional = (item.adicionais || []).some((a) => a && a.nome);
  const temIngrediente = ingredientesRetiraveis(item).length > 0;
  return temGrupo || temAdicional || temIngrediente;
}

// Situação geral da conta da mesa, combinando andamento e pagamento. É o texto
// do botão "Pedidos" do cabeçalho; `tom` escolhe a cor do selo.
export function situacaoDaConta(pedidos) {
  if (pedidos.length === 0) return { status: null, tom: null };
  let status = "Pedido recebido";
  if (pedidos.some((o) => o.paymentStatus === "requested")) status = "Fechamento solicitado";
  else if (pedidos.every((o) => o.paymentStatus === "paid")) status = "Pagamento confirmado";
  else if (pedidos.every((o) => o.status === "delivered")) status = "Pedidos entregues";
  else if (pedidos.some((o) => o.status === "ready")) status = "Pedido pronto";
  else if (pedidos.some((o) => o.status === "preparing")) status = "Em preparação";

  let tom = "info";
  if (["Pagamento confirmado", "Pedidos entregues", "Pedido pronto"].includes(status)) tom = "success";
  else if (["Fechamento solicitado", "Em preparação"].includes(status)) tom = "warning";
  return { status, tom };
}

const ETAPAS_DO_PEDIDO = ["received", "preparing", "ready", "delivered"];

// Etapa mais avançada entre os pedidos (0..3); -1 quando não há pedido.
export function etapaMaisAvancada(pedidos) {
  if (!pedidos.length) return -1;
  return Math.max(0, ...pedidos.map((o) => ETAPAS_DO_PEDIDO.indexOf(o.status)));
}

// Pedidos da mesa agrupados por comanda, com o subtotal de cada uma.
export function agruparPorComanda(pedidos) {
  return pedidos.reduce((grupos, pedido) => {
    const chave = pedido.command;
    if (!grupos[chave]) grupos[chave] = { comanda: chave, pedidos: [], subtotal: 0 };
    grupos[chave].pedidos.push(pedido);
    grupos[chave].subtotal += somaDosItens(pedido.items);
    return grupos;
  }, {});
}

const JANELA_MESA_EM_USO_MS = 5 * 60 * 1000;

// Mesas em uso por OUTRO aparelho (atividade nos últimos 5 minutos).
export function mesasEmUsoPorOutros(dispositivos, meuDeviceId) {
  const ocupadas = new Set();
  (dispositivos || []).forEach((d) => {
    if (d.deviceId === meuDeviceId || !d.mesa) return;
    const ativo = d.ultimaAtividade && Date.now() - new Date(d.ultimaAtividade).getTime() < JANELA_MESA_EM_USO_MS;
    if (ativo) ocupadas.add(String(d.mesa));
  });
  return ocupadas;
}

// Mesas com pedido em aberto (nem pago, nem cancelado) — "ocupada", mas ainda
// selecionável com confirmação, ao contrário de "em uso em outro aparelho".
export function mesasComPedidoEmAberto(pedidos) {
  const mesas = new Set();
  (pedidos || []).forEach((o) => {
    const achou = /^Mesa (\d+)/.exec(o.table || "");
    if (achou && o.paymentStatus !== "paid" && o.status !== "cancelled") mesas.add(String(Number(achou[1])));
  });
  return mesas;
}

// Produtos em destaque da vitrine: os marcados como destaque; se não houver,
// os que têm selo/badge. No máximo 8.
export function produtosEmDestaque(itens) {
  const marcados = itens
    .filter((i) => i.isFeatured && i.showOnHome !== false)
    .sort((a, b) => (a.featuredOrder ?? 0) - (b.featuredOrder ?? 0));
  const comSelo = itens.filter((i) => i.badge);
  return (marcados.length > 0 ? marcados : comSelo).slice(0, 8);
}

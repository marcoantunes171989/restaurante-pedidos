// ════════════════════════════════════════════════════════════
//  Confere os preços do carrinho com o cadastro e as promoções de AGORA, antes do envio do pedido.
//  O servidor sempre recalcula o preço: sem esta conferência, o cliente via R$ 20 (promoção que acabou
//  com o item já no carrinho) e o pedido era gravado a R$ 25. Aqui se refaz a mesma conta do servidor
//  (pub_criar_pedido_v2) para avisar e pedir nova confirmação. Função pura.
// ════════════════════════════════════════════════════════════
import { melhorPromocaoDoProduto, montarCombosVigentes, montarItensDoCombo } from "./cardapioPublicoRegras.js";
import { itemDeCarrinho } from "./repetirPedido.js";

const centavos = (valor) => Math.round((Number(valor) || 0) * 100);
const totalDe = (linhas) => linhas.reduce((soma, l) => soma + centavos(l.price * l.quantity), 0);

// Produto, opção ou adicional que saiu do cadastro mantém o que está na tela: o servidor recusa o pedido com aviso.
function linhaAvulsa(linha, { produtosPorId, opcoesPorId, promoDoProduto }) {
  const produto = produtosPorId.get(String(linha.id));
  if (!produto) return linha;
  // Opção sem optionId (carrinho antigo) não é enviada, então não entra no preço.
  const selectedOptions = (linha.selectedOptions || []).filter((o) => o.optionId != null)
    .map((o) => ({ ...o, preco: opcoesPorId.get(String(o.optionId))?.precoDelta ?? o.preco }));
  const { price, precoOriginal, economiaUnit = 0 } = itemDeCarrinho(produto, promoDoProduto(produto), {
    selectedOptions, extraIngredients: linha.extraIngredients || [],
  });
  return { ...linha, price: centavos(price) / 100, precoOriginal, economiaUnit, ...(linha.selectedOptions ? { selectedOptions } : {}) };
}

const idsOrdenados = (itens) => itens.map((i) => String(i.id)).sort().join(",");

// Preço fechado repartido entre os itens; null quando o combo acabou ou mudou de itens.
function linhasDoCombo(linhas, combo) {
  if (!combo || idsOrdenados(combo.itens) !== idsOrdenados(linhas)) return null;
  const novos = montarItensDoCombo(combo);
  return linhas.map((linha) => {
    const [novo] = novos.splice(novos.findIndex((n) => String(n.id) === String(linha.id)), 1);
    return { ...linha, price: novo.price, precoOriginal: novo.precoOriginal, economiaUnit: novo.economiaUnit };
  });
}

/**
 * `promocoes`: só as vigentes neste instante. Devolve { carrinho, mudancas }; cada mudança traz o que o cliente via (`de`)
 * e o que vale agora (`para`), em reais, já com a quantidade. Combo encerrado é desfeito e os itens voltam ao preço normal.
 */
export function reprecarCarrinho(carrinho, { produtos = [], opcoes = [], promocoes = [], catNomePorId = {}, formatarMoeda = String }) {
  const contexto = {
    produtosPorId: new Map(produtos.map((p) => [String(p.id), p])),
    opcoesPorId: new Map(opcoes.map((o) => [String(o.id), o])),
    promoDoProduto: (produto) => melhorPromocaoDoProduto(produto, promocoes, catNomePorId, formatarMoeda),
  };
  const combos = new Map(montarCombosVigentes(promocoes, produtos).map((c) => [String(c.promo.id), c]));
  const novas = new Map(); // linha antiga → linha conferida
  const mudancas = [];
  const conferir = (antes, depois, nome, extra = {}) => {
    antes.forEach((linha, i) => novas.set(linha, depois[i]));
    const de = totalDe(antes), para = totalDe(depois);
    if (de !== para || extra.comboDesfeito) mudancas.push({ nome, de: de / 100, para: para / 100, ...extra });
  };

  for (const linha of carrinho) {
    if (novas.has(linha)) continue;
    if (!linha.comboId) {
      conferir([linha], [linhaAvulsa(linha, contexto)], `${linha.quantity}× ${linha.name}`);
      continue;
    }
    const doCombo = carrinho.filter((l) => l.comboId === linha.comboId);
    const mantido = linhasDoCombo(doCombo, combos.get(String(linha.comboPromoId)));
    const nome = `Combo ${linha.comboNome || ""}`.trim();
    if (mantido) conferir(doCombo, mantido, nome);
    else {
      const soltas = doCombo.map((l) => linhaAvulsa({ ...l, price: Number(l.precoOriginal) || l.price, economiaUnit: 0, comboId: undefined, comboNome: undefined, comboPromoId: undefined }, contexto));
      conferir(doCombo, soltas, nome, { comboDesfeito: true });
    }
  }
  return { carrinho: carrinho.map((linha) => novas.get(linha)), mudancas };
}

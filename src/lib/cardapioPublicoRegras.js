// Regras puras do cardápio público (cliente final), separadas da tela
// src/CardapioPublico.jsx para poderem ser lidas e testadas sem React.
// Nada aqui toca em DOM, rede ou estado do componente; só entra e sai dado.

/* ------------------------------------------------------------------ */
/* Constantes                                                          */
/* ------------------------------------------------------------------ */

// Id da seção "Destaques da casa" na navegação de categorias. Nunca colide
// com categoria real: os ids reais são numéricos ou começam com "cat-".
export const CATEGORIA_DESTAQUES = "destaques-da-casa";

// Pesquisa de satisfação, controlada em localStorage (sobrevive a recarga e
// evita repetir o convite):
//   PEND = pedidos feitos neste aparelho que aguardam conclusão (pago e
//          retirado/entregue) para serem pesquisados;
//   DONE = pedidos já pesquisados ou dispensados, que nunca mais voltam.
export const SURVEY_PEND_KEY = "pp_survey_pend";
export const SURVEY_DONE_KEY = "pp_survey_done";

// Quantos ids a pesquisa guarda no aparelho (os mais recentes).
const LIMITE_IDS_PESQUISA = 200;

const DIAS_CURTOS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

/* ------------------------------------------------------------------ */
/* Texto e números                                                     */
/* ------------------------------------------------------------------ */

// Busca do cardápio: compara sem acento e sem diferença de maiúsculas.
export function semAcento(valor) {
  return String(valor || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

// Converte o pedido mínimo salvo ("20,00", "20" ou "20.00") em reais.
export function parseMoedaBR(valor) {
  if (valor == null || valor === "") return 0;
  let texto = String(valor).replace(/[^\d.,]/g, "");
  if (!texto) return 0;
  if (texto.includes(",")) texto = texto.replace(/\./g, "").replace(",", ".");
  const numero = parseFloat(texto);
  return isFinite(numero) ? numero : 0;
}

// Rolagem programática: instantânea ("auto") quando o sistema pede menos
// movimento, suave caso contrário. Vale para clique em categoria, em "Todos",
// em oferta e para a centralização do chip ativo.
export function motionOk() {
  try {
    return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return true;
  }
}

/* ------------------------------------------------------------------ */
/* Persistência da pesquisa de satisfação                              */
/* ------------------------------------------------------------------ */

export function lerSetLS(chave) {
  try {
    return new Set(JSON.parse(localStorage.getItem(chave) || "[]"));
  } catch {
    return new Set();
  }
}

export function salvarSetLS(chave, conjunto) {
  try {
    const ultimos = [...conjunto].slice(-LIMITE_IDS_PESQUISA);
    localStorage.setItem(chave, JSON.stringify(ultimos));
  } catch {
    /* A pesquisa de satisfação é conveniência local, não é crítica. */
  }
}

/* ------------------------------------------------------------------ */
/* Status do pedido na ótica do cliente                                */
/* ------------------------------------------------------------------ */

// Modo de recebimento REAL de um pedido. Saber se o canal é "externo" (link)
// ou "mesa" (QR) não basta: dentro do externo, "Consumir no local" e
// "Retirada no balcão" são fluxos distintos. O rótulo já vem gravado em
// pedido.table ("Externo · Consumo no local", "Externo · Retirada",
// "Externo · Entrega") e define o texto de "pronto"/"entregue": mesa e consumo
// no local são sempre "servidos".
export function modoEntregaPedido(pedido, modoExterno) {
  if (!modoExterno) return "mesa";
  const rotulo = pedido.table || "";
  if (/retirada/i.test(rotulo)) return "retirada";
  if (/entrega/i.test(rotulo)) return "entrega";
  // "Consumo no local" e qualquer formato antigo ou desconhecido.
  return "local";
}

// Pedido de ENTREGA que já saiu da loja e ainda não foi pago está "em rota",
// mesma leitura do quadro de delivery do caixa (PdvDeliveryStrip). Desde a
// migration 289 o caixa DESPACHA o pedido pronto (entregador, hora de saída e
// código), e pronto + despachado = em rota. A leitura antiga (entregue e não
// pago) segue valendo para pedidos sem despacho.
export function pedidoEmRota(pedido, modo) {
  if (modo !== "entrega") return false;
  // O entregador já confirmou com o código (migration 292).
  if (pedido.entregueClienteEmISO) return false;
  if (pedido.status === "ready" && pedido.saiuEntregaEmISO) return true;
  return pedido.status === "delivered" && pedido.paymentStatus !== "paid";
}

// Rótulo amigável do status operacional (enum oficial STATUS_DB_PARA_APP e
// STATUS_APP_PARA_DB, nunca um valor inventado), sem confundir consumo
// local/mesa ("Entregue") com retirada ("Retirado") nem com entrega.
export function statusClienteLabel(pedido, modo) {
  if (pedido.status === "cancelled") return "Cancelado";
  if (pedidoEmRota(pedido, modo)) return "Saiu para entrega";
  if (pedido.status === "delivered") return modo === "retirada" ? "Retirado" : "Entregue";
  if (pedido.status === "ready") {
    if (modo === "retirada") return "Pronto para retirada";
    if (modo === "entrega") return "Pronto para entrega";
    return "Pronto para servir";
  }
  if (pedido.status === "preparing") return "Em preparação";
  return "Recebido";
}

// Visão geral da conta (todos os pedidos acompanhados): o texto e o tom do
// selo. Só combina os status oficiais já existentes (operacional e de
// pagamento) e o tom deriva das MESMAS condições, nunca do texto: aguardando
// ação = âmbar, concluído = verde, recebido = azul.
export function resumoStatusDaConta(pedidos) {
  const temPedidos = pedidos.length > 0;
  const contaSolicitada = pedidos.some((o) => o.paymentStatus === "requested");
  const contaPaga = temPedidos && pedidos.every((o) => o.paymentStatus === "paid");
  const podeFechar = temPedidos && pedidos.every((o) => o.status === "delivered");
  const algumPronto = pedidos.some((o) => o.status === "ready");
  const algumEmPreparo = pedidos.some((o) => o.status === "preparing");

  let texto = null;
  if (temPedidos) {
    if (contaSolicitada) texto = "Fechamento solicitado";
    else if (contaPaga) texto = "Pagamento confirmado";
    else if (podeFechar) texto = "Pedidos entregues";
    else if (algumPronto) texto = "Pedido pronto";
    else if (algumEmPreparo) texto = "Em preparação";
    else texto = "Pedido recebido";
  }

  let tom = "info";
  if (contaSolicitada) tom = "warning";
  else if (contaPaga || podeFechar || algumPronto) tom = "success";
  else if (algumEmPreparo) tom = "warning";

  return { contaSolicitada, contaPaga, podeFechar, texto, tom };
}

/* ------------------------------------------------------------------ */
/* Ofertas, promoções e combos                                         */
/* ------------------------------------------------------------------ */

// Ids de produto de uma promoção: a lista nova ou, na falta dela, o campo
// antigo de produto único.
function idsDaPromocao(promo) {
  if (Array.isArray(promo.produtoIds) && promo.produtoIds.length) return promo.produtoIds;
  return promo.produtoId ? [promo.produtoId] : [];
}

// Melhor desconto aplicável a um produto (por produto vinculado, por
// categoria ou geral). Devolve { preco, original, label, nome } ou null.
// `catNomePorId` e `formatarMoeda` entram por parâmetro para a regra seguir
// sem dependência de React nem do App.
export function melhorPromocaoDoProduto(item, promosVigentes, catNomePorId, formatarMoeda) {
  const base = Number(item?.price) || 0;
  if (!base) return null;

  let melhor = null;
  for (const promo of promosVigentes) {
    // Combos são tratados como pacote (ver montarCombosVigentes).
    if (promo.tipo === "combo") continue;

    const ids = idsDaPromocao(promo);
    const temAlvo = ids.length > 0 || promo.categoriaId != null;
    const alvoProduto = ids.includes(item.id);
    // Migration 068: compara por ID quando o produto já tem categoriaId (vínculo
    // real, imune a categoria renomeada); o nome é só o plano B para produto
    // ainda não migrado. String() porque bigint chega como number OU string.
    const alvoCategoria =
      promo.categoriaId != null &&
      (item.categoriaId != null
        ? String(item.categoriaId) === String(promo.categoriaId)
        : catNomePorId[promo.categoriaId] === item.category);
    // Tem alvo e nenhum bateu: pula. Sem alvo, a promoção é geral.
    if (temAlvo && !(alvoProduto || alvoCategoria)) continue;

    let preco;
    let label;
    if (promo.descontoPercent != null && promo.descontoPercent > 0) {
      preco = base * (1 - promo.descontoPercent / 100);
      label = `-${promo.descontoPercent}%`;
    } else if (promo.descontoValor != null && promo.descontoValor > 0) {
      preco = Math.max(0, base - promo.descontoValor);
      label = `-${formatarMoeda(promo.descontoValor)}`;
    } else {
      // Promoção sem desconto numérico (combo ou destaque) não altera preço.
      continue;
    }
    preco = Math.round(preco * 100) / 100;
    if (preco < base && (melhor == null || preco < melhor.preco)) {
      melhor = { preco, original: base, label, nome: promo.nome };
    }
  }
  return melhor;
}

// Combos vigentes: promoção do tipo "combo" com preço fechado e produtos
// definidos. Cada combo vira um conjunto de produtos cujo preço é depois
// distribuído de forma proporcional.
export function montarCombosVigentes(promosVigentes, produtos) {
  return promosVigentes
    .filter((promo) => promo.tipo === "combo" && Number(promo.descontoValor) > 0)
    .map((promo) => {
      const itens = idsDaPromocao(promo)
        .map((id) => produtos.find((produto) => produto.id === id))
        .filter(Boolean);
      const somaOriginal = itens.reduce((soma, item) => soma + (Number(item.price) || 0), 0);
      return { promo, itens, somaOriginal, precoCombo: Number(promo.descontoValor) };
    })
    .filter((combo) => combo.itens.length >= 1 && combo.somaOriginal > 0);
}

// Linhas de carrinho de um combo: o preço fechado é repartido em proporção ao
// preço original de cada item, e o último absorve o arredondamento para a
// soma bater exatamente no preço do combo.
export function montarItensDoCombo(combo, instante = Date.now()) {
  const instancia = `${combo.promo.id}-${instante}`;
  const fator = combo.precoCombo / combo.somaOriginal;
  const total = combo.itens.length;
  let acumulado = 0;

  return combo.itens.map((item, indice) => {
    const original = Number(item.price) || 0;
    const ehUltimo = indice === total - 1;
    const preco = ehUltimo
      ? Math.round((combo.precoCombo - acumulado) * 100) / 100
      : Math.round(original * fator * 100) / 100;
    acumulado += preco;
    return {
      id: item.id,
      name: item.name,
      price: preco,
      precoOriginal: original,
      economiaUnit: Math.max(0, original - preco),
      quantity: 1,
      category: item.category,
      comboId: instancia,
      comboNome: combo.promo.nome,
      comboPromoId: combo.promo.id,
      removedIngredients: [],
      extraIngredients: [],
      selectedOptions: [],
      observation: "",
      _uid: Date.now() + Math.random() + indice,
    };
  });
}

// "13h30" a partir de "13:30:00"; hora cheia vira "13h".
function horaCurta(hora) {
  if (!hora) return "";
  const hh = hora.slice(0, 2);
  const mm = hora.slice(3, 5);
  return mm === "00" ? `${hh}h` : `${hh}h${mm}`;
}

// Validade textual de uma oferta: dias da semana (quando não são todos) e
// janela de horário. Ex.: "Sex, Sáb · 18h–23h30".
export function descreverValidadeOferta(promo) {
  const partes = [];
  const dias = promo.diasSemana;
  if (Array.isArray(dias) && dias.length > 0 && dias.length < 7) {
    partes.push(dias.map((d) => DIAS_CURTOS[d]).join(", "));
  }
  if (promo.horaInicio || promo.horaFim) {
    partes.push(`${horaCurta(promo.horaInicio) || "…"}–${horaCurta(promo.horaFim) || "…"}`);
  }
  return partes.join(" · ");
}

/* ------------------------------------------------------------------ */
/* Mensagens de erro                                                   */
/* ------------------------------------------------------------------ */

// Convenção de erro controlado (migration 119, pub_criar_pedido_v2): toda
// validação de negócio da RPC vem com o prefixo "PPV2:" e só essas mensagens
// chegam ao cliente (sem o prefixo). Qualquer outra coisa (cast inesperado,
// falha de rede, erro bruto do Postgres/PostgREST) cai no aviso genérico, e
// nenhum detalhe técnico interno vaza para o cliente final.
export function traduzirErroDoPedido(erro) {
  const bruta = typeof erro?.message === "string" ? erro.message.trim() : "";
  const controlada = bruta.startsWith("PPV2:") ? bruta.slice(5).trim() : "";
  return controlada || "Erro ao enviar o pedido. Tente novamente.";
}

// Texto exibido quando o banco recusa o cancelamento pelo cliente
// (migration 286). `codigo` vem da RPC pública de cancelamento.
export function mensagemCancelamento(codigo) {
  if (codigo === "ja_em_preparo") {
    return "A loja já começou a preparar este pedido. Fale com a loja para cancelar.";
  }
  if (codigo === "ja_pago") {
    return "Este pedido já foi pago. Fale com a loja para cancelar.";
  }
  return "Não encontramos este pedido para cancelar. Fale com a loja.";
}

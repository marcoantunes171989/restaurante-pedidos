// Regras puras da integração iFood: do JSON do iFood para o formato do Pedido Prime. Sem rede e sem banco.
import { createHmac, timingSafeEqual } from "node:crypto";

const texto = (v) => String(v ?? "").trim();
const digitos = (v) => String(v ?? "").replace(/\D/g, "");
const centavos = (v) => Math.round((Number(v) || 0) * 100);
const reais = (c) => c / 100;
export const normNome = (v) => texto(v).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ");

/** Minutos que o iFood dá para a loja confirmar um pedido. */
export const MINUTOS_PARA_CONFIRMAR = 8;

/** Ordem das situações: evento atrasado nunca faz o pedido voltar. */
export const ORDEM_STATUS = ["novo", "aceito", "preparando", "pronto", "despachado", "concluido"];

export function avancaStatus(atual, novo) {
  if (!novo || atual === "cancelado" || atual === "concluido") return false;
  if (novo === "cancelado") return true;
  return ORDEM_STATUS.indexOf(novo) > ORDEM_STATUS.indexOf(atual);
}

const EVENTOS = {
  PLC: "novo", PLACED: "novo",
  CFM: "aceito", CONFIRMED: "aceito",
  PRS: "preparando", SPS: "preparando", PREPARATION_STARTED: "preparando",
  RTP: "pronto", READY_TO_PICKUP: "pronto",
  DSP: "despachado", DISPATCHED: "despachado",
  CON: "concluido", CONCLUDED: "concluido",
  CAN: "cancelado", CANCELLED: "cancelado",
};

/** Evento do iFood (polling ou webhook) em formato único. */
export function lerEvento(e) {
  const codigo = texto(e?.fullCode || e?.code).toUpperCase();
  const curto = texto(e?.code).toUpperCase();
  const orderId = texto(e?.orderId || e?.order?.id);
  const merchantId = texto(e?.merchantId || e?.merchant?.id);
  if (!orderId || !codigo) return null;
  return {
    id: texto(e?.id) || `${orderId}:${codigo}`,
    orderId,
    merchantId,
    codigo,
    status: EVENTOS[codigo] || EVENTOS[curto] || null,
    criadoEm: e?.createdAt || null,
    motivo: texto(e?.metadata?.reason || e?.metadata?.CANCEL_REASON || e?.metadata?.details),
    disputa: codigo.startsWith("HANDSHAKE_DISPUTE") || curto === "HSD",
    falhaCancelamento: codigo.includes("CANCELLATION_REQUEST_FAILED") || curto === "CARF",
  };
}

/** Assinatura do webhook: HMAC-SHA256 do corpo cru com o client secret, em hexadecimal. */
export function assinaturaValida(corpoCru, assinatura, segredo) {
  const recebida = texto(assinatura).toLowerCase().replace(/^sha256=/, "");
  if (!segredo || !/^[0-9a-f]{64}$/.test(recebida)) return false;
  const esperada = createHmac("sha256", segredo).update(corpoCru).digest("hex");
  return timingSafeEqual(Buffer.from(recebida), Buffer.from(esperada));
}

function complementos(item) {
  return (Array.isArray(item?.options) ? item.options : []).map((o) => {
    const q = Number(o?.quantity || 1);
    const extras = (Array.isArray(o?.customizations) ? o.customizations : []).map((c) => texto(c?.name)).filter(Boolean);
    const nome = [texto(o?.name), extras.length ? `(${extras.join(", ")})` : ""].filter(Boolean).join(" ");
    return { grupo: texto(o?.groupName) || "Complemento", nome: q > 1 ? `${q}x ${nome}` : nome, preco: reais(centavos(o?.price)) };
  }).filter((o) => o.nome);
}

/** Acha o produto da loja: vínculo salvo → código PDV (id do produto) → nome igual. */
export function acharProduto(item, { produtos = [], mapeamentos = [] } = {}) {
  const codigos = [item?.externalCode, item?.id, item?.uniqueId].map(texto).filter(Boolean);
  const porId = new Map(produtos.map((p) => [String(p.id), p]));
  for (const c of codigos) {
    const m = mapeamentos.find((x) => x.codigo_externo === c);
    if (m && porId.has(String(m.produto_id))) return porId.get(String(m.produto_id));
  }
  const pdv = texto(item?.externalCode);
  if (pdv && porId.has(pdv)) return porId.get(pdv);
  const nome = normNome(item?.name);
  const iguais = nome ? produtos.filter((p) => normNome(p.nome) === nome) : [];
  return iguais.length === 1 ? iguais[0] : null;
}

/**
 * Itens no formato de tab_pedidos.itens. O preço unitário já inclui os complementos, e a soma das linhas fecha
 * com o total de cada item (quando a divisão não é exata, o centavo que sobra vai numa linha separada).
 */
export function montarItens(itensIfood, contexto = {}) {
  const saida = [];
  for (const item of Array.isArray(itensIfood) ? itensIfood : []) {
    const qtd = Number(item?.quantity || 1);
    if (!(qtd > 0)) continue;
    const opcoes = complementos(item);
    const totalC = item?.totalPrice != null ? centavos(item.totalPrice) : Math.round(centavos(item?.unitPrice) * qtd) + centavos(item?.optionsPrice);
    const produto = acharProduto(item, contexto);
    const base = {
      productId: produto?.id ?? null,
      name: produto?.nome || texto(item?.name) || "Item iFood",
      selectedOptions: opcoes,
      observation: texto(item?.observations),
      codigoIfood: texto(item?.externalCode || item?.id),
      nomeIfood: texto(item?.name),
      semVinculo: !produto,
    };
    const unitC = Math.floor(totalC / qtd);
    const sobraC = totalC - Math.round(unitC * qtd);
    if (!Number.isInteger(qtd) || sobraC === 0) {
      saida.push({ ...base, quantity: qtd, price: reais(Number.isInteger(qtd) ? unitC : Math.round(totalC / qtd)) });
      continue;
    }
    saida.push({ ...base, quantity: qtd - sobraC, price: reais(unitC) });
    saida.push({ ...base, quantity: sobraC, price: reais(unitC + 1) });
  }
  return saida;
}

/** Como o pedido é pago: no app (online) ou na entrega (dinheiro/cartão). */
export function resumoPagamento(payments) {
  const pendente = (Array.isArray(payments?.methods) ? payments.methods : []).filter((m) => m?.prepaid !== true && texto(m?.type).toUpperCase() !== "ONLINE");
  if (!(Number(payments?.pending) > 0) || !pendente.length) return { tipo: "online", trocoPara: null };
  const emDinheiro = pendente.find((m) => texto(m?.method).toUpperCase() === "CASH");
  if (!emDinheiro) return { tipo: "cartao", trocoPara: null };
  const troco = Number(emDinheiro?.cash?.changeFor || 0);
  return { tipo: "dinheiro", trocoPara: troco > 0 ? troco : null };
}

/** Parte dos descontos do pedido que sai do bolso da loja (o patrocinado pelo iFood é repassado à loja). */
export function descontoDaLoja(beneficios) {
  let c = 0;
  for (const b of Array.isArray(beneficios) ? beneficios : []) {
    // Cupom sobre a taxa de entrega do iFood não reduz a venda da loja.
    if (texto(b?.target).toUpperCase() === "DELIVERY_FEE") continue;
    for (const s of Array.isArray(b?.sponsorshipValues) ? b.sponsorshipValues : []) {
      if (texto(s?.name).toUpperCase() === "MERCHANT") c += centavos(s?.value);
    }
  }
  return reais(c);
}

export function enderecoDoPedido(a) {
  if (!a) return null;
  const e = {
    CEP: digitos(a.postalCode), xLgr: texto(a.streetName || a.formattedAddress), nro: texto(a.streetNumber) || "S/N",
    xCpl: [a.complement, a.reference].map(texto).filter(Boolean).join(" · "), xBairro: texto(a.neighborhood),
    xMun: texto(a.city), UF: texto(a.state).toUpperCase().slice(0, 2), cMun: "",
  };
  return e.xLgr ? e : null;
}

/** JSON de detalhes do iFood → colunas de tab_ifood_pedido. */
export function normalizarPedido(d, contexto = {}) {
  const tipoRaw = texto(d?.orderType).toUpperCase();
  const tipo = tipoRaw === "TAKEOUT" ? "TAKEOUT" : tipoRaw === "DINE_IN" || tipoRaw === "INDOOR" ? "DINE_IN" : "DELIVERY";
  const entreguePor = tipo === "DELIVERY" ? (texto(d?.delivery?.deliveredBy).toUpperCase() === "MERCHANT" ? "MERCHANT" : "IFOOD") : null;
  const itens = montarItens(d?.items, contexto);
  const itensC = itens.reduce((s, i) => s + Math.round(centavos(i.price) * i.quantity), 0);
  // Entrega feita pelo iFood: a taxa é do iFood, não entra na venda da loja.
  const taxaC = entreguePor === "MERCHANT" ? centavos(d?.total?.deliveryFee) : 0;
  const descontoC = Math.min(itensC, centavos(descontoDaLoja(d?.benefits)));
  const pag = resumoPagamento(d?.payments);
  const agendado = texto(d?.orderTiming).toUpperCase() === "SCHEDULED";
  const criado = d?.createdAt ? new Date(d.createdAt) : new Date();
  const troco = Number(pag.trocoPara || 0);
  const totalC = itensC - descontoC + taxaC;
  const telefone = digitos(d?.customer?.phone?.number);
  const localizador = texto(d?.customer?.phone?.localizer);
  return {
    numero_ifood: texto(d?.displayId) || null,
    tipo,
    entregue_por: entreguePor,
    agendado_para: agendado ? d?.schedule?.deliveryDateTimeStart || d?.takeout?.takeoutDateTime || d?.delivery?.deliveryDateTime || null : null,
    preparar_em: agendado ? d?.preparationStartDateTime || null : null,
    confirmar_ate: new Date(criado.getTime() + MINUTOS_PARA_CONFIRMAR * 60000).toISOString(),
    cliente: texto(d?.customer?.name) || "Cliente iFood",
    // Telefone com localizador é a central mascarada do iFood: não serve como telefone do cliente.
    telefone: localizador ? null : telefone || null,
    documento: digitos(d?.customer?.documentNumber) || null,
    codigo_retirada: texto(d?.delivery?.pickupCode || d?.takeout?.pickupCode) || null,
    observacao: [d?.delivery?.observations, d?.extraInfo, localizador ? `Ligar ${texto(d?.customer?.phone?.number)} loc. ${localizador}` : ""].map(texto).filter(Boolean).join(" · ") || null,
    itens,
    endereco: tipo === "DELIVERY" ? enderecoDoPedido(d?.delivery?.deliveryAddress) : null,
    subtotal: reais(itensC),
    taxa_entrega: reais(taxaC),
    desconto_loja: reais(descontoC),
    total: reais(totalC),
    total_cliente: Number(d?.total?.orderAmount ?? reais(totalC)),
    pagamento_tipo: pag.tipo,
    troco_para: troco > 0 ? troco : null,
    detalhes: d || {},
  };
}

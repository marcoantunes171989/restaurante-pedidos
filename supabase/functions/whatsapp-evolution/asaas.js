// ════════════════════════════════════════════════════════════
//  Asaas — cobrança Pix por pedido na conta DA LOJA.
//  Docs: https://docs.asaas.com (QR estático: POST /v3/pix/qrCodes/static;
//  webhook: header "asaas-access-token"; evento PAYMENT_RECEIVED com o
//  pagamento — pixQrCodeId identifica o QR; transactionReceiptUrl = comprovante).
//
//  Sem Deno/IO direto: fetch injetável (tests/whatsapp/asaas.test.js).
// ════════════════════════════════════════════════════════════

export const ASAAS_URL = {
  sandbox: "https://api-sandbox.asaas.com/v3",
  producao: "https://api.asaas.com/v3",
};
export const EVENTOS_PAGO = ["PAYMENT_RECEIVED", "PAYMENT_CONFIRMED"];
export const VALIDADE_QR_SEGUNDOS = 2 * 3600; // QR do pedido vale 2 h

export class ErroAsaas extends Error {
  constructor(mensagem, status) { super(mensagem); this.status = status; }
}

export function criarAsaas({ apiKey, ambiente = "sandbox", fetchFn = fetch }) {
  const base = ASAAS_URL[ambiente];
  if (!base) throw new ErroAsaas("Ambiente do Asaas inválido.", 400);
  if (!apiKey) throw new ErroAsaas("Chave de API do Asaas não configurada.", 400);
  async function req(metodo, caminho, corpo) {
    const r = await fetchFn(`${base}${caminho}`, {
      method: metodo,
      headers: { "Content-Type": "application/json", access_token: apiKey, "User-Agent": "PedidoPrime" },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
    });
    const dados = await r.json().catch(() => ({}));
    if (!r.ok) {
      const msg = Array.isArray(dados?.errors) && dados.errors[0]?.description ? dados.errors[0].description : `Asaas respondeu ${r.status}`;
      throw new ErroAsaas(msg, r.status);
    }
    return dados;
  }
  return {
    /** Dados da conta (valida a chave de API). */
    conta: () => req("GET", "/myAccount"),
    /** Chaves Pix ativas da conta. */
    chavesPix: async () => {
      const d = await req("GET", "/pix/addressKeys?status=ACTIVE&limit=20");
      return (Array.isArray(d?.data) ? d.data : []).filter((k) => k && k.key);
    },
    /** QR Pix do pedido (valor fixo, pagamento único). */
    criarQr: ({ chave, valor, descricao, referencia, validadeSegundos = VALIDADE_QR_SEGUNDOS }) => req("POST", "/pix/qrCodes/static", {
      addressKey: chave, value: Math.round(Number(valor) * 100) / 100, description: String(descricao || "").slice(0, 37),
      format: "PAYLOAD", allowsMultiplePayments: false, expirationSeconds: validadeSegundos,
      externalReference: String(referencia || "").slice(0, 100),
    }),
    pagamento: (id) => req("GET", `/payments/${encodeURIComponent(id)}`),
    webhooks: () => req("GET", "/webhooks"),
    criarWebhook: ({ url, email, token }) => req("POST", "/webhooks", {
      name: "Pedido Prime — Pix pelo WhatsApp", url, email, enabled: true, interrupted: false,
      apiVersion: 3, authToken: token, sendType: "SEQUENTIALLY", events: EVENTOS_PAGO,
    }),
    atualizarWebhook: (id, { url, email, token }) => req("PUT", `/webhooks/${encodeURIComponent(id)}`, {
      url, email, enabled: true, interrupted: false, authToken: token, events: EVENTOS_PAGO,
    }),
  };
}

/** O payload do QR (copia e cola) vem em `payload`. */
export function copiaEColaDoQr(qr) {
  return String(qr?.payload || "").trim();
}

/** Lê o webhook do Asaas: só interessa pagamento recebido/confirmado. */
export function lerWebhookAsaas(body) {
  if (!body || typeof body !== "object") return null;
  const evento = String(body.event || "");
  const p = body.payment;
  if (!EVENTOS_PAGO.includes(evento) || !p || typeof p !== "object" || !p.id) return null;
  return {
    eventoId: String(body.id || ""),
    evento,
    pagamentoId: String(p.id),
    qrId: p.pixQrCodeId ? String(p.pixQrCodeId) : null,
    referencia: p.externalReference ? String(p.externalReference) : null,
    valor: Number(p.value) || 0,
    status: String(p.status || ""),
    tipo: String(p.billingType || ""),
    comprovante: p.transactionReceiptUrl ? String(p.transactionReceiptUrl) : null,
  };
}

/** O valor pago cobre a cobrança? (tolerância de 1 centavo) */
export function valorConfere(pago, esperado) {
  return Number(pago) + 0.01 >= Number(esperado);
}

/** Mensagem de confirmação na conversa, com o comprovante. */
export function textoPagamentoConfirmado({ nome, valor, pedido, comprovante }) {
  const v = Number(valor || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  return [
    `✅ *Pagamento confirmado!*`,
    `${nome ? `${nome}, r` : "R"}ecebemos o seu Pix de *${v}* do pedido *${pedido}*. Muito obrigado! 💚`,
    comprovante ? `🧾 Comprovante:\n${comprovante}` : "",
    "Seu pedido segue para o preparo e você recebe as próximas atualizações por aqui.",
  ].filter(Boolean).join("\n\n");
}

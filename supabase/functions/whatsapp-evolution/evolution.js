// ════════════════════════════════════════════════════════════
//  Cliente mínimo da Evolution API v2 (sem Deno; fetch injetável).
//  A chave global (EVOLUTION_API_KEY) fica só no servidor (secret da
//  Edge Function) — nunca no navegador.
// ════════════════════════════════════════════════════════════

export const EVENTOS_WEBHOOK = ["MESSAGES_UPSERT", "CONNECTION_UPDATE", "QRCODE_UPDATED"];

export class ErroEvolution extends Error {
  constructor(mensagem, status, corpo) {
    super(typeof mensagem === "string" ? mensagem : JSON.stringify(mensagem));
    this.name = "ErroEvolution";
    this.status = status;
    this.corpo = corpo;
  }
}

export function criarEvolution({ url, apiKey, fetchFn = globalThis.fetch, timeoutMs = 20000 }) {
  const base = String(url || "").replace(/\/+$/, "");
  if (!base || !apiKey) throw new ErroEvolution("Evolution API não configurada (EVOLUTION_URL / EVOLUTION_API_KEY).", 500);

  async function req(method, caminho, body) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    let r;
    try {
      r = await fetchFn(`${base}${caminho}`, {
        method,
        headers: { "Content-Type": "application/json", apikey: apiKey },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: ctrl.signal,
      });
    } catch (e) {
      throw new ErroEvolution(`Servidor do WhatsApp fora do ar (${e?.name === "AbortError" ? "tempo esgotado" : "sem conexão"}).`, 503);
    } finally {
      clearTimeout(t);
    }
    const texto = await r.text();
    let dados;
    try { dados = texto ? JSON.parse(texto) : null; } catch { dados = texto; }
    if (!r.ok) {
      const msg = dados?.response?.message || dados?.message || dados?.error || `HTTP ${r.status}`;
      throw new ErroEvolution(Array.isArray(msg) ? msg.join("; ") : String(msg), r.status, dados);
    }
    return dados;
  }

  const enc = encodeURIComponent;
  const webhookCfg = (urlWebhook) => ({ enabled: true, url: urlWebhook, byEvents: false, base64: true, events: EVENTOS_WEBHOOK });

  return {
    criarInstancia: (nome, urlWebhook) => req("POST", "/instance/create", {
      instanceName: nome, integration: "WHATSAPP-BAILEYS", qrcode: true,
      groupsIgnore: true, rejectCall: false, alwaysOnline: false, readMessages: false, readStatus: false, syncFullHistory: false,
      webhook: webhookCfg(urlWebhook),
    }),
    definirWebhook: (nome, urlWebhook) => req("POST", `/webhook/set/${enc(nome)}`, { webhook: webhookCfg(urlWebhook) }),
    conectar: (nome) => req("GET", `/instance/connect/${enc(nome)}`),
    estado: async (nome) => {
      const d = await req("GET", `/instance/connectionState/${enc(nome)}`);
      return String(d?.instance?.state || d?.state || "").toLowerCase();
    },
    buscar: async (nome) => {
      const d = await req("GET", `/instance/fetchInstances?instanceName=${enc(nome)}`);
      return Array.isArray(d) ? d[0] || null : d || null;
    },
    reiniciar: (nome) => req("POST", `/instance/restart/${enc(nome)}`),
    sair: (nome) => req("DELETE", `/instance/logout/${enc(nome)}`),
    apagar: (nome) => req("DELETE", `/instance/delete/${enc(nome)}`),
    enviarTexto: (nome, numero, texto, { delay = 1200 } = {}) => req("POST", `/message/sendText/${enc(nome)}`, { number: numero, text: texto, delay, linkPreview: true }),
    // Mídia recebida em base64 — reserva para quando o webhook não trouxer o arquivo.
    // Com a mensagem completa (key + message) a Evolution baixa do WhatsApp sem ter
    // guardado a mensagem (DATABASE_SAVE_DATA_NEW_MESSAGE=false).
    // Mensagens guardadas pela Evolution (DATABASE_SAVE_DATA_NEW_MESSAGE=true) desde um
    // instante (segundos Unix) — usado para recuperar o que não chegou pelo webhook.
    buscarMensagens: (nome, desdeSeg, pagina = 1) => req("POST", `/chat/findMessages/${enc(nome)}`, {
      where: { messageTimestamp: { gte: Math.floor(desdeSeg) } }, page: pagina, offset: 100,
    }),
    baixarMidia: (nome, messageId, mensagem = null) => req("POST", `/chat/getBase64FromMediaMessage/${enc(nome)}`, { message: mensagem || { key: { id: messageId } }, convertToMp4: false }),
  };
}

/** QR em data URL a partir da resposta de /instance/connect ou /instance/create. */
export function qrDaResposta(d) {
  const b = d?.base64 || d?.qrcode?.base64 || "";
  if (!b) return null;
  return b.startsWith("data:") ? b : `data:image/png;base64,${b}`;
}

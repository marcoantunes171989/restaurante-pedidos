// ════════════════════════════════════════════════════════════
//  Cliente da API do banco Cora (Open Finance) — emissão de boleto para o
//  fechamento de Convênio. Servidor APENAS (precisa do certificado mTLS
//  privado; nunca importar isto no navegador).
//
//  PENDÊNCIAS CONHECIDAS (não inventar sem a doc oficial/sandbox do Cora):
//   1. O formato exato do payload de POST /invoices (nomes de campo,
//      enum de payment_forms, formato do endereço) foi montado a partir da
//      documentação pública do Cora e PRECISA ser conferido/ajustado no
//      sandbox assim que houver credencial real — não testado ainda.
//   2. Autenticação é mTLS (certificado + chave privada do cofre do Cora,
//      gerados no painel de desenvolvedor) + client_id, nunca client_secret
//      sozinho. As variáveis de ambiente abaixo esperam o PEM completo.
//   3. Validação da assinatura do webhook (CORA_WEBHOOK_SECRET) é um
//      placeholder — o Cora pode usar HMAC num header específico; conferir
//      a doc do webhook antes de ligar em produção.
//
//  Variáveis de ambiente esperadas (configurar no Vercel, nunca no código):
//    CORA_CLIENT_ID        — client_id da conta Cora.
//    CORA_MTLS_CERT_PEM    — certificado mTLS (PEM) gerado no painel Cora.
//    CORA_MTLS_KEY_PEM     — chave privada (PEM) correspondente.
//    CORA_API_BASE_URL     — https://matls-clients.api.stage.cora.com.br (sandbox)
//                            ou https://matls-clients.api.cora.com.br (produção).
//    CORA_WEBHOOK_SECRET   — segredo combinado para validar o webhook.
// ════════════════════════════════════════════════════════════

import https from "node:https";

export function coraConfigurado() {
  return !!(process.env.CORA_CLIENT_ID && process.env.CORA_MTLS_CERT_PEM && process.env.CORA_MTLS_KEY_PEM && process.env.CORA_API_BASE_URL);
}

function agenteMtls() {
  return new https.Agent({ cert: process.env.CORA_MTLS_CERT_PEM, key: process.env.CORA_MTLS_KEY_PEM });
}

async function coraFetch(path, { method = "GET", body, token } = {}) {
  const base = process.env.CORA_API_BASE_URL;
  const r = await fetch(`${base}${path}`, {
    method,
    // @ts-ignore — `agent` é aceito pelo runtime Node do Vercel (fetch undici), não pelo browser.
    agent: agenteMtls(),
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new Error(data?.message || data?.error || `Cora HTTP ${r.status}`);
  return data;
}

/** OAuth2 client_credentials (mTLS) — token de acesso da conta Cora. */
export async function obterTokenCora() {
  const d = await coraFetch("/token", {
    method: "POST",
    body: { grant_type: "client_credentials", client_id: process.env.CORA_CLIENT_ID },
  });
  if (!d?.access_token) throw new Error("Cora não devolveu access_token.");
  return d.access_token;
}

/**
 * Emite um boleto (fatura) no Cora para o fechamento de Convênio.
 * @param {object} p
 * @param {string} p.codigo       identificador nosso (ex.: `convenio-fechamento-<id>`), idempotência do lado do Cora.
 * @param {object} p.destinatario { documento (CNPJ), nome, email?, endereco? } — empresa conveniada.
 * @param {number} p.valor        valor em reais.
 * @param {string} p.vencimento   data (YYYY-MM-DD).
 * @param {string} p.descricao    texto que aparece no boleto.
 * @returns {Promise<{ id:string, url:string, linhaDigitavel:string, codigoBarras:string }>}
 */
export async function emitirBoletoCora({ codigo, destinatario, valor, vencimento, descricao }) {
  if (!coraConfigurado()) throw new Error("CORA_NAO_CONFIGURADO");
  const token = await obterTokenCora();
  const payload = {
    code: codigo,
    customer: {
      name: destinatario?.nome,
      document: { identity: String(destinatario?.documento || "").replace(/\D/g, ""), type: "CNPJ" },
      email: destinatario?.email || undefined,
      address: destinatario?.endereco || undefined,
    },
    services: [{ name: "Convênio", description: descricao, amount: Math.round(Number(valor) * 100) }],
    payment_terms: { due_date: vencimento },
    payment_forms: ["BANK_SLIP"],
  };
  const d = await coraFetch("/invoices", { method: "POST", token, body: payload });
  return {
    id: d?.id, url: d?.payment_options?.bank_slip?.url || d?.url,
    linhaDigitavel: d?.payment_options?.bank_slip?.digitable || "",
    codigoBarras: d?.payment_options?.bank_slip?.barcode || "",
  };
}

/** Consulta o status atual do boleto (fallback caso o webhook não chegue). */
export async function consultarBoletoCora(boletoId) {
  if (!coraConfigurado()) throw new Error("CORA_NAO_CONFIGURADO");
  const token = await obterTokenCora();
  return coraFetch(`/invoices/${encodeURIComponent(boletoId)}`, { token });
}

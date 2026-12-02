// ════════════════════════════════════════════════════════════
//  POST /api/boleto-webhook-cora
//
//  Recebe a notificação de pagamento do Cora e dá baixa automática no
//  fechamento de Convênio correspondente (app_convenio_boleto_confirmar_pagamento,
//  via service role — RPC fechada para authenticated/anon de propósito, só
//  o servidor confirma pagamento). "code" do evento é o mesmo `codigo`
//  enviado na emissão: `convenio-fechamento-<fechamentoId>` (boleto-emitir.js).
//
//  PENDÊNCIAS CONHECIDAS (não inventar sem a doc oficial do webhook do Cora):
//   1. Nome/formato exato do campo de status "pago" no payload (events ou
//      invoice.status) — ajustar STATUS_PAGO conforme o payload real.
//   2. Validação de assinatura do webhook (header exato, HMAC x segredo
//      simples) — hoje só confere um header simples (CORA_WEBHOOK_SECRET),
//      é um placeholder até conferir a doc oficial.
// ════════════════════════════════════════════════════════════

const STATUS_PAGO = new Set(["PAID", "paid", "pago", "SETTLED"]);

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

function supabaseUrl() { return process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || ""; }
function serviceKey() { return process.env.SUPABASE_SERVICE_ROLE_KEY || ""; }

async function rpcServiceRole(nome, args) {
  const r = await fetch(`${supabaseUrl()}/rest/v1/rpc/${nome}`, {
    method: "POST",
    headers: { apikey: serviceKey(), authorization: `Bearer ${serviceKey()}`, "content-type": "application/json" },
    body: JSON.stringify(args),
  });
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new Error(data?.message || data?.error || `rpc ${nome} HTTP ${r.status}`);
  return data;
}

export default async function handler(req, res) {
  if (req.method !== "POST") return json(res, 405, { error: "method_not_allowed" });

  const segredoEsperado = process.env.CORA_WEBHOOK_SECRET || "";
  const segredoRecebido = req.headers["x-cora-webhook-secret"] || "";
  if (!segredoEsperado || segredoRecebido !== segredoEsperado) return json(res, 401, { error: "assinatura_invalida" });

  try {
    const evento = req.body || {};
    const codigo = evento?.invoice?.code || evento?.code || "";
    const status = evento?.invoice?.status || evento?.status || "";
    const m = /^convenio-fechamento-(\d+)$/.exec(String(codigo));
    if (!m) return json(res, 200, { ok: true, ignorado: "evento_nao_e_de_convenio" });
    if (!STATUS_PAGO.has(status)) return json(res, 200, { ok: true, ignorado: `status_${status}_nao_e_pagamento` });

    await rpcServiceRole("app_convenio_boleto_confirmar_pagamento", { p_fechamento_id: Number(m[1]) });
    return json(res, 200, { ok: true });
  } catch (e) {
    return json(res, 500, { error: "webhook_falhou", detalhe: e?.message || String(e) });
  }
}

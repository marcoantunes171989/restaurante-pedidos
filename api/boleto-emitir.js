// ════════════════════════════════════════════════════════════
//  POST /api/boleto-emitir
//
//  Emite o boleto bancário (Cora) do fechamento de Convênio selecionado e
//  grava o retorno em tab_fechamento_convenio (app_convenio_registrar_boleto).
//  Chamado pelo admin logo depois de emitir a NF-e consolidada (ver
//  src/App.jsx:emitirNfeFechamento). Autentica o caller com o próprio token
//  (Authorization: Bearer <access_token>) — a RPC confere capability/tenant
//  igual a qualquer outra chamada autenticada do admin.
//
//  PENDÊNCIA CONHECIDA: sem credencial real do Cora (CORA_CLIENT_ID/
//  CORA_MTLS_CERT_PEM/CORA_MTLS_KEY_PEM) esta rota responde
//  CORA_NAO_CONFIGURADO — nunca falha "escondido", a tela mostra o motivo.
// ════════════════════════════════════════════════════════════

import { emitirBoletoCora, coraConfigurado } from "../server/boleto/coraClient.js";

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

function supabaseUrl() { return process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || ""; }
function anonKey() { return process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || ""; }

async function rpc(nome, args, tokenCaller) {
  const r = await fetch(`${supabaseUrl()}/rest/v1/rpc/${nome}`, {
    method: "POST",
    headers: { apikey: anonKey(), authorization: `Bearer ${tokenCaller}`, "content-type": "application/json" },
    body: JSON.stringify(args),
  });
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new Error(data?.message || data?.error || `rpc ${nome} HTTP ${r.status}`);
  return data;
}

export default async function handler(req, res) {
  if (req.method !== "POST") return json(res, 405, { error: "method_not_allowed" });
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!token) return json(res, 401, { error: "not_authenticated" });
  if (!coraConfigurado()) return json(res, 503, { error: "CORA_NAO_CONFIGURADO", detalhe: "Configure CORA_CLIENT_ID, CORA_MTLS_CERT_PEM, CORA_MTLS_KEY_PEM e CORA_API_BASE_URL." });

  try {
    const { fechamentoId, empresaDocumento, empresaNome, empresaEmail, empresaEndereco, valor, vencimento } = req.body || {};
    if (!fechamentoId || !empresaDocumento || !valor || !vencimento) return json(res, 400, { error: "parametros_obrigatorios" });

    const boleto = await emitirBoletoCora({
      codigo: `convenio-fechamento-${fechamentoId}`,
      destinatario: { documento: empresaDocumento, nome: empresaNome, email: empresaEmail, endereco: empresaEndereco },
      valor, vencimento, descricao: `Fechamento de convênio #${fechamentoId}`,
    });

    const fechamento = await rpc("app_convenio_registrar_boleto", {
      p_fechamento_id: fechamentoId, p_boleto_id: boleto.id, p_boleto_url: boleto.url,
      p_linha_digitavel: boleto.linhaDigitavel, p_codigo_barras: boleto.codigoBarras, p_vencimento: vencimento,
    }, token);

    return json(res, 200, { ok: true, boleto, fechamento });
  } catch (e) {
    return json(res, 502, { error: "boleto_emissao_falhou", detalhe: e?.message || String(e) });
  }
}

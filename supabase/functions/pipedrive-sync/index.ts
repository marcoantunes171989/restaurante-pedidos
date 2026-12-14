// ════════════════════════════════════════════════════════════
//  Edge Function: pipedrive-sync
//  Integração Pedido Prime ↔ Pipedrive (CRM de vendas).
//
//  Chamadores:
//    1) Painel admin (JWT do usuário) → { acao: status|sincronizar|registrar_webhook, loja_id }
//       — só o super admin (app_is_super): o token do Pipedrive é o da conta da plataforma.
//    2) Pipedrive (webhook de negócio atualizado) → ?acao=webhook, com HTTP Basic
//       (usuário "pedidoprime", senha = PIPEDRIVE_WEBHOOK_SECRET). Ganho → lead "convertido";
//       perdido → "sem_interesse". Nunca reverte quem pediu para sair.
//
//  Deploy (uma vez por ambiente — NÃO publicado ainda):
//    supabase functions deploy pipedrive-sync --no-verify-jwt --project-ref <ref>
//    supabase secrets set --project-ref <ref> PIPEDRIVE_API_TOKEN=<token da conta> \
//      PIPEDRIVE_WEBHOOK_SECRET=<senha forte> [PIPEDRIVE_PIPELINE_ID=<id>] [PIPEDRIVE_STAGE_ID=<id>]
//  O token NUNCA fica no banco nem no navegador.
//  Depende da migration 319 (leads) e 321 (colunas do Pipedrive).
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { criarPipedrive, sincronizarLeads, statusDoEvento, ErroPipedrive } from "./pipedrive.js";

const env = (k: string) => Deno.env.get(k) || "";
const SUPABASE_URL = env("SUPABASE_URL");
const ANON_KEY = env("SUPABASE_ANON_KEY");
const SERVICE_ROLE_KEY = env("SUPABASE_SERVICE_ROLE_KEY");
const TOKEN = env("PIPEDRIVE_API_TOKEN");
const WEBHOOK_SECRET = env("PIPEDRIVE_WEBHOOK_SECRET");

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });

function iguais(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

async function configuracao(cliente: ReturnType<typeof criarPipedrive>) {
  let pipelineId = Number(env("PIPEDRIVE_PIPELINE_ID")) || 0;
  let stageId = Number(env("PIPEDRIVE_STAGE_ID")) || 0;
  if (!pipelineId) pipelineId = (await cliente.pipelines())[0]?.id || 0;
  if (pipelineId && !stageId) stageId = (await cliente.etapas(pipelineId)).sort((a: any, b: any) => (a.ordem || 0) - (b.ordem || 0))[0]?.id || 0;
  return { pipelineId: pipelineId || undefined, stageId: stageId || undefined };
}

// ── webhook do Pipedrive ─────────────────────────────────────
async function webhook(req: Request) {
  const basic = (req.headers.get("authorization") || "").replace(/^Basic\s+/i, "");
  let ok = false;
  try { ok = Boolean(WEBHOOK_SECRET) && iguais(atob(basic), `pedidoprime:${WEBHOOK_SECRET}`); } catch { ok = false; }
  if (!ok) return json({ error: "Não autorizado." }, 401);

  let evento: any = {};
  try { evento = await req.json(); } catch { return json({ error: "Corpo inválido." }, 400); }
  const dealId = Number((evento?.current ?? evento?.data)?.id || evento?.meta?.entity_id || 0);
  if (!dealId) return json({ ok: true, ignorado: "sem negócio" });

  const { data: lead } = await admin.from("tab_captacao_lead").select("id, loja_id, status").eq("pipedrive_deal_id", dealId).maybeSingle();
  if (!lead) return json({ ok: true, ignorado: "negócio de outro sistema" });
  const efeito = statusDoEvento(evento, lead.status);
  if (!efeito) return json({ ok: true, sem_mudanca: true });

  await admin.from("tab_captacao_lead").update({ status: efeito.status, status_em: new Date().toISOString() }).eq("id", lead.id);
  await admin.from("tab_captacao_fila").update({ status: "cancelado" }).eq("lead_id", lead.id).in("status", ["simulado", "pendente"]);
  return json({ ok: true, status: efeito.status });
}

// ── painel admin ─────────────────────────────────────────────
async function painel(req: Request, body: Record<string, any>) {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Não autenticado." }, 401);
  const { data: u } = await admin.auth.getUser(token);
  if (!u?.user) return json({ error: "Sessão inválida." }, 401);
  const lojaId = Number(body.loja_id);
  if (!lojaId) return json({ error: "Loja não informada." }, 400);
  const comoUsuario = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
  // A conta do Pipedrive é uma só, a da plataforma: gerente de loja não entra (mesma regra da migration 330).
  const { data: superAdmin, error: erroPermissao } = await comoUsuario.rpc("app_is_super");
  if (erroPermissao || superAdmin !== true) return json({ error: "Só o administrador geral pode usar a captação." }, 403);

  if (body.acao === "status") {
    const { count: enviados } = await admin.from("tab_captacao_lead").select("id", { count: "exact", head: true }).eq("loja_id", lojaId).not("pipedrive_deal_id", "is", null);
    const { count: pendentes } = await admin.from("tab_captacao_lead").select("id", { count: "exact", head: true }).eq("loja_id", lojaId).is("pipedrive_deal_id", null).in("status", ["respondeu", "interessado"]);
    return json({ configurado: Boolean(TOKEN), webhook_configurado: Boolean(WEBHOOK_SECRET), enviados: enviados || 0, pendentes: pendentes || 0 });
  }
  if (!TOKEN) return json({ error: "O token do Pipedrive ainda não foi configurado no servidor (segredo PIPEDRIVE_API_TOKEN)." }, 400);
  const cliente = criarPipedrive({ token: TOKEN });

  try {
    if (body.acao === "sincronizar") {
      const { data: leads } = await admin.from("tab_captacao_lead")
        .select("id, nome_fantasia, telefone, status, segmento, cnae_principal, municipio, uf, cnpj, origem, fonte_data, pipedrive_deal_id")
        .eq("loja_id", lojaId).is("pipedrive_deal_id", null).in("status", ["respondeu", "interessado"]).order("id").limit(100);
      const { data: bloq } = await admin.from("tab_captacao_bloqueio").select("telefone").eq("loja_id", lojaId);
      const config = await configuracao(cliente);
      const relatorio = await sincronizarLeads({
        leads: leads || [], cliente, config, bloqueados: new Set((bloq || []).map((b: any) => b.telefone)),
        gravar: async (id: number, campos: Record<string, unknown>) => {
          const { error } = await admin.from("tab_captacao_lead").update(campos).eq("id", id).eq("loja_id", lojaId);
          if (error) throw new Error(error.message);
        },
      });
      return json({ ok: true, ...relatorio });
    }
    if (body.acao === "registrar_webhook") {
      if (!WEBHOOK_SECRET) return json({ error: "Falta o segredo PIPEDRIVE_WEBHOOK_SECRET no servidor." }, 400);
      const id = await cliente.registrarWebhook({ url: `${SUPABASE_URL}/functions/v1/pipedrive-sync?acao=webhook`, usuario: "pedidoprime", senha: WEBHOOK_SECRET });
      return json({ ok: true, webhook_id: id });
    }
  } catch (e) {
    const msg = e instanceof ErroPipedrive ? e.message : "Falha ao falar com o Pipedrive.";
    return json({ error: msg }, e instanceof ErroPipedrive && e.limite ? 429 : 502);
  }
  return json({ error: "Ação desconhecida." }, 400);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);
  const url = new URL(req.url);
  if (url.searchParams.get("acao") === "webhook") return await webhook(req);
  let body: Record<string, any> = {};
  try { body = await req.json(); } catch { return json({ error: "Corpo inválido." }, 400); }
  return await painel(req, body);
});

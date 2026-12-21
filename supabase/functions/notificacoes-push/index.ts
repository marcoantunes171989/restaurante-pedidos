// ============================================================
//  Edge Function (Deno): notificacoes-push
//
//  Recebe o evento do trigger de tab_pedidos (pedido novo, ou pedido que
//  entrou no Caixa aguardando pagamento), escolhe quem deve ser avisado
//  com a MESMA regra de permissão operacional do front (acessosOperacionais,
//  src/App.jsx), grava uma notificação por destinatário (idempotente, via
//  ON CONFLICT) e envia Web Push (VAPID) aos aparelhos ativos de cada um.
//  Também atende o botão "Enviar notificação de teste".
//
//  Quem chama:
//    1) O trigger de tab_pedidos (pg_net, migration 064), autenticado pelo
//       header x-webhook-secret, guardado no Vault e nunca no front.
//    2) O frontend, só para o teste, autenticado com o JWT normal do usuário
//       (supabase.functions.invoke já envia o Authorization sozinho).
//
//  Publicação (uma vez):
//    supabase functions deploy notificacoes-push --no-verify-jwt
//    supabase secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:...
//  (O runtime já injeta SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY; não é
//  preciso cadastrá-las à mão.)
// ============================================================

import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import webpush from "npm:web-push@3.6.7";
import { escolherDestinatarios } from "./destinatarios.js";
import { montarMensagemPedido } from "./mensagem.js";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const VAPID_PUBLIC_KEY = Deno.env.get("VAPID_PUBLIC_KEY");
const VAPID_PRIVATE_KEY = Deno.env.get("VAPID_PRIVATE_KEY");
const VAPID_SUBJECT = Deno.env.get("VAPID_SUBJECT") || "mailto:contato@pedidoprime.com.br";

// Brasília é UTC-3 e não tem horário de verão desde 2019.
const DESLOCAMENTO_SAO_PAULO_MS = 3 * 60 * 60 * 1000;
const EVENTO_CAIXA = "caixa_aguardando";
// Assinatura de push que o navegador já descartou (404 ou 410): desativa de vez.
const STATUS_ASSINATURA_EXPIRADA = [404, 410];

const CABECALHOS_CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": ["authorization", "x-client-info", "apikey", "content-type", "x-webhook-secret"].join(", "),
  "Access-Control-Allow-Methods": ["POST", "OPTIONS"].join(", "),
};

const responderJson = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), {
    status,
    headers: { ...CABECALHOS_CORS, "Content-Type": "application/json" },
  });

// Cliente com service role: existe SÓ nesta função, nunca no frontend.
const banco = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

// Quem recebe (e a derivação de acesso operacional, igual à do front) é decidido
// em destinatarios.js: o servidor decide, sem confiar no cliente.

async function webhookEhValido(req: Request): Promise<boolean> {
  const segredoRecebido = req.headers.get("x-webhook-secret");
  if (!segredoRecebido) return false;
  // A comparação é feita no banco (migration 202), porque o schema vault não é exposto pela API.
  const { data, error } = await banco.rpc("notif_validar_webhook", { p_secret: segredoRecebido });
  return !error && data === true;
}

// Dono do JWT recebido (usado pelo botão "Enviar notificação de teste"); null se não valer.
async function usuarioDoToken(req: Request) {
  const cabecalho = req.headers.get("authorization") || "";
  const token = cabecalho.replace(/^Bearer\s+/i, "");
  if (token === "") return null;
  const { data, error } = await banco.auth.getUser(token);
  const email = error ? undefined : data?.user?.email;
  if (!email) return null;
  const { data: cadastro } = await banco
    .from("tab_usuarios")
    .select("id, loja_id, ativo")
    .eq("email", email)
    .maybeSingle();
  return cadastro && cadastro.ativo ? cadastro : null;
}

// Meia-noite de São Paulo do dia do pedido, em ISO (UTC).
function inicioDoDiaEmSaoPaulo(dataIso: string): string {
  const instante = new Date(dataIso);
  const relogioLocal = new Date(instante.getTime() - DESLOCAMENTO_SAO_PAULO_MS);
  relogioLocal.setUTCHours(0, 0, 0, 0);
  return new Date(relogioLocal.getTime() + DESLOCAMENTO_SAO_PAULO_MS).toISOString();
}

// "Pedido #N": posição do pedido no dia (mesma lógica do front, `numeroPedido`
// em src/App.jsx), contada no fuso de São Paulo. Não dá para reproduzir 100% o
// fuso do navegador de cada administrador; a aproximação serve ao texto da
// notificação e não altera nenhuma regra.
async function numeroDoPedidoNoDia(lojaId: number, criadoEm: string): Promise<number> {
  const inicioDoDia = inicioDoDiaEmSaoPaulo(criadoEm);
  const { count } = await banco.from("tab_pedidos")
    .select("id", { count: "exact", head: true })
    .eq("loja_id", lojaId)
    .lte("criado_em", criadoEm)
    .gte("criado_em", inicioDoDia);
  return count || 1;
}

async function enviarWebPushPara(usuarioId: number, conteudo: Record<string, unknown>) {
  if (!VAPID_PRIVATE_KEY || !VAPID_PUBLIC_KEY) return { enviados: 0, motivo: "VAPID não configurada" };
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

  const { data: assinaturas } = await banco.from("tab_push_subscriptions")
    .select("id, endpoint, p256dh, auth_chave")
    .eq("ativo", true)
    .eq("usuario_id", usuarioId);

  let enviados = 0;
  for (const assinatura of assinaturas || []) {
    try {
      const destino = { endpoint: assinatura.endpoint, keys: { p256dh: assinatura.p256dh, auth: assinatura.auth_chave } };
      await webpush.sendNotification(destino, JSON.stringify(conteudo));
      enviados += 1;
      await banco.from("tab_push_subscriptions")
        .update({ last_seen_at: new Date().toISOString() })
        .eq("id", assinatura.id);
    } catch (erro) {
      const status = (erro as { statusCode?: number })?.statusCode;
      // Assinatura expirada ou removida no navegador: desativa e nunca mais tenta,
      // para o erro não se repetir a cada evento futuro.
      if (status !== undefined && STATUS_ASSINATURA_EXPIRADA.includes(status)) {
        await banco.from("tab_push_subscriptions").update({ ativo: false }).eq("id", assinatura.id);
      }
    }
  }
  return { enviados, total: assinaturas?.length || 0 };
}

// ── teste: o usuário experimenta o próprio aparelho ──────────

async function tratarTeste(req: Request) {
  const usuario = await usuarioDoToken(req);
  if (!usuario) return responderJson({ error: "Não autenticado." }, 401);
  const resultado = await enviarWebPushPara(usuario.id, {
    title: "✅ Teste do Pedido Prime",
    body: "Tudo certo! É assim que você vai ser avisado de novos pedidos neste aparelho.",
    tag: `teste:${Date.now()}`,
    data: { ...{ tipo: "teste" }, rota: "/operacional" },
  });
  return responderJson({ ok: true, ...resultado });
}

// ── evento do trigger: pedido novo ou caixa aguardando ───────

// Usuários ativos da loja e administradores gerais com aparelho ativo apontando
// para ela. O administrador geral não tem loja fixa: cada aparelho dele registra
// a loja em foco (tab_push_subscriptions.loja_id, mantida pelo app).
async function buscarCandidatos(lojaId: number) {
  const { data: usuariosLoja } = await banco.from("tab_usuarios")
    .select("id, ids_acesso, super_admin, ativo")
    .eq("loja_id", lojaId)
    .eq("ativo", true);

  const { data: aparelhosDaLoja } = await banco.from("tab_push_subscriptions")
    .select("usuario_id")
    .eq("ativo", true)
    .eq("loja_id", lojaId);
  const idsEmFoco = [...new Set((aparelhosDaLoja || []).map((aparelho: { usuario_id: number }) => aparelho.usuario_id))];
  const { data: superAdminsEmFoco } = idsEmFoco.length > 0
    ? await banco.from("tab_usuarios")
      .select("id, ids_acesso, super_admin, ativo")
      .in("id", idsEmFoco)
      .eq("super_admin", true)
      .eq("ativo", true)
    : { data: [] };

  return { usuariosLoja: usuariosLoja || [], superAdminsEmFoco: superAdminsEmFoco || [] };
}

const rotaDoEvento = (evento: string, pedidoId: unknown) => {
  const tela = evento === EVENTO_CAIXA ? "caixa" : "pedidos";
  return `/operacional/${tela}?destacar=${encodeURIComponent(String(pedidoId))}`;
};

async function tratarEventoDePedido(req: Request, body: Record<string, any> | null) {
  if (!(await webhookEhValido(req))) return responderJson({ error: "Não autorizado." }, 401);

  const { evento, pedido_id: pedidoId, loja_id: lojaId, new_record: pedidoNovo } = body || {};
  if (!evento || !pedidoId || !lojaId) return responderJson({ ok: true, ignorado: "payload incompleto" });

  const { usuariosLoja, superAdminsEmFoco } = await buscarCandidatos(lojaId);
  const todos = [...usuariosLoja, ...superAdminsEmFoco];
  if (todos.length === 0) return responderJson({ ok: true, destinatarios: 0 });

  // Preferências por usuário (sem linha = tudo ligado por padrão).
  const { data: linhasDePrefs } = await banco.from("tab_notificacao_prefs")
    .select("usuario_id, push_ativo, alerta_novo_pedido, alerta_caixa, som")
    .in("usuario_id", todos.map((usuario) => usuario.id));
  const prefsPorUsuario = new Map((linhasDePrefs || []).map((pref) => [pref.usuario_id, pref]));

  const elegiveis = escolherDestinatarios({
    evento,
    usuariosLoja,
    superAdminsEmFoco,
    prefs: linhasDePrefs || [],
  });
  if (elegiveis.length === 0) return responderJson({ ok: true, destinatarios: todos.length, elegiveis: 0 });

  const numero = pedidoNovo?.criado_em ? await numeroDoPedidoNoDia(lojaId, pedidoNovo.criado_em) : "";
  const rota = rotaDoEvento(evento, pedidoId);
  const eventId = `${evento}:${pedidoId}`;
  const { data: loja } = await banco.from("tab_lojas").select("nome").eq("id", lojaId).maybeSingle();
  // A mensagem traz loja, tipo, mesa ou cliente, itens e valor (ver mensagem.js).
  const { titulo, corpo } = montarMensagemPedido({ evento, pedido: pedidoNovo, lojaNome: loja?.nome, numero });

  // Uma notificação por destinatário. O ON CONFLICT (event_id, usuario_id) DO NOTHING
  // mantém a idempotência mesmo que o pg_net reenvie o webhook, e o .select() devolve
  // só as linhas realmente inseridas agora: o push vai apenas para essas.
  const notificacoes = elegiveis.map((destinatario) => ({
    loja_id: lojaId,
    usuario_id: destinatario.id,
    event_id: eventId,
    tipo: evento,
    pedido_id: pedidoId,
    titulo,
    corpo,
    rota,
  }));
  const opcoesDoUpsert = { onConflict: "event_id,usuario_id", ignoreDuplicates: true };
  const { data: inseridas, error: erroDeInsercao } = await banco.from("tab_notificacoes")
    .upsert(notificacoes, opcoesDoUpsert)
    .select("usuario_id");
  if (erroDeInsercao) return responderJson({ error: erroDeInsercao.message }, 500);

  let pushEnviados = 0;
  for (const linha of inseridas || []) {
    // "Som das notificações" desligado: o push vai silencioso (sem som nem vibração).
    const semSom = prefsPorUsuario.get(linha.usuario_id)?.som === false;
    const resultado = await enviarWebPushPara(linha.usuario_id, {
      title: titulo,
      body: corpo,
      tag: eventId,
      silent: semSom,
      data: { tipo: evento, pedidoId, rota, eventId },
    });
    pushEnviados += resultado.enviados || 0;
  }

  return responderJson({
    ok: true,
    destinatarios: todos.length,
    notificacoesCriadas: inseridas?.length || 0,
    pushEnviados,
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CABECALHOS_CORS });
  if (req.method !== "POST") return responderJson({ error: "Método não permitido" }, 405);

  try {
    const body = await req.json();
    if (body?.teste === true) return await tratarTeste(req);
    return await tratarEventoDePedido(req, body);
  } catch (erro) {
    return responderJson({ error: String((erro as Error)?.message || erro) }, 500);
  }
});

// ════════════════════════════════════════════════════════════
//  POST /api/ifood-webhook
//
//  Recebe eventos de pedido do iFood e os registra usando as
//  MESMAS RPCs já auditadas do caixa (pub_criar_pedido_v2 +
//  app_checkout_begin/commit) — autenticando como a "conta robô"
//  da loja (ver scripts/ifood/provisionar-robo.mjs), nunca com a
//  service role key direto nessas RPCs (elas só aceitam
//  `authenticated`, nunca `anon`/`service_role` — ver migrations
//  132/152). A service role key aqui só lê/escreve nas 3 tabelas
//  de controle da migration 174 (loja_integracao_ifood,
//  produto_canal_externo, tab_pedido_canal_externo).
//
//  PENDÊNCIAS CONHECIDAS (não inventar sem a doc oficial/sandbox):
//   1. Validação de assinatura do evento (header/HMAC do iFood) —
//      NÃO implementada. Formato real dos campos do payload
//      (orderId/merchantId/items/...) também é estimado — ajustar
//      com o payload real assim que houver acesso ao portal de
//      parceiro / sandbox de homologação.
//   2. Pedido iFood não tem comanda física real (tab_comandas) —
//      a conta robô não é super_admin, então app_checkout_commit
//      pula o INSERT em tab_pagamentos (ver bloco v_pag_ok), mas o
//      pedido ainda é marcado pago e o estoque é baixado normalmente.
//   3. Só gera lançamento em tab_caixa_mov se a loja tiver um caixa
//      aberto no momento — operador precisa manter o caixa aberto
//      no horário em que aceita pedidos do iFood.
//   4. Opções/combos do iFood (modificadores) não são mapeados nesta
//      versão — só item simples (productId + quantidade).
// ════════════════════════════════════════════════════════════

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

function supabaseUrl() {
  return process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
}
function anonKey() {
  return process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || "";
}
function serviceKey() {
  return process.env.SUPABASE_SERVICE_ROLE_KEY || "";
}

async function rest(path, { method = "GET", body, headers = {} } = {}) {
  const r = await fetch(`${supabaseUrl()}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: serviceKey(),
      authorization: `Bearer ${serviceKey()}`,
      "content-type": "application/json",
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await r.json(); } catch { /* vazio */ }
  if (!r.ok) {
    const msg = data?.message || data?.error || `rest HTTP ${r.status}`;
    throw new Error(msg);
  }
  return data;
}

async function signInRobo(email, senha) {
  const r = await fetch(`${supabaseUrl()}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: anonKey(), "content-type": "application/json" },
    body: JSON.stringify({ email, password: senha }),
  });
  const data = await r.json().catch(() => null);
  if (!r.ok || !data?.access_token) {
    throw new Error(data?.error_description || data?.msg || `login do robô falhou (HTTP ${r.status})`);
  }
  return data.access_token;
}

async function rpcComoRobo(fn, jwt, args) {
  const r = await fetch(`${supabaseUrl()}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: {
      apikey: anonKey(),
      authorization: `Bearer ${jwt}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(args),
  });
  const data = await r.json().catch(() => null);
  if (!r.ok) {
    const msg = data?.message || data?.hint || `rpc ${fn} HTTP ${r.status}`;
    throw new Error(msg);
  }
  return data;
}

function emailRobo(lojaId) {
  return `ifood-robo+${lojaId}@pedidoprime.local`;
}

function senhaRobo(lojaId) {
  return process.env[`IFOOD_ROBO_SENHA_LOJA_${lojaId}`] || "";
}

function comandaSintetica(prefixoLoja) {
  const prefixo = String(prefixoLoja || "EXT").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 5) || "EXT";
  const digitos = String(Math.floor(Math.random() * 1e8)).padStart(8, "0");
  return `${prefixo}-${digitos}`;
}

// Normaliza o corpo do evento do iFood. CAMPOS ESTIMADOS — confirmar
// com o payload real do sandbox antes de ir para produção.
function extrairEventos(body) {
  const lista = Array.isArray(body) ? body : [body];
  return lista
    .map((e) => ({
      merchantId: e?.merchantId || e?.merchant?.id || null,
      orderId: e?.orderId || e?.order?.id || e?.id || null,
      tipo: e?.code || e?.fullCode || e?.eventType || null,
      cliente: e?.order?.customer?.name || e?.customer?.name || "Cliente iFood",
      telefone: (e?.order?.customer?.phone?.number || e?.customer?.phone || "").replace(/\D/g, ""),
      itens: Array.isArray(e?.order?.items) ? e.order.items : Array.isArray(e?.items) ? e.items : [],
      bruto: e,
    }))
    .filter((e) => e.merchantId && e.orderId);
}

async function jaProcessado(orderId) {
  const rows = await rest(
    `tab_pedido_canal_externo?canal=eq.ifood&pedido_externo_id=eq.${encodeURIComponent(orderId)}&select=id`
  );
  return Array.isArray(rows) && rows.length > 0;
}

async function carregarIntegracao(merchantId) {
  const rows = await rest(
    `loja_integracao_ifood?merchant_id=eq.${encodeURIComponent(merchantId)}&ativo=eq.true&select=loja_id,robo_usuario_id`
  );
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}

async function carregarLoja(lojaId) {
  const rows = await rest(`tab_lojas?id=eq.${lojaId}&select=id,prefixo`);
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}

async function mapearItens(lojaId, itensIfood) {
  const codigos = itensIfood.map((i) => String(i.id ?? i.uniqueId ?? i.productId ?? "")).filter(Boolean);
  if (!codigos.length) return [];
  const filtro = codigos.map((c) => `"${c}"`).join(",");
  const mapeados = await rest(
    `produto_canal_externo?loja_id=eq.${lojaId}&canal=eq.ifood&ativo=eq.true&codigo_externo=in.(${filtro})&select=produto_id,codigo_externo`
  );
  const porCodigo = new Map((mapeados || []).map((m) => [m.codigo_externo, m.produto_id]));
  const semMapa = [];
  const itens = [];
  for (const i of itensIfood) {
    const codigo = String(i.id ?? i.uniqueId ?? i.productId ?? "");
    const produtoId = porCodigo.get(codigo);
    if (!produtoId) { semMapa.push(codigo); continue; }
    itens.push({ productId: produtoId, quantity: Number(i.quantity ?? i.qty ?? 1) });
  }
  if (semMapa.length) {
    throw new Error(`Item(ns) do iFood sem mapeamento em produto_canal_externo: ${semMapa.join(", ")}`);
  }
  return itens;
}

async function processarEvento(evento) {
  if (await jaProcessado(evento.orderId)) {
    return { orderId: evento.orderId, status: "ja_processado" };
  }

  const integracao = await carregarIntegracao(evento.merchantId);
  if (!integracao) {
    throw new Error(`merchantId ${evento.merchantId} sem loja_integracao_ifood ativa`);
  }
  const loja = await carregarLoja(integracao.loja_id);
  if (!loja) throw new Error(`loja ${integracao.loja_id} não encontrada`);

  const senha = senhaRobo(loja.id);
  if (!senha) throw new Error(`IFOOD_ROBO_SENHA_LOJA_${loja.id} não configurada no ambiente`);

  const jwt = await signInRobo(emailRobo(loja.id), senha);

  const itens = await mapearItens(loja.id, evento.itens);
  if (!itens.length) throw new Error("pedido iFood sem itens mapeáveis");

  const comanda = comandaSintetica(loja.prefixo);

  const pedidoId = await rpcComoRobo("pub_criar_pedido_v2", jwt, {
    p_loja_id: loja.id,
    p_canal: "externo",
    p_itens: itens,
    p_mesa_numero: null,
    p_mesa_id: null,
    p_comanda: comanda,
    p_cliente: evento.cliente,
    p_telefone: evento.telefone || null,
    p_tipo_entrega: "entrega",
    p_forma_pagamento_id: null,
    p_troco_para: null,
    p_observacao_pedido: `iFood #${evento.orderId}`,
  });

  const pedido = (await rest(`tab_pedidos?id=eq.${encodeURIComponent(pedidoId)}&select=itens`))?.[0];
  const subtotal = (pedido?.itens || []).reduce(
    (acc, it) => acc + Number(it.price ?? 0) * Number(it.quantity ?? 0),
    0
  );

  const begin = await rpcComoRobo("app_checkout_begin", jwt, { p_loja_id: loja.id, p_pedido_ids: [pedidoId] });
  await rpcComoRobo("app_checkout_commit", jwt, {
    p_operation_id: begin.operation_id,
    p_payload: {
      pagamento_forma: "iFood (pago no app)",
      detalhes: [{ forma: "iFood (pago no app)", valor: subtotal }],
    },
  });

  await rest("tab_pedido_canal_externo", {
    method: "POST",
    headers: { prefer: "return=minimal" },
    body: {
      pedido_id: pedidoId,
      loja_id: loja.id,
      canal: "ifood",
      pedido_externo_id: evento.orderId,
      comanda_sintetica: comanda,
      payload: evento.bruto,
    },
  });

  return { orderId: evento.orderId, status: "criado", pedidoId };
}

export default async function handler(req, res) {
  if (req.method !== "POST") return json(res, 405, { error: "method_not_allowed" });

  // TODO(pendência 1 do cabeçalho): validar assinatura/HMAC do iFood
  // aqui antes de processar, assim que o formato oficial for confirmado.

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { body = {}; }
  }

  const eventos = extrairEventos(body);
  const resultados = [];
  for (const evento of eventos) {
    try {
      resultados.push(await processarEvento(evento));
    } catch (e) {
      console.error(`ifood-webhook: falha no pedido ${evento.orderId}:`, e.message);
      resultados.push({ orderId: evento.orderId, status: "erro", erro: e.message });
    }
  }

  // Sempre 200: o iFood reenvia o evento se não receber ack — erros
  // por pedido já ficam registrados em resultados/log, não travam o ack.
  return json(res, 200, { ok: true, resultados });
}

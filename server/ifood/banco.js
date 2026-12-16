// Acesso ao banco da integração iFood, pela API REST do Supabase com a service role (só no servidor).

export function configBanco(env = process.env) {
  const url = String(env.SUPABASE_URL || env.VITE_SUPABASE_URL || "").replace(/\/+$/, "");
  const service = String(env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  const anon = String(env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || "").trim();
  return url && service ? { url, service, anon } : null;
}

const q = encodeURIComponent;
const lista = (v) => (Array.isArray(v) ? v : []);

export function criarBanco(config, fetchFn = (...a) => globalThis.fetch(...a)) {
  if (!config) return null;

  async function pedir(caminho, { method = "GET", body, prefer, chave = config.service, token = chave } = {}) {
    const r = await fetchFn(`${config.url}/rest/v1/${caminho}`, {
      method,
      headers: { apikey: chave, authorization: `Bearer ${token}`, "content-type": "application/json", ...(prefer ? { prefer } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const texto = await r.text().catch(() => "");
    let dados;
    try { dados = texto ? JSON.parse(texto) : null; } catch { dados = texto; }
    if (!r.ok) {
      const e = new Error(dados?.message || `banco HTTP ${r.status}`);
      e.status = r.status;
      e.codigo = dados?.code || "";
      throw e;
    }
    return dados;
  }

  const rpc = (fn, args, opcoes) => pedir(`rpc/${fn}`, { method: "POST", body: args, ...opcoes });
  const um = async (caminho) => lista(await pedir(caminho))[0] || null;

  return {
    /** Confere, com o token do próprio usuário, se ele pode usar a tela desta loja. */
    contexto: (tokenUsuario, lojaId) => rpc("app_ifood_contexto", { p_loja_id: lojaId }, { chave: config.anon, token: tokenUsuario }),

    // Só lojas com o ID confirmado pelo suporte (migration 356). Sem a coluna, nenhuma vale.
    integracoesAtivas: async () => lista(await pedir("loja_integracao_ifood?ativo=eq.true&select=*")).filter((i) => i.merchant_confirmado === true),
    integracaoDaLoja: (lojaId) => um(`loja_integracao_ifood?loja_id=eq.${q(lojaId)}&select=*`),
    lojaDoMerchant: async (merchantId) => (await um(`loja_integracao_ifood?merchant_id=eq.${q(merchantId)}&select=loja_id`))?.loja_id ?? null,
    integracaoDoMerchant: async (merchantId) => {
      const i = await um(`loja_integracao_ifood?merchant_id=eq.${q(merchantId)}&ativo=eq.true&select=*`);
      return i?.merchant_confirmado === true ? i : null;
    },
    /** Confirma a ligação só se o ID ainda for o que o suporte viu. */
    confirmarMerchant: async (lojaId, merchantId) => lista(await pedir(`loja_integracao_ifood?loja_id=eq.${q(lojaId)}&merchant_id=eq.${q(merchantId)}`, { method: "PATCH", body: { merchant_confirmado: true, atualizado_em: new Date().toISOString() }, prefer: "return=representation" })).length > 0,
    salvarIntegracao: (linha) => pedir("loja_integracao_ifood?on_conflict=loja_id", { method: "POST", body: linha, prefer: "resolution=merge-duplicates,return=minimal" }),
    marcarIntegracao: (lojaId, patch) => pedir(`loja_integracao_ifood?loja_id=eq.${q(lojaId)}`, { method: "PATCH", body: patch, prefer: "return=minimal" }),

    catalogo: async (lojaId) => ({
      produtos: lista(await pedir(`tab_produtos?loja_id=eq.${q(lojaId)}&select=id,nome&limit=5000`)),
      mapeamentos: lista(await pedir(`produto_canal_externo?loja_id=eq.${q(lojaId)}&canal=eq.ifood&ativo=eq.true&select=produto_id,codigo_externo&limit=5000`)),
    }),

    eventosConhecidos: async (ids) => (ids.length ? lista(await pedir(`tab_ifood_evento?id=in.(${ids.map((i) => q(`"${i}"`)).join(",")})&select=id`)).map((e) => e.id) : []),
    registrarEvento: (e) => pedir("tab_ifood_evento?on_conflict=id", { method: "POST", body: { id: e.id, ifood_id: e.orderId, codigo: e.codigo }, prefer: "resolution=ignore-duplicates,return=minimal" }),

    pedidoPorIfoodId: (ifoodId) => um(`tab_ifood_pedido?ifood_id=eq.${q(ifoodId)}&select=*`),
    pedido: (id, lojaId) => um(`tab_ifood_pedido?id=eq.${q(id)}&loja_id=eq.${q(lojaId)}&select=*`),
    inserirPedido: async (linha) => lista(await pedir("tab_ifood_pedido?on_conflict=ifood_id", { method: "POST", body: linha, prefer: "resolution=ignore-duplicates,return=representation" }))[0] || null,
    atualizarPedido: (id, patch) => pedir(`tab_ifood_pedido?id=eq.${q(id)}`, { method: "PATCH", body: { ...patch, atualizado_em: new Date().toISOString() }, prefer: "return=minimal" }),
    /** Pedidos ainda em andamento (para espelhar a cozinha no iFood). */
    emAndamento: async (lojaId) => lista(await pedir(`tab_ifood_pedido?loja_id=eq.${q(lojaId)}&status=in.(novo,aceito,preparando,pronto)&criado_em=gte.${q(new Date(Date.now() - 36 * 3600000).toISOString())}&select=*&order=criado_em.asc&limit=200`)),
    /** Lista da tela: o que está aberto e o que terminou nas últimas 24 horas. */
    painel: async (lojaId) => lista(await pedir(`tab_ifood_pedido?loja_id=eq.${q(lojaId)}&or=(criado_em.gte.${q(new Date(Date.now() - 24 * 3600000).toISOString())},estorno_pendente.is.true)&select=id,ifood_id,numero_ifood,status,tipo,entregue_por,agendado_para,preparar_em,confirmar_ate,cliente,telefone,documento,codigo_retirada,observacao,itens,endereco,subtotal,taxa_entrega,desconto_loja,total,total_cliente,pagamento_tipo,troco_para,pedido_id,pago_em,aviso,estorno_pendente,teste,criado_em&order=criado_em.desc&limit=200`)),
    situacaoCozinha: async (ids) => (ids.length ? lista(await pedir(`tab_pedidos?id=in.(${ids.map((i) => q(`"${i}"`)).join(",")})&select=id,status,status_pagamento`)) : []),

    criarPedidoCozinha: (id) => rpc("app_ifood_criar_pedido", { p_ifood_pedido_id: id }),
    cancelar: (id, motivo) => rpc("app_ifood_cancelar", { p_ifood_pedido_id: id, p_motivo: motivo }),
    vincular: (id, indice, produtoId) => rpc("app_ifood_vincular", { p_ifood_pedido_id: id, p_indice: indice, p_produto_id: produtoId }),

    tokenStore: {
      ler: async () => {
        const t = await um("tab_ifood_token?id=eq.1&select=token,expira_em");
        return t ? { token: t.token, expiraEm: t.expira_em } : null;
      },
      gravar: (token, expiraEm) => pedir("tab_ifood_token?on_conflict=id", { method: "POST", body: { id: 1, token, expira_em: expiraEm }, prefer: "resolution=merge-duplicates,return=minimal" }),
    },
  };
}

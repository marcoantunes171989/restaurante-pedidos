// WhatsApp automático (Evolution API) — chamadas do painel admin.
// Tudo passa pela Edge Function whatsapp-evolution (a chave da Evolution
// e a da IA ficam só no servidor). Leitura de mensagens usa a RLS da 239.
import { supabase } from "./supabase";

async function chamar(acao, lojaId, extra = {}) {
  const { data, error } = await supabase.functions.invoke("whatsapp-evolution", { body: { acao, loja_id: lojaId, ...extra } });
  if (error) {
    let msg = error.message || "Falha ao falar com o servidor do WhatsApp.";
    try { const corpo = await error.context?.json?.(); if (corpo?.error) msg = corpo.error; } catch { /* corpo não é JSON */ }
    throw new Error(msg);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

export const whatsappAutomaticoApi = {
  status: (lojaId) => chamar("status", lojaId),
  conectar: (lojaId) => chamar("conectar", lojaId),
  reiniciar: (lojaId) => chamar("reiniciar", lojaId),
  desconectar: (lojaId) => chamar("desconectar", lojaId),
  salvar: (lojaId, config) => chamar("salvar", lojaId, { config }),
  teste: (lojaId, numero) => chamar("teste", lojaId, { numero }),
  // ── Atendimento (caixa de entrada) ──
  enviar: (lojaId, { conversaId, numero, nome, texto }) => chamar("enviar", lojaId, { conversa_id: conversaId ?? null, numero, nome, texto }),
  assumir: (lojaId, conversaId) => chamar("assumir", lojaId, { conversa_id: conversaId }),
  devolver: (lojaId, conversaId) => chamar("devolver", lojaId, { conversa_id: conversaId }),
  marcarLida: (lojaId, conversaId) => chamar("marcar_lida", lojaId, { conversa_id: conversaId }),
  resolverEquipe: (lojaId, conversaId) => chamar("resolver_equipe", lojaId, { conversa_id: conversaId }),
  enviarStatus: (lojaId, pedidoId) => chamar("enviar_status", lojaId, { pedido_id: pedidoId }),
  // Cozinha tentou liberar pedido de retirada/entrega ainda não pago: lembrete amigável ao cliente.
  lembrarPagamento: (lojaId, pedidoId) => chamar("lembrar_pagamento", lojaId, { pedido_id: pedidoId }),
  // Pix integrado (Asaas): a chave de API vai direto para o cofre (Vault) do servidor.
  pixAsaasAtivar: (lojaId, { ambiente, apiKey, chavePix } = {}) => chamar("pix_asaas_ativar", lojaId, { ambiente, api_key: apiKey || "", chave_pix: chavePix || "" }),
  pixAsaasDesativar: (lojaId) => chamar("pix_asaas_desativar", lojaId),
  cobrancas: (lojaId) => chamar("cobrancas", lojaId),
  conversas: async (lojaId, limite = 200) => {
    const base = "id, jid, telefone, nome, nome_preferido, humano_ate, ultima_msg_em, nao_lidas, ultima_previa, ultima_direcao, precisa_equipe, precisa_equipe_motivo, link_enviado_em";
    const consultar = (campos) => supabase.from("tab_whatsapp_conversa").select(campos)
      .eq("loja_id", lojaId).order("ultima_msg_em", { ascending: false }).limit(limite);
    // link_aberto_em vem da migration 249; sem ela, segue sem a informação de abertura.
    let { data, error } = await consultar(`${base}, link_aberto_em`);
    if (error && /link_aberto_em|42703/.test(`${error.code} ${error.message}`)) ({ data, error } = await consultar(base));
    if (error) throw error;
    return data || [];
  },
  contarNaoLidas: async (lojaId) => {
    const { data, error } = await supabase
      .from("tab_whatsapp_conversa")
      .select("nao_lidas")
      .eq("loja_id", lojaId)
      .gt("nao_lidas", 0)
      .limit(500);
    if (error) return 0;
    return (data || []).reduce((s, c) => s + (Number(c.nao_lidas) || 0), 0);
  },
  mensagensDaConversa: async (conversaId, limite = 150) => {
    const { data, error } = await supabase
      .from("tab_whatsapp_mensagem")
      .select("id, direcao, origem, texto, pedido_id, criado_em")
      .eq("conversa_id", conversaId)
      .order("criado_em", { ascending: false })
      .limit(limite);
    if (error) throw error;
    return (data || []).reverse();
  },
  mensagens: async (lojaId, limite = 20) => {
    const { data, error } = await supabase
      .from("tab_whatsapp_mensagem")
      .select("id, direcao, origem, texto, pedido_id, criado_em, conversa:tab_whatsapp_conversa(nome, telefone)")
      .eq("loja_id", lojaId)
      .order("criado_em", { ascending: false })
      .limit(limite);
    if (error) throw error;
    return data || [];
  },
};

export function formatarNumeroWhats(n) {
  const d = String(n || "").replace(/\D/g, "");
  const m = d.match(/^55(\d{2})(\d{4,5})(\d{4})$/);
  return m ? `+55 (${m[1]}) ${m[2]}-${m[3]}` : d ? `+${d}` : "";
}

/** Telefone da conversa (55 + DDD + número) → formato gravado no pedido (DDD + número). */
export function telefoneParaPedido(telefone) {
  const d = String(telefone || "").replace(/\D/g, "");
  return d.startsWith("55") && (d.length === 12 || d.length === 13) ? d.slice(2) : d;
}

/** Pedidos do cliente da conversa (lista de pedidos já carregada pelo app). */
export function pedidosDaConversa(conversa, pedidos, limite = 5) {
  const tel = telefoneParaPedido(conversa?.telefone);
  if (tel.length < 10) return [];
  return (Array.isArray(pedidos) ? pedidos : [])
    .filter((p) => String(p?.clienteTelefone || p?.cliente_telefone || "").replace(/\D/g, "").endsWith(tel))
    .sort((a, b) => new Date(b.createdAtISO || b.criado_em || 0) - new Date(a.createdAtISO || a.criado_em || 0))
    .slice(0, limite);
}

/** Robô em silêncio nesta conversa (atendente humano assumiu)? */
export function atendenteAssumiu(conversa, agora = new Date()) {
  return Boolean(conversa?.humano_ate && new Date(conversa.humano_ate).getTime() > agora.getTime());
}

export const ROTULO_ORIGEM = {
  cliente: "Cliente", robo: "Robô", ia: "Atendente IA", aviso: "Aviso de status", atendente: "Equipe", sistema: "Sistema",
};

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

export const ROTULO_ORIGEM = {
  cliente: "Cliente", robo: "Robô", ia: "Atendente IA", aviso: "Aviso de status", atendente: "Equipe", sistema: "Sistema",
};

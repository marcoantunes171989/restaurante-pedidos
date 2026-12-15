// Aviso de SEFAZ por WhatsApp (migration 349) — chamadas da tela do Monitor SEFAZ.
// Tudo passa pela Edge Function whatsapp-evolution: ela confere se o usuário é gestor da loja.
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

export const sefazAvisoApi = {
  situacao: (lojaId) => chamar("sefaz_aviso_situacao", lojaId),
  salvar: (lojaId, config) => chamar("sefaz_aviso_salvar", lojaId, config),
  testar: (lojaId) => chamar("sefaz_aviso_teste", lojaId),
};

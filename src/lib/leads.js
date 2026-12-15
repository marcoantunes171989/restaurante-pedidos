import { supabase } from "./supabase";

// Grava um lead da landing page via RPC pública (security definer) —
// mesmo padrão de pub_criar_pedido/pub_pesquisa_satisfacao: nunca INSERT
// direto de anon na tabela, sempre por função no banco (ver
// supabase/migrations/072_leads.sql).
//
// Com o aceite de contato marcado, usa pub_criar_lead_com_aceite (migration 335).
// Onde ela ainda não existe (PGRST202), grava o lead do jeito antigo, sem o aceite.
export async function criarLead({ nome, estabelecimento, whatsapp, email, mesas, aceite }) {
  const dados = {
    p_nome: nome.trim(),
    p_nome_estabelecimento: estabelecimento.trim(),
    p_whatsapp: whatsapp.replace(/\D/g, ""),
    p_email: email?.trim() || null,
    p_numero_mesas: mesas ? Number(mesas) : null,
    p_origem: "landing",
  };
  let resposta = aceite === true ? await supabase.rpc("pub_criar_lead_com_aceite", dados) : null;
  if (!resposta || resposta.error?.code === "PGRST202") resposta = await supabase.rpc("pub_criar_lead", dados);
  if (resposta.error) throw new Error("Não foi possível enviar seus dados agora. Tente novamente em instantes.");
  // Confirmação por e-mail (função email-lead): não segura nem derruba o envio do formulário.
  if (dados.p_email) supabase.functions?.invoke("email-lead", { body: { whatsapp: dados.p_whatsapp } })?.catch(() => {});
}

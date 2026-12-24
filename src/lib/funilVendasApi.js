import { supabase } from "./supabase";

// RPCs do funil de vendas (migrations 334 e 370). Nenhuma envia mensagem ao cliente.
async function rpc(nome, args) {
  const { data, error } = await supabase.rpc(nome, args);
  if (error) {
    if (error.code === "PGRST202") throw new Error(`Falta a atualização ${nome.startsWith("app_funil") ? "370" : "334"} do banco neste ambiente.`);
    throw new Error(error.message || "Falha ao falar com o servidor.");
  }
  return data;
}

export const funilVendasApi = {
  painel: (lojaId) => rpc("app_agente_painel", { p_loja_id: lojaId }),
  adicionar: (lojaId, itens) => rpc("app_funil_adicionar", { p_loja_id: lojaId, p_itens: itens }),
  editar: (lojaId, leadId, dados) => rpc("app_funil_editar", { p_loja_id: lojaId, p_lead_id: leadId, p_dados: dados }),
  mover: (lojaId, leadId, estado) => rpc("app_funil_mover", { p_loja_id: lojaId, p_lead_id: leadId, p_estado: estado }),
  configSalvar: (lojaId, config) => rpc("app_agente_config_salvar", { p_loja_id: lojaId, p_config: config }),
};

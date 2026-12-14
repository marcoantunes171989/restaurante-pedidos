import { supabase } from "./supabase";

// Chamadas às RPCs da migration 334 (agente de vendas). Nenhuma envia mensagem:
// quem envia é a Edge Function, pela rotina do banco ou ao receber uma resposta.
async function rpc(nome, args) {
  const { data, error } = await supabase.rpc(nome, args);
  if (error) {
    if (error.code === "PGRST202") throw new Error("Falta a atualização 334 do banco neste ambiente.");
    throw new Error(error.message || "Falha ao falar com o servidor.");
  }
  return data;
}

export const agenteVendasApi = {
  painel: (lojaId) => rpc("app_agente_painel", { p_loja_id: lojaId }),
  configSalvar: (lojaId, config) => rpc("app_agente_config_salvar", { p_loja_id: lojaId, p_config: config }),
  leadAdicionar: (lojaId, dados) => rpc("app_agente_lead_adicionar", { p_loja_id: lojaId, p_dados: dados }),
  leadAcao: (lojaId, leadId, acao) => rpc("app_agente_lead_acao", { p_loja_id: lojaId, p_lead_id: leadId, p_acao: acao }),
  agendamentoStatus: (lojaId, id, status) => rpc("app_agente_agendamento_status", { p_loja_id: lojaId, p_id: id, p_status: status }),
};

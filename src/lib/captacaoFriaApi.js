import { supabase } from "./supabase";

// Chamadas às RPCs da migration 319 (captação ativa, modo simulação). Nenhuma envia mensagem.
async function rpc(nome, args) {
  const { data, error } = await supabase.rpc(nome, args);
  if (error) throw new Error(error.message || "Falha ao falar com o servidor.");
  return data;
}

export const LOTE_IMPORTACAO = 500;

// Integração com o Pipedrive (Edge Function pipedrive-sync). O token fica só no servidor.
async function pipedrive(acao, lojaId) {
  const { data, error } = await supabase.functions.invoke("pipedrive-sync", { body: { acao, loja_id: lojaId } });
  if (error) {
    let msg = error.message || "Falha ao falar com o servidor do Pipedrive.";
    try { const corpo = await error.context?.json?.(); if (corpo?.error) msg = corpo.error; } catch { /* corpo não é JSON */ }
    throw new Error(msg);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

export const captacaoFriaApi = {
  resumo: (lojaId) => rpc("app_captacao_resumo", { p_loja_id: lojaId }),
  listar: (lojaId, f = {}) => rpc("app_captacao_listar", { p_loja_id: lojaId, p_segmento: f.segmento || null, p_status: f.status || null, p_uf: f.uf || null, p_busca: f.busca || null, p_limite: f.limite || 200 }),
  configLer: (lojaId) => rpc("app_captacao_config_ler", { p_loja_id: lojaId }),
  configSalvar: (lojaId, config) => rpc("app_captacao_config_salvar", { p_loja_id: lojaId, p_config: config }),
  modeloSalvar: (lojaId, m) => rpc("app_captacao_modelo_salvar", { p_loja_id: lojaId, p_id: m.id ?? null, p_nome: m.nome, p_texto: m.texto, p_ativo: m.ativo !== false }),
  marcar: (lojaId, leadId, status, obs) => rpc("app_captacao_marcar", { p_loja_id: lojaId, p_lead_id: leadId, p_status: status, p_obs: obs || null }),
  bloquear: (lojaId, telefone, motivo) => rpc("app_captacao_bloquear", { p_loja_id: lojaId, p_telefone: telefone, p_motivo: motivo || null }),
  pipedriveStatus: (lojaId) => pipedrive("status", lojaId),
  pipedriveSincronizar: (lojaId) => pipedrive("sincronizar", lojaId),
  gerarFilaSimulada: (lojaId, itens) => rpc("app_captacao_gerar_fila_simulada", { p_loja_id: lojaId, p_itens: itens }),
  /** Envia o arquivo gerado por scripts/captacao/importar-cnpj.mjs em lotes. */
  async importar(lojaId, doc, aoProgredir = () => {}) {
    const leads = Array.isArray(doc?.leads) ? doc.leads : [];
    const total = { recebidos: 0, inseridos: 0, duplicados: 0, bloqueados: 0, invalidos: 0 };
    for (let i = 0; i < leads.length; i += LOTE_IMPORTACAO) {
      const r = await rpc("app_captacao_importar", { p_loja_id: lojaId, p_fonte_data: doc.fonte_data || null, p_leads: leads.slice(i, i + LOTE_IMPORTACAO) });
      for (const k of Object.keys(total)) total[k] += Number(r?.[k]) || 0;
      aoProgredir(Math.min(i + LOTE_IMPORTACAO, leads.length), leads.length);
    }
    return total;
  },
};

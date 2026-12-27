import { supabase } from "./supabase";
import { whatsappAutomaticoApi } from "./whatsappAutomatico";

const LOTE_IMPORTACAO = 500;

// RPCs do funil de vendas (migrations 334, 372 e 373). Nenhuma envia mensagem ao cliente.
async function rpc(nome, args) {
  const { data, error } = await supabase.rpc(nome, args);
  if (error) {
    if (error.code === "PGRST202") throw new Error(`Falta a atualização ${["app_funil_fechar", "app_funil_perder", "app_funil_apresentacao"].includes(nome) ? "402" : nome === "app_funil_bloquear" ? "406" : nome === "app_funil_lote_resumo" ? "376" : nome === "app_funil_autorizar" ? "374" : nome === "app_funil_demonstracao" ? "373" : nome.startsWith("app_funil") ? "372" : "334"} do banco neste ambiente.`);
    throw new Error(error.message || "Falha ao falar com o servidor.");
  }
  return data;
}

export const funilVendasApi = {
  painel: (lojaId) => rpc("app_agente_painel", { p_loja_id: lojaId }),
  /** Lote diário da base de CNPJ: estoque por cidade e último lote. */
  loteResumo: (lojaId) => rpc("app_funil_lote_resumo", { p_loja_id: lojaId }),
  /** Arquivo gerado por scripts/captacao/importar-cnpj.mjs, em lotes. */
  async loteImportar(lojaId, doc) {
    const leads = Array.isArray(doc?.leads) ? doc.leads : [];
    const total = { recebidos: 0, inseridos: 0, duplicados: 0, bloqueados: 0, invalidos: 0 };
    for (let i = 0; i < leads.length; i += LOTE_IMPORTACAO) {
      const r = await rpc("app_captacao_importar", { p_loja_id: lojaId, p_fonte_data: doc.fonte_data || null, p_leads: leads.slice(i, i + LOTE_IMPORTACAO) });
      for (const k of Object.keys(total)) total[k] += Number(r?.[k]) || 0;
    }
    return total;
  },
  /** Nunca mais escrever para este número, esteja ou não no funil. */
  bloquear: (lojaId, telefone) => rpc("app_funil_bloquear", { p_loja_id: lojaId, p_telefone: telefone }),
  adicionar: (lojaId, itens) => rpc("app_funil_adicionar", { p_loja_id: lojaId, p_itens: itens }),
  editar: (lojaId, leadId, dados) => rpc("app_funil_editar", { p_loja_id: lojaId, p_lead_id: leadId, p_dados: dados }),
  mover: (lojaId, leadId, estado) => rpc("app_funil_mover", { p_loja_id: lojaId, p_lead_id: leadId, p_estado: estado }),
  /** valor em reais; null = não informado. */
  fechar: (lojaId, leadId, valor) => rpc("app_funil_fechar", { p_loja_id: lojaId, p_lead_id: leadId, p_valor: valor }),
  perder: (lojaId, leadId, motivo) => rpc("app_funil_perder", { p_loja_id: lojaId, p_lead_id: leadId, p_motivo: motivo }),
  /** resultado: realizado, faltou ou cancelado. */
  apresentacao: (lojaId, id, resultado) => rpc("app_funil_apresentacao", { p_loja_id: lojaId, p_id: id, p_resultado: resultado }),
  /** minutos = 0 encerra a demonstração. */
  demonstracao: (lojaId, leadId, minutos) => rpc("app_funil_demonstracao", { p_loja_id: lojaId, p_lead_id: leadId, p_minutos: minutos }),
  /** Liga ou desliga só o robô de pedidos da loja; as outras configurações do WhatsApp não mudam. */
  atendimentoLoja: (lojaId, ligado) => whatsappAutomaticoApi.salvar(lojaId, { robo_ativo: ligado }),
  // ── Conversas do funil ──
  /** Único envio de 1ª mensagem: por clique, um cliente por vez. */
  iniciar: (lojaId, leadId, texto) => whatsappAutomaticoApi.funilIniciar(lojaId, leadId, texto),
  /** Cria a reunião no Google Meet (se faltar) e manda o link ao cliente. */
  enviarLink: (lojaId, leadId) => whatsappAutomaticoApi.funilLink(lojaId, leadId),
  /** como = null tira da fila do envio automático. */
  autorizar: (lojaId, leadId, como, mensagem) => rpc("app_funil_autorizar", { p_loja_id: lojaId, p_lead_id: leadId, p_como: como, p_mensagem: mensagem }),
  devolverLead: (lojaId, leadId) => rpc("app_agente_lead_acao", { p_loja_id: lojaId, p_lead_id: leadId, p_acao: "devolver" }),
  conversas: (lojaId) => whatsappAutomaticoApi.conversas(lojaId),
  mensagens: (conversaId) => whatsappAutomaticoApi.mensagensDaConversa(conversaId),
  enviar: (lojaId, dados) => whatsappAutomaticoApi.enviar(lojaId, dados),
  assumir: (lojaId, conversaId) => whatsappAutomaticoApi.assumir(lojaId, conversaId),
  devolver: (lojaId, conversaId) => whatsappAutomaticoApi.devolver(lojaId, conversaId),
  marcarLida: (lojaId, conversaId) => whatsappAutomaticoApi.marcarLida(lojaId, conversaId),
  configSalvar: (lojaId, config) => rpc("app_agente_config_salvar", { p_loja_id: lojaId, p_config: config }),
};

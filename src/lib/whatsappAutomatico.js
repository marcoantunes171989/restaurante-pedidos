// WhatsApp automático (Evolution API) — chamadas do painel admin.
// Tudo passa pela Edge Function whatsapp-evolution (a chave da Evolution
// e a da IA ficam só no servidor). Leitura de mensagens usa a RLS da 239.
import { idsDoFunil } from "./funilVendas";
import { supabase } from "./supabase";
import { estaAberto } from "./horarioAtendimento";
import { contarConversasForaDaMeta } from "./alertaEspera";

// Cache curto de "status" (memória, só desta aba). A Edge Function conversa de
// verdade com a Evolution API (rede externa) e pode levar alguns segundos; como o
// Atendimento e as Configurações pedem "status" ao montar, ir de uma tela à outra
// em poucos segundos repetia a mesma chamada.
//  - O relógio do TTL só começa quando a RESPOSTA chega: a chamada em si já demora,
//    e contar desde o pedido quase não deixaria janela de reaproveitamento.
//  - Enquanto a chamada está em andamento (`em: Infinity`), uma segunda tela que
//    peça "status" reaproveita a MESMA promessa, sem disparar outra em paralelo.
//  - Qualquer ação que não seja "status" (conectar, reiniciar, desconectar, salvar…)
//    invalida o cache na hora: depois de mexer na conexão, o próximo status() tem de
//    ser de verdade, nunca um valor de antes da mudança.
const CACHE_STATUS_TTL_MS = 15 * 1000;
const cacheStatusPorLoja = new Map(); // lojaId → { em, promessa }

async function chamar(acao, lojaId, extra = {}) {
  if (acao !== "status") cacheStatusPorLoja.delete(lojaId);
  const { data, error } = await supabase.functions.invoke("whatsapp-evolution", { body: { acao, loja_id: lojaId, ...extra } });
  if (error) {
    let msg = error.message || "Falha ao falar com o servidor do WhatsApp.";
    try { const corpo = await error.context?.json?.(); if (corpo?.error) msg = corpo.error; } catch { /* corpo não é JSON */ }
    throw new Error(msg);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

function obterStatusEmCache(lojaId) {
  const guardado = cacheStatusPorLoja.get(lojaId);
  const aindaValido = guardado !== undefined && Date.now() - guardado.em < CACHE_STATUS_TTL_MS;
  if (aindaValido) return guardado.promessa;

  const registro = { em: Infinity, promessa: chamar("status", lojaId) };
  const continuaSendoOAtual = () => cacheStatusPorLoja.get(lojaId) === registro;
  cacheStatusPorLoja.set(lojaId, registro);
  const registrarHoraDaResposta = () => { if (continuaSendoOAtual()) registro.em = Date.now(); };
  registro.promessa
    .then(registrarHoraDaResposta)
    // Chamada que falhou não pode ficar "grudada" no cache até o TTL acabar.
    .catch(() => { if (continuaSendoOAtual()) cacheStatusPorLoja.delete(lojaId); });
  return registro.promessa;
}

export const whatsappAutomaticoApi = {
  status: (lojaId) => obterStatusEmCache(lojaId),
  conectar: (lojaId) => chamar("conectar", lojaId),
  reiniciar: (lojaId) => chamar("reiniciar", lojaId),
  desconectar: (lojaId) => chamar("desconectar", lojaId),
  salvar: (lojaId, config) => chamar("salvar", lojaId, { config }),
  teste: (lojaId, numero) => chamar("teste", lojaId, { numero }),
  // ── Atendimento (caixa de entrada) ──
  enviar: (lojaId, { conversaId, numero, nome, texto }) => chamar("enviar", lojaId, { conversa_id: conversaId ?? null, numero, nome, texto }),
  funilLink: (lojaId, leadId) => chamar("funil_link", lojaId, { lead_id: leadId }),
  funilIniciar: (lojaId, leadId, texto) => chamar("funil_iniciar", lojaId, { lead_id: leadId, texto }),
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
    const colunasBase = "id, jid, telefone, nome, nome_preferido, humano_ate, ultima_msg_em, nao_lidas, ultima_previa, ultima_direcao, precisa_equipe, precisa_equipe_motivo, link_enviado_em";
    const consultarConversas = (campos) => {
      const selecao = supabase.from("tab_whatsapp_conversa").select(campos);
      return selecao.eq("loja_id", lojaId).order("ultima_msg_em", { ascending: false }).limit(limite);
    };
    // link_aberto_em vem da 249, localizacao da 251 e status_atendimento da 312.
    // Faltando alguma, tenta de novo sem a coluna que o banco não conhece, uma de cada vez.
    const tentativas = [
      [`${colunasBase}, link_aberto_em, localizacao, status_atendimento`, null],
      [`${colunasBase}, link_aberto_em, localizacao`, /status_atendimento|42703/],
      [`${colunasBase}, link_aberto_em`, /localizacao|42703/],
      [colunasBase, /link_aberto_em|42703/],
    ];
    let resultado = await consultarConversas(tentativas[0][0]);
    for (const [campos, colunaAusente] of tentativas.slice(1)) {
      const falha = resultado.error;
      if (falha && colunaAusente.test(`${falha.code} ${falha.message}`)) resultado = await consultarConversas(campos);
    }
    if (resultado.error) throw resultado.error;
    return resultado.data || [];
  },
  // ── CRM (migration 310): leitura consolidada + anotações da equipe ──
  crmContatos: async (lojaId) => {
    const { data, error } = await supabase.rpc("app_crm_whatsapp_contatos", { p_loja_id: lojaId });
    if (error) {
      if (/app_crm_whatsapp_contatos|PGRST202|42883/.test(`${error.code} ${error.message}`)) throw new Error("Falta a atualização 310 do banco neste ambiente.");
      throw error;
    }
    return Array.isArray(data) ? data : [];
  },
  crmSalvar: (lojaId, anotacao) => chamar("crm_salvar", lojaId, anotacao),
  // ── Campanha do CRM Clientes (migration 336): fila no servidor ──
  campanhaSituacao: async (lojaId) => (await chamar("campanha_situacao", lojaId))?.campanha || null,
  campanhaPrevia: (lojaId, telefones) => chamar("campanha_previa", lojaId, { telefones }),
  campanhaCriar: (lojaId, { mensagem, telefones, segmento }) => chamar("campanha_criar", lojaId, { mensagem, telefones, segmento }),
  campanhaAcao: (lojaId, campanhaId, operacao) => chamar("campanha_acao", lojaId, { campanha_id: campanhaId, operacao }),
  // ── CRM passivo (migration 312): controle do atendimento ──
  crmPassivo: async (lojaId, { desde, ate } = {}) => {
    const { data, error } = await supabase.rpc("app_crm_passivo_conversas", { p_loja_id: lojaId, p_desde: desde || null, p_ate: ate || null });
    if (error) {
      if (/app_crm_passivo_conversas|PGRST202|42883/.test(`${error.code} ${error.message}`)) throw new Error("Falta a atualização 312 do banco neste ambiente.");
      throw error;
    }
    return Array.isArray(data) ? data : [];
  },
  // Indicadores do atendente virtual (migration 320). Sem a migration, devolve null e a tela esconde o cartão.
  iaIndicadores: async (lojaId, { desde, ate } = {}) => {
    const { data, error } = await supabase.rpc("app_whatsapp_ia_indicadores", { p_loja_id: lojaId, p_desde: desde || null, p_ate: ate || null });
    if (error) return null;
    return data && typeof data === "object" ? data : null;
  },
  // Configuração do atendimento: meta de resposta + horário (313) + pesquisa de satisfação (314).
  // Cada bloco extra é lido à parte: sem a migration correspondente o bloco vem null e a tela esconde o recurso.
  crmPassivoSla: async (lojaId) => {
    const ler = (campos) => supabase.from("tab_whatsapp_config").select(campos).eq("loja_id", lojaId).maybeSingle();
    const [configBase, hor, pes] = await Promise.all([
      ler("sla_resposta_min, numero_conectado"),
      ler("horario_ativo, horario_semana, mensagem_fora_horario"),
      ler("pesquisa_ativa, pesquisa_atraso_min, pesquisa_mensagem, pesquisa_link_avaliacao"),
    ]);
    if (configBase.error) return { sla: 10, numero: "", horario: null, pesquisa: null };
    return {
      sla: Number(configBase.data?.sla_resposta_min) || 10, numero: configBase.data?.numero_conectado || "",
      horario: hor.error ? null : { ativo: hor.data?.horario_ativo === true, semana: hor.data?.horario_semana || {}, mensagem: hor.data?.mensagem_fora_horario || "" },
      pesquisa: pes.error ? null : { ativa: pes.data?.pesquisa_ativa === true, atraso_min: Number(pes.data?.pesquisa_atraso_min) || 30, mensagem: pes.data?.pesquisa_mensagem || "", link: pes.data?.pesquisa_link_avaliacao || "" },
    };
  },
  pesquisas: async (lojaId, { desde } = {}) => {
    let q = supabase.from("tab_whatsapp_pesquisa")
      .select("id, pedido_id, conversa_id, telefone, cliente, status, nota, comentario, enviada_em, respondida_em")
      .eq("loja_id", lojaId).in("status", ["enviada", "respondida", "expirada"]).order("enviada_em", { ascending: false }).limit(1000);
    if (desde) q = q.gte("enviada_em", desde);
    const { data, error } = await q;
    if (error) return [];
    return data || [];
  },
  pesquisaSalvar: (lojaId, dados) => chamar("pesquisa_salvar", lojaId, dados),
  // ── Notas internas (migration 315) ──
  notas: async (conversaId, limite = 100) => {
    const { data, error } = await supabase.from("tab_whatsapp_nota").select("id, autor, texto, criado_em")
      .eq("conversa_id", conversaId).order("criado_em", { ascending: false }).limit(limite);
    if (error) {
      if (/tab_whatsapp_nota|PGRST205|42P01/.test(`${error.code} ${error.message}`)) return null; // sem a 315: o recurso se esconde
      throw error;
    }
    return data || [];
  },
  notaSalvar: (lojaId, { conversaId, texto, autor }) => chamar("nota_salvar", lojaId, { conversa_id: conversaId, texto, autor }),
  notaRemover: (lojaId, id) => chamar("nota_remover", lojaId, { id }),
  // ── Alerta ao vivo: conversas esperando resposta além da meta (312 + 313) ──
  contarForaDaMeta: async (lojaId) => {
    const ler = (campos) => supabase.from("tab_whatsapp_config").select(campos).eq("loja_id", lojaId).maybeSingle();
    const [configBase, hor] = await Promise.all([ler("sla_resposta_min, numero_conectado"), ler("horario_ativo, horario_semana")]);
    const sla = Number(configBase.data?.sla_resposta_min) || 10;
    // Fora do expediente ninguém está atrasado: sem alerta.
    if (!hor.error && hor.data?.horario_ativo === true && !estaAberto(hor.data.horario_semana, new Date())) return { qtd: 0, maisAntigaMin: 0, sla };
    const consultarConversas = (campos) => supabase.from("tab_whatsapp_conversa").select(campos).eq("loja_id", lojaId).eq("ultima_direcao", "entrada").limit(300);
    let { data, error } = await consultarConversas("id, telefone, ultima_msg_em, status_atendimento");
    if (error) ({ data, error } = await consultarConversas("id, telefone, ultima_msg_em"));
    if (error) return { qtd: 0, maisAntigaMin: 0, sla };
    const proprio = String(configBase.data?.numero_conectado || "");
    return contarConversasForaDaMeta(data || [], sla, new Date(), proprio);
  },
  passivoSalvar: (lojaId, dados) => chamar("passivo_salvar", lojaId, dados),
  // Captação (migration 311): linha de divulgação do Pedido Prime. Sem a 311 → indisponível.
  crmCaptacao: async (lojaId) => {
    const { data, error } = await supabase.from("tab_whatsapp_config").select("captacao_ativa, captacao_apresentacao, numero_conectado, status").eq("loja_id", lojaId).maybeSingle();
    if (error) return { disponivel: false, ativa: false, apresentacao: "", numero: "", conectado: false };
    return { disponivel: true, ativa: data?.captacao_ativa === true, apresentacao: data?.captacao_apresentacao || "", numero: data?.numero_conectado || "", conectado: data?.status === "conectado" };
  },
  captacaoSalvar: (lojaId, dados) => chamar("captacao_salvar", lojaId, dados),
  // "De onde o cliente fala" (migration 251): a loja só LÊ; quem libera é o super admin.
  exibirOrigem: async (lojaId) => {
    const { data, error } = await supabase.from("tab_whatsapp_config").select("exibir_origem_cliente").eq("loja_id", lojaId).maybeSingle();
    if (error) return false; // sem a 251 (ou sem permissão) = bloqueado
    return data?.exibir_origem_cliente === true;
  },
  definirExibirOrigem: async (lojaId, liberado) => (await chamar("exibir_origem", lojaId, { liberado: Boolean(liberado) }))?.liberado === true,
  /** Cartões do funil de vendas (só o super admin lê; para os demais, vazio). */
  leadsDoFunil: async (lojaId) => {
    const { data, error } = await supabase.rpc("app_agente_painel", { p_loja_id: lojaId });
    return error ? [] : data?.leads || [];
  },
  /** Não lidas separadas: { atendimento, funil }. */
  naoLidasSeparadas: async (lojaId) => {
    const { data, error } = await supabase.from("tab_whatsapp_conversa").select("id, jid, telefone, nao_lidas").eq("loja_id", lojaId).gt("nao_lidas", 0).limit(500);
    if (error || !data?.length) return { atendimento: 0, funil: 0 };
    const doFunil = idsDoFunil(await whatsappAutomaticoApi.leadsDoFunil(lojaId), data);
    const somar = (lista) => lista.reduce((s, c) => s + (Number(c.nao_lidas) || 0), 0);
    return { atendimento: somar(data.filter((c) => !doFunil.has(c.id))), funil: somar(data.filter((c) => doFunil.has(c.id))) };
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
      .select("id, direcao, origem, texto, pedido_id, criado_em, evolution_id")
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

// Agente de vendas: liga as regras de agenteVendas.js ao banco (tab_agente_*) e ao envio do WhatsApp.
// Recebe as dependências da Edge Function (index.ts), então não importa nada de rede.
// O funil e a tarefa da reunião são atualizados por triggers (migration 334); a lista do CRM, aqui.

import {
  sanearConfig, decidir, proximaAcao, lembreteDevido, textoLembrete, ehPergunta, variantesTelefone, diaLocal, rotuloHorario,
} from "./agenteVendas.js";

const ABERTOS = ["marcado", "confirmado"];
const ETAPA_CRM = {
  apresentado: "apresentacao", nome: "interessado", cidade: "interessado", sistema: "interessado", horario: "interessado",
  agendado: "interessado", humano: "interessado", realizado: "interessado", parado: "aguardando_retorno", encerrado: "sem_interesse",
};

export function criarAgente({ db, enviar, conversaDe, registrarMensagem, responderDuvida = null, pausaAte, roboPausado }) {
  /** Configuração do agente da loja, ou null se desligado (ou sem a migration 334). */
  async function configDe(lojaId) {
    const { data } = await db.from("tab_agente_config").select("ativo, config").eq("loja_id", lojaId).maybeSingle();
    return data?.ativo ? sanearConfig({ ...data.config, ativo: true }) : null;
  }
  async function ocupados(lojaId, agora) {
    const { data } = await db.from("tab_agente_agendamento").select("inicio").eq("loja_id", lojaId)
      .in("status", ABERTOS).gt("inicio", agora.toISOString());
    return (data || []).map((a) => a.inicio);
  }
  async function acharLead(lojaId, telefone) {
    const { data } = await db.from("tab_agente_lead").select("*").eq("loja_id", lojaId).in("telefone", variantesTelefone(telefone)).limit(1);
    return data?.[0] || null;
  }
  async function bloqueado(lojaId, telefone) {
    const { data } = await db.from("tab_whatsapp_crm_contato").select("telefone").eq("loja_id", lojaId)
      .in("telefone", variantesTelefone(telefone)).eq("nao_contatar", true).limit(1);
    return Boolean(data?.length);
  }
  const gravarLead = (id, campos, agora) => db.from("tab_agente_lead").update({ ...campos, atualizado_em: agora.toISOString() }).eq("id", id);
  // Mesmo lead na lista do CRM (funil de captação, migration 311).
  async function marcarCrm(lojaId, telefone, estado, agora, extra = {}) {
    const etapa = ETAPA_CRM[estado];
    if (!etapa) return;
    await db.from("tab_whatsapp_crm_contato").upsert(
      { loja_id: lojaId, telefone, funil: "captacao", etapa_manual: etapa, ...extra, atualizado_em: agora.toISOString() }, { onConflict: "loja_id,telefone" });
  }
  const cancelarAgenda = (leadId) => db.from("tab_agente_agendamento").update({ status: "cancelado" }).eq("lead_id", leadId).in("status", ABERTOS);

  /** Mensagem do possível cliente. `telefone` = DDD + número (sem 55). */
  async function aoReceber({ cfg, config, conversa, telefone, nome, texto, agora = new Date() }) {
    const lojaId = cfg.loja_id;
    if (await bloqueado(lojaId, telefone)) return { acao: "bloqueado" };
    let lead = await acharLead(lojaId, telefone);
    if (!lead) {
      const { data, error } = await db.from("tab_agente_lead").insert({
        loja_id: lojaId, telefone, nome: nome || null, origem: "whatsapp",
        consentimento_em: agora.toISOString(), consentimento_como: "Escreveu primeiro no WhatsApp",
      }).select("*").single();
      // Duas mensagens quase juntas: quem criou primeiro responde.
      if (error) return { acao: "repetido" };
      lead = data;
    }
    if (!lead.nome && nome) lead.nome = nome;

    let duvida = null;
    if (responderDuvida && config.sobre_produto && ehPergunta(texto)
      && !["a_contatar", "humano", "encerrado"].includes(lead.estado)) {
      duvida = await responderDuvida(texto, config.sobre_produto).catch(() => null);
    }

    const pensar = async () => decidir({ lead, texto, config, ocupados: await ocupados(lojaId, agora), agora, duvida });
    let r = await pensar();
    if (r.cancelar) await cancelarAgenda(lead.id);
    if (r.agendar) {
      await cancelarAgenda(lead.id);
      const { error } = await db.from("tab_agente_agendamento").insert(
        { loja_id: lojaId, lead_id: lead.id, inicio: r.agendar, duracao_min: config.duracao_min });
      // Outra pessoa pegou o horário no mesmo instante: oferece outros.
      if (error) r = await pensar();
      if (r.agendar && error) return { acao: "falha_agenda" };
    }
    const { confirmar, ...campos } = r.campos;
    if (confirmar) await db.from("tab_agente_agendamento").update({ status: "confirmado" }).eq("lead_id", lead.id).eq("status", "marcado");
    await gravarLead(lead.id, { ...campos, motivo_equipe: r.equipe || null, ...(nome && !lead.nome ? { nome } : {}) }, agora);

    await marcarCrm(lojaId, lead.telefone, campos.estado || lead.estado, agora, {
      ...(campos.apresentado_em ? { apresentado_em: campos.apresentado_em, captado_em: campos.apresentado_em } : {}),
      ...(r.naoContatar ? { nao_contatar: true } : {}),
    });
    // Desmarcou pela conversa: o aviso "Apresentação marcada" não pode continuar no Atendimento.
    if (r.cancelar && !r.agendar) {
      await db.from("tab_whatsapp_conversa").update({
        precisa_equipe: true, precisa_equipe_motivo: "Apresentação desmarcada pelo cliente", precisa_equipe_em: agora.toISOString(),
      }).eq("id", conversa.id);
    }
    if (r.equipe) {
      await db.from("tab_whatsapp_conversa").update({
        humano_ate: pausaAte(agora), precisa_equipe: true, precisa_equipe_motivo: r.equipe, precisa_equipe_em: agora.toISOString(),
      }).eq("id", conversa.id);
      await registrarMensagem({ loja_id: lojaId, conversa_id: conversa.id, direcao: "saida", origem: "sistema", texto: `⚠ Verificar com a equipe: ${r.equipe}` });
    }
    // Avisa a equipe no Atendimento, sem calar o agente (ele ainda confirma e lembra).
    if (r.agendar) {
      await db.from("tab_whatsapp_conversa").update({
        precisa_equipe: true, precisa_equipe_motivo: `Apresentação marcada: ${rotuloHorario(r.agendar)}`, precisa_equipe_em: agora.toISOString(),
      }).eq("id", conversa.id);
    }
    for (const resposta of r.respostas) await enviar(cfg, conversa, resposta, "robo");
    return { acao: r.agendar ? "agendado" : campos.estado || lead.estado };
  }

  /** O cliente escreveu PARAR (opt-out geral): encerra o lead e desmarca. */
  async function aoSair({ lojaId, telefone, agora = new Date() }) {
    const lead = await acharLead(lojaId, telefone);
    if (!lead) return;
    await cancelarAgenda(lead.id);
    await gravarLead(lead.id, { estado: "encerrado", proxima_acao_em: null }, agora);
    await marcarCrm(lojaId, lead.telefone, "encerrado", agora);
  }

  async function conversaDoLead(lojaId, lead) {
    const { data } = await db.from("tab_whatsapp_conversa").select("*").eq("loja_id", lojaId)
      .in("telefone", variantesTelefone(lead.telefone).map((t) => `55${t}`)).order("ultima_msg_em", { ascending: false }).limit(1);
    return data?.[0] || conversaDe(lojaId, `55${lead.telefone}@s.whatsapp.net`, `55${lead.telefone}`, lead.nome || "");
  }

  async function lembretes(cfg, config, agora) {
    const { data } = await db.from("tab_agente_agendamento").select("*").eq("loja_id", cfg.loja_id).in("status", ABERTOS)
      .gt("inicio", agora.toISOString()).lte("inicio", new Date(agora.getTime() + 24 * 3600_000).toISOString());
    let enviados = 0;
    for (const ag of data || []) {
      const tipo = lembreteDevido(ag, agora);
      if (!tipo) continue;
      const coluna = tipo === "hora" ? "lembrete_hora_em" : "lembrete_vespera_em";
      // Trava atômica: duas execuções do cron nunca mandam dois lembretes.
      const { data: travou } = await db.from("tab_agente_agendamento").update({ [coluna]: agora.toISOString() })
        .eq("id", ag.id).is(coluna, null).select("id").maybeSingle();
      if (!travou) continue;
      const { data: lead } = await db.from("tab_agente_lead").select("*").eq("id", ag.lead_id).maybeSingle();
      if (!lead || (await bloqueado(cfg.loja_id, lead.telefone))) continue;
      await enviar(cfg, await conversaDoLead(cfg.loja_id, lead), textoLembrete(tipo, lead.nome, ag.inicio, config.local), "robo");
      enviados += 1;
    }
    return enviados;
  }

  async function iniciativas(cfg, config, agora) {
    const { data: vencidos } = await db.from("tab_agente_lead").select("*").eq("loja_id", cfg.loja_id)
      .lte("proxima_acao_em", agora.toISOString()).order("proxima_acao_em").limit(20);
    if (!vencidos?.length) return 0;
    // 1º contato: teto por dia (e um por execução, para não disparar em rajada).
    const { count } = await db.from("tab_agente_lead").select("id", { count: "exact", head: true }).eq("loja_id", cfg.loja_id)
      .neq("origem", "whatsapp").gte("apresentado_em", `${diaLocal(agora)}T00:00:00-03:00`);
    let podeApresentar = (count || 0) < config.limite_contato_dia;
    const livres = await ocupados(cfg.loja_id, agora);
    let enviados = 0;
    for (const lead of vencidos) {
      const acao = proximaAcao({ lead, config, ocupados: livres, agora });
      if (!acao || (acao.primeiroContato && !podeApresentar)) continue;
      const { data: travou } = await db.from("tab_agente_lead").update({ ...acao.campos, atualizado_em: agora.toISOString() })
        .eq("id", lead.id).eq("proxima_acao_em", lead.proxima_acao_em).select("id").maybeSingle();
      if (!travou || !acao.texto || (await bloqueado(cfg.loja_id, lead.telefone))) continue;
      const conversa = await conversaDoLead(cfg.loja_id, lead);
      if (roboPausado(conversa, agora)) continue; // alguém da equipe está conversando
      if (acao.primeiroContato) {
        podeApresentar = false;
        await marcarCrm(cfg.loja_id, lead.telefone, "apresentado", agora, { captado_em: agora.toISOString(), apresentado_em: agora.toISOString() });
      }
      await enviar(cfg, conversa, acao.texto, "robo");
      enviados += 1;
    }
    return enviados;
  }

  /** Chamada a cada minuto pelo banco (whatsapp_disparar_agente). */
  async function rotina(agora = new Date()) {
    const { data: lojas } = await db.from("tab_agente_config").select("loja_id").eq("ativo", true);
    let enviados = 0;
    for (const { loja_id: lojaId } of lojas || []) {
      try {
        const { data: cfg } = await db.from("tab_whatsapp_config").select("*").eq("loja_id", lojaId).maybeSingle();
        if (!cfg || cfg.status !== "conectado" || !cfg.robo_ativo) continue;
        const config = await configDe(lojaId);
        if (!config) continue;
        enviados += await lembretes(cfg, config, agora);
        enviados += await iniciativas(cfg, config, agora);
      } catch (e) { console.error("agente de vendas falhou:", lojaId, e?.message); }
    }
    return { enviados };
  }

  return { configDe, aoReceber, aoSair, rotina };
}

// Agente de vendas: liga as regras de agenteVendas.js ao banco (tab_agente_*) e ao envio do WhatsApp.
// Recebe as dependências da Edge Function (index.ts), então não importa nada de rede.
// O funil e a tarefa da reunião são atualizados por triggers (migration 334); a lista do CRM, aqui.

import {
  sanearConfig, decidir, proximaAcao, lembreteDevido, textoLembrete, ehPergunta, variantesTelefone, diaLocal, rotuloHorario,
  horarioDeContatoFrio, textoMarcado, textoLinkReuniao, iaConduz, transcrever, ehRespostaAutomatica,
} from "./agenteVendas.js";
import { ehDaLoja, estaNaLoja, querConhecerSistema, LOJA_MS } from "./assunto.js";
import { boasVindasDoLink, lembreteDoLink, lerPedidoDoLink } from "./linkVendas.js";
import {
  acaoRetorno, encerradoPorSilencio, situacaoRetorno, CLIENTE_ESPERANDO, FALHA_RETORNO, RETORNAVEIS, RETORNOS_POR_DIA,
} from "./retornoFunil.js";

export const FALHA_ENVIO = "Não foi possível enviar (o número pode não ter WhatsApp)";

export const FALHA_AUTO = "O envio automático falhou. Confira o número e envie por aqui.";

const ABERTOS = ["marcado", "confirmado"];
const ETAPA_CRM = {
  apresentado: "apresentacao", nome: "interessado", cidade: "interessado", sistema: "interessado", horario: "interessado",
  segmento: "interessado", mesas: "interessado", canais: "interessado",
  agendado: "interessado", humano: "interessado", realizado: "interessado", convertido: "interessado", parado: "aguardando_retorno", encerrado: "sem_interesse",
};

export function criarAgente({ db, enviar, conversaDe, registrarMensagem, responderDuvida = null, conversar = null, reunioes = null, escreverRetorno = null, pausaAte, roboPausado }) {
  /** Configuração do agente da loja, ou null se desligado (ou sem a migration 334). */
  async function lerConfigAgente(lojaId) {
    const { data } = await db.from("tab_agente_config").select("ativo, config").eq("loja_id", lojaId).maybeSingle();
    return data?.ativo ? { ...sanearConfig({ ...data.config, ativo: true }), loja_id: lojaId } : null;
  }
  /** O agente assume o número inteiro desta empresa? Não, se o funil divide o número com o atendimento de pedidos. */
  async function configDe(lojaId) {
    const c = await lerConfigAgente(lojaId);
    return c && !c.numero_loja_id ? c : null;
  }
  // ── número compartilhado: o mesmo WhatsApp atende pedidos da loja e o funil de vendas ──
  async function funisDoNumero(lojaDoNumero) {
    const { data } = await db.from("tab_agente_config").select("loja_id, ativo, config");
    return (data || []).map((c) => ({ ...sanearConfig({ ...c.config, ativo: c.ativo }), loja_id: c.loja_id }))
      .filter((c) => c.numero_loja_id === lojaDoNumero);
  }
  /** O funil divide este número com os pedidos? Então a captação antiga (migration 311) não pode responder nele. */
  const numeroTemFunil = async (lojaId) => (await funisDoNumero(lojaId)).length > 0;
  async function acharNoFunil(lojaId, telefone, jid) {
    if (telefone) { const l = await acharLead(lojaId, telefone); if (l) return l; }
    if (!jid) return null;
    const { data } = await db.from("tab_agente_lead").select("*").eq("loja_id", lojaId).eq("perfil->>jid", jid).limit(1);
    return data?.[0] || null;
  }
  /**
   * De quem é esta conversa? Devolve { config, lead, demo } se a pessoa está no funil e já foi iniciada pelo Marco;
   * null = segue o atendimento normal da loja. Quem ainda não foi iniciado é atendido pela loja.
   * demo = demonstração liberada: até perfil.demo_ate, quem responde é o robô de pedidos.
   */
  async function donoDaConversa({ lojaId, telefone, jid, agora = new Date() }) {
    for (const config of await funisDoNumero(lojaId)) {
      const lead = await acharNoFunil(config.loja_id, telefone, jid);
      if (!lead || (lead.estado === "encerrado" && !encerradoPorSilencio(lead))) continue;
      const demo = Boolean(lead.perfil?.demo_ate && new Date(lead.perfil.demo_ate) > agora);
      const naoIniciado = lead.estado === "para_contatar" || (lead.estado === "a_contatar" && lead.origem === "captacao");
      if (demo || !naoIniciado) return { config, lead, demo };
    }
    return null;
  }
  /**
   * A pessoa do funil escreveu sobre a loja (quer pedir, fala do pedido dela)? true = segue o atendimento da loja,
   * e as próximas mensagens também, até 2 horas de silêncio ou até ela falar do Pedido Prime.
   */
  async function escreveuParaLoja({ lead, texto, pedidoEm = null, agora = new Date() }) {
    const daLoja = ehDaLoja({ lead, texto, pedidoEm, agora });
    if (!daLoja && !estaNaLoja(lead, agora)) return false;
    const { loja_ate: _antes, ...perfil } = lead.perfil || {};
    if (daLoja) perfil.loja_ate = new Date(agora.getTime() + LOJA_MS).toISOString();
    await gravarLead(lead.id, { perfil }, agora);
    return daLoja;
  }
  /**
   * Veio pelo link ou QR Code de vendas e ainda não está em conversa no funil: entra agora, autorizada por ter
   * escrito primeiro. Devolve { config, lead } ou null (não é do link, robô desligado, ou pediu para não receber).
   * Sem telefone visível não dá para criar o cartão: { semTelefone: true }.
   */
  async function entradaPeloLink({ lojaId, telefone, jid, nome, texto, agora = new Date() }) {
    // Sem o link, só quem demonstrou interesse claro no sistema.
    const pedido = lerPedidoDoLink(texto) || (querConhecerSistema(texto) ? { canal: "WhatsApp da loja", direto: true } : null);
    if (!pedido) return null;
    const config = (await funisDoNumero(lojaId)).find((c) => c.ativo);
    if (!config) return null;
    const lead = await acharNoFunil(config.loja_id, telefone, jid);
    const tel = lead?.telefone || telefone;
    if (!tel) return { semTelefone: true };
    if (await bloqueado(config.loja_id, tel)) return null;
    const quando = agora.toISOString();
    const campos = {
      estado: "contatado", contatado_em: quando, followups: 0, proxima_acao_em: null, motivo_equipe: null, ultima_resposta_em: null,
      consentimento_em: quando, consentimento_como: pedido.direto ? "Perguntou do Pedido Prime no WhatsApp da loja" : `Escreveu pelo link de vendas${pedido.canal ? ` (${pedido.canal})` : ""}`,
      perfil: { ...(lead?.perfil || {}), jid, canal: pedido.canal || "Link", pelo_link: true },
      ...(nome && !lead?.nome ? { nome } : {}),
    };
    if (lead) {
      const { data } = await db.from("tab_agente_lead").update({ ...campos, atualizado_em: quando }).eq("id", lead.id).eq("estado", lead.estado).select("*").maybeSingle();
      return data ? { config, lead: data, demo: false } : donoDaConversa({ lojaId, telefone, jid, agora });
    }
    const { data, error } = await db.from("tab_agente_lead").insert({ loja_id: config.loja_id, telefone: tel, origem: "whatsapp", ...campos }).select("*").single();
    // Duas mensagens quase juntas: a outra já criou o cartão.
    return error ? donoDaConversa({ lojaId, telefone, jid, agora }) : { config, lead: data, demo: false };
  }
  const semEspacos = (s) => String(s || "").replace(/\s+/g, " ").trim();
  /**
   * O Marco escreveu pelo celular. Se é a 1ª mensagem para alguém do funil, marca "contato enviado" e guarda o
   * endereço da conversa (o WhatsApp às vezes esconde o telefone). Devolve true: o robô não precisa se calar.
   */
  async function aoIniciar({ lojaId, telefone, jid, texto, agora = new Date() }) {
    for (const { loja_id: vendas } of await funisDoNumero(lojaId)) {
      let lead = await acharNoFunil(vendas, telefone, jid);
      if (!lead && !telefone) {
        const { data } = await db.from("tab_agente_lead").select("*").eq("loja_id", vendas).in("estado", ["para_contatar", "a_contatar", "contatado"]);
        const iguais = (data || []).filter((l) => l.mensagem_inicial && semEspacos(l.mensagem_inicial) === semEspacos(texto));
        if (iguais.length === 1) [lead] = iguais;
      }
      if (!lead) continue;
      const recente = lead.contatado_em && agora.getTime() - new Date(lead.contatado_em).getTime() < 15 * 60_000;
      const primeira = ["para_contatar", "a_contatar"].includes(lead.estado) || (lead.estado === "contatado" && !lead.perfil?.jid && recente)
        || (lead.estado === "contatado" && semEspacos(lead.mensagem_inicial) === semEspacos(texto));
      if (!primeira) return false;
      await gravarLead(lead.id, { estado: "contatado", proxima_acao_em: null, contatado_em: lead.contatado_em || agora.toISOString(), perfil: { ...lead.perfil, jid } }, agora);
      return true;
    }
    return false;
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
  /** Reunião do Google Meet guardada no cartão (perfil.reuniao). Falha na agenda nunca derruba a conversa. */
  const criarReuniao = (lead, inicio, minutos) => Promise.resolve(reunioes?.criar({
    inicio, minutos, titulo: `Pedido Prime: apresentação para ${lead.estabelecimento || lead.nome || "cliente"}`,
    descricao: [lead.nome && `Contato: ${lead.nome}`, `WhatsApp: ${lead.telefone}`, lead.mesas != null && `Mesas: ${lead.mesas}`, lead.sistema_atual && `Usa hoje: ${lead.sistema_atual}`, lead.perfil?.dificuldade && `Dificuldade: ${lead.perfil.dificuldade}`].filter(Boolean).join("\n"),
  }) ?? null).catch((e) => { console.error("Reunião não criada:", lead.id, e?.message); return null; });
  const apagarReuniao = async (lead) => {
    if (!lead?.perfil?.reuniao?.evento) return;
    await Promise.resolve(reunioes?.cancelar(lead.perfil.reuniao.evento)).catch((e) => console.error("Reunião não apagada:", lead.id, e?.message));
  };
  const linkDe = (lead, inicio) => {
    const r = lead?.perfil?.reuniao;
    return r?.link && new Date(r.inicio).getTime() === new Date(inicio).getTime() ? r.link : null;
  };
  /** Pela tela: cria o link de uma apresentação já marcada e manda ao cliente. */
  async function enviarLink({ cfg, lojaId, leadId, agora = new Date() }) {
    const { data: lead } = await db.from("tab_agente_lead").select("*").eq("id", leadId).eq("loja_id", lojaId).maybeSingle();
    const { data: ag } = await db.from("tab_agente_agendamento").select("*").eq("lead_id", leadId).eq("loja_id", lojaId).in("status", ABERTOS).gt("inicio", agora.toISOString()).limit(1).maybeSingle();
    if (!lead || !ag) return { erro: "Este cliente não tem apresentação marcada." };
    if (await bloqueado(lojaId, lead.telefone)) return { erro: "Este cliente pediu para não receber contato." };
    let link = linkDe(lead, ag.inicio);
    if (!link) {
      if (!reunioes?.ligado) return { erro: "A agenda do Google ainda não foi ligada ao sistema." };
      const reuniao = await criarReuniao(lead, ag.inicio, ag.duracao_min);
      if (!reuniao) return { erro: "O Google não criou a reunião. Tente de novo em instantes." };
      await gravarLead(lead.id, { perfil: { ...lead.perfil, reuniao } }, agora);
      link = reuniao.link;
    }
    await enviar(cfg, await conversaDoLead(cfg.loja_id, lead), textoLinkReuniao(lead.nome, ag.inicio, link), "robo");
    return { link };
  }

  /** Mensagem do possível cliente. `telefone` = DDD + número (sem 55). */
  async function aoReceber({ cfg, config, conversa, telefone: tel, nome, texto, lead: leadDoFunil = null, agora = new Date() }) {
    const lojaId = config.loja_id || cfg.loja_id; // dona do funil (pode não ser a dona do número)
    const telefone = tel || leadDoFunil?.telefone;
    if (await bloqueado(lojaId, telefone)) return { acao: "bloqueado" };
    let lead = leadDoFunil || await acharLead(lojaId, telefone);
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
    // Foi para "Sem interesse" só pelo silêncio e agora escreveu: a conversa recomeça.
    const reaberto = encerradoPorSilencio(lead);
    if (reaberto) lead = { ...lead, estado: "apresentado", motivo_equipe: null };

    // 1ª mensagem de quem veio pelo link: resposta curta e fixa. Se já perguntou algo junto, a IA responde.
    if (lead.estado === "contatado" && lead.perfil?.pelo_link && !lead.ultima_resposta_em && lerPedidoDoLink(texto)?.so) {
      const { texto: resposta, estado } = boasVindasDoLink(lead);
      await gravarLead(lead.id, { estado, ultima_resposta_em: agora.toISOString(), ...(lead.nome ? { nome: lead.nome } : {}) }, agora);
      await marcarCrm(lojaId, lead.telefone, estado, agora, { captado_em: agora.toISOString() });
      await enviar(cfg, conversa, resposta, "robo");
      return { acao: estado };
    }

    // Já tem horário e tocou no link de novo: lembra o dia. Se o horário já passou, a equipe é avisada.
    if (lead.estado === "agendado" && lerPedidoDoLink(texto)?.so) {
      const { data: ag } = await db.from("tab_agente_agendamento").select("inicio").eq("lead_id", lead.id).eq("loja_id", lojaId).in("status", ABERTOS)
        .gt("inicio", agora.toISOString()).order("inicio").limit(1).maybeSingle();
      await gravarLead(lead.id, { ultima_resposta_em: agora.toISOString() }, agora);
      if (ag) {
        await enviar(cfg, conversa, lembreteDoLink(lead, ag.inicio), "robo");
        return { acao: "lembrete_link" };
      }
      await db.from("tab_whatsapp_conversa").update({
        precisa_equipe: true, precisa_equipe_motivo: "Voltou pelo link de vendas depois do horário marcado", precisa_equipe_em: agora.toISOString(),
      }).eq("id", conversa.id);
      await enviar(cfg, conversa, "Que bom falar com você de novo! Já avisei o Marco Antônio, e ele continua com você por aqui. 🙂", "robo");
      return { acao: "equipe" };
    }

    // No funil a IA conduz a conversa; se ela falhar, valem as perguntas fixas.
    let ia = null;
    if (conversar && config.numero_loja_id && config.sobre_produto && iaConduz(lead, texto)) {
      const { data: msgs } = await db.from("tab_whatsapp_mensagem").select("direcao, origem, texto, criado_em").eq("conversa_id", conversa.id)
        .gte("criado_em", new Date(new Date(lead.contatado_em || 0).getTime() - 60_000).toISOString()).order("criado_em", { ascending: false }).limit(40);
      ia = await conversar({ sobreProduto: config.sobre_produto, lead, historico: transcrever((msgs || []).reverse()), texto }).catch((e) => { console.error("IA do funil falhou:", e?.message); return null; });
    }
    let duvida = null;
    if (!ia && responderDuvida && config.sobre_produto && ehPergunta(texto)
      && !["a_contatar", "humano", "encerrado"].includes(lead.estado)) {
      duvida = await responderDuvida(texto, config.sobre_produto).catch(() => null);
    }

    // Com apresentação marcada, a resposta depende de o horário já ter passado.
    let apresentacao; let loja = "";
    if (["agendado", "realizado"].includes(lead.estado)) {
      const { data: ag } = await db.from("tab_agente_agendamento").select("inicio").eq("lead_id", lead.id).eq("loja_id", lojaId).in("status", ABERTOS)
        .gt("inicio", agora.toISOString()).order("inicio").limit(1).maybeSingle();
      apresentacao = ag?.inicio || null;
      if (config.numero_loja_id && cfg.robo_ativo) loja = (await db.from("tab_lojas").select("nome").eq("id", cfg.loja_id).maybeSingle()).data?.nome || "";
    }
    const pensar = async () => decidir({ lead, texto, config, ocupados: await ocupados(lojaId, agora), agora, duvida, ia, apresentacao, loja });
    let r = await pensar();
    if (r.ignorar) return { acao: "resposta_automatica" };
    if (r.cancelar) {
      await cancelarAgenda(lead.id);
      await apagarReuniao(lead);
      const { reuniao: _antiga, ...perfil } = lead.perfil || {};
      r.campos.perfil = perfil;
    }
    if (r.agendar) {
      await cancelarAgenda(lead.id);
      const { error } = await db.from("tab_agente_agendamento").insert(
        { loja_id: lojaId, lead_id: lead.id, inicio: r.agendar, duracao_min: config.duracao_min });
      // Outra pessoa pegou o horário no mesmo instante: oferece outros.
      if (error) r = await pensar();
      if (r.agendar && error) return { acao: "falha_agenda" };
    }
    let semLink = false;
    if (r.agendar) {
      const reuniao = await criarReuniao({ ...lead, ...r.campos }, r.agendar, config.duracao_min);
      semLink = !reuniao;
      if (reuniao) {
        r.campos.perfil = { ...(r.campos.perfil || lead.perfil), reuniao };
        r.respostas = [textoMarcado(lead.nome, r.agendar, reuniao.link, config.duracao_min)];
      }
    }
    const { confirmar, ...campos } = r.campos;
    if (reaberto) campos.estado ||= "apresentado";
    if (confirmar) await db.from("tab_agente_agendamento").update({ status: "confirmado" }).eq("lead_id", lead.id).eq("status", "marcado");
    await gravarLead(lead.id, { ...campos, motivo_equipe: r.equipe || r.avisar || null, ...(nome && !lead.nome ? { nome } : {}) }, agora);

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
      await registrarMensagem({ loja_id: cfg.loja_id, conversa_id: conversa.id, direcao: "saida", origem: "sistema", texto: `⚠ Verificar com a equipe: ${r.equipe}` });
    }
    // Avisa a equipe no Atendimento, sem calar o agente (ele ainda confirma e lembra).
    if (r.agendar) {
      await db.from("tab_whatsapp_conversa").update({
        precisa_equipe: true, precisa_equipe_motivo: `Apresentação marcada: ${rotuloHorario(r.agendar)}${semLink ? ". Falta enviar o link da reunião" : ""}`, precisa_equipe_em: agora.toISOString(),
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
    await apagarReuniao(lead);
    await gravarLead(lead.id, { estado: "encerrado", proxima_acao_em: null }, agora);
    await marcarCrm(lojaId, lead.telefone, "encerrado", agora);
  }

  async function conversaDoLead(lojaId, lead) {
    if (lead.perfil?.jid) return conversaDe(lojaId, lead.perfil.jid, "", "");
    const { data } = await db.from("tab_whatsapp_conversa").select("*").eq("loja_id", lojaId)
      .in("telefone", variantesTelefone(lead.telefone).map((t) => `55${t}`)).order("ultima_msg_em", { ascending: false }).limit(1);
    return data?.[0] || conversaDe(lojaId, `55${lead.telefone}@s.whatsapp.net`, `55${lead.telefone}`, lead.nome || "");
  }

  /**
   * 1ª mensagem enviada pela tela do funil: só com o clique da pessoa, um cliente por vez.
   * Devolve { conversa_id } ou { erro }. Depois dela o robô do funil continua, então a conversa não é pausada.
   */
  async function iniciar({ cfg, lojaId, leadId, texto, agora = new Date() }) {
    const msg = String(texto || "").trim();
    if (!msg) return { erro: "Escreva a mensagem." };
    if (msg.length > 1500) return { erro: "A primeira mensagem pode ter até 1500 letras." };
    const { data: lead } = await db.from("tab_agente_lead").select("*").eq("id", leadId).eq("loja_id", lojaId).maybeSingle();
    if (!lead) return { erro: "Cliente não encontrado." };
    if (!["para_contatar", "a_contatar"].includes(lead.estado)) return { erro: "Este cliente já recebeu a primeira mensagem." };
    const { data: recusou } = await db.from("tab_captacao_bloqueio").select("telefone").in("telefone", variantesTelefone(lead.telefone)).limit(1);
    if (recusou?.length || await bloqueado(lojaId, lead.telefone)) return { erro: "Este cliente pediu para não receber contato." };
    // Trava atômica: dois cliques nunca mandam duas mensagens. O texto fica gravado antes do envio porque é por ele
    // que o eco do WhatsApp reconhece o cliente quando o telefone vem escondido (aoIniciar).
    const { data: travou } = await db.from("tab_agente_lead").update({
      estado: "contatado", contatado_em: agora.toISOString(), mensagem_inicial: msg, followups: 0, proxima_acao_em: null, motivo_equipe: null, atualizado_em: agora.toISOString(),
    }).eq("id", lead.id).eq("estado", lead.estado).select("id").maybeSingle();
    if (!travou) return { erro: "Este cliente já recebeu a primeira mensagem." };
    let conversa = null;
    try {
      conversa = await conversaDoLead(cfg.loja_id, lead);
      // Sem reenvio automático: se falhar, quem decide tentar de novo é a pessoa.
      await enviar(cfg, conversa, msg, "atendente", null, { semReenvio: true });
    } catch (e) {
      console.error("1ª mensagem do funil falhou:", lead.id, e?.message);
      await gravarLead(lead.id, { estado: lead.estado, contatado_em: lead.contatado_em || null }, agora);
      if (conversa) await registrarMensagem({ loja_id: cfg.loja_id, conversa_id: conversa.id, direcao: "saida", origem: "sistema", texto: "⚠ A mensagem acima não foi enviada" });
      return { erro: "Não foi possível enviar. Confira no celular se a mensagem saiu antes de tentar de novo; o número pode não ter WhatsApp." };
    }
    await db.from("tab_whatsapp_conversa").update({ humano_ate: null, nao_lidas: 0, precisa_equipe: false }).eq("id", conversa.id);
    return { conversa_id: conversa.id };
  }

  async function lembretes(cfg, config, agora) {
    const { data } = await db.from("tab_agente_agendamento").select("*").eq("loja_id", config.loja_id).in("status", ABERTOS)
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
      if (!lead || (await bloqueado(config.loja_id, lead.telefone))) continue;
      await enviar(cfg, await conversaDoLead(cfg.loja_id, lead), textoLembrete(tipo, lead.nome, ag.inicio, linkDe(lead, ag.inicio) || config.local), "robo");
      enviados += 1;
    }
    return enviados;
  }

  // Trava atômica: só quem trocar a ação pendente envia.
  async function travar(lead, campos, agora) {
    const { data } = await db.from("tab_agente_lead").update({ ...campos, atualizado_em: agora.toISOString() })
      .eq("id", lead.id).eq("proxima_acao_em", lead.proxima_acao_em).select("id").maybeSingle();
    return Boolean(data);
  }
  async function pausarFrio(lojaId, motivo) {
    const { data } = await db.from("tab_agente_config").select("config").eq("loja_id", lojaId).maybeSingle();
    await db.from("tab_agente_config").update({ config: { ...data?.config, frio_ativo: false, frio_pausa_motivo: motivo } }).eq("loja_id", lojaId);
  }
  const statusCaptacao = (lojaId, lead, campos) => (lead.captacao_lead_id
    ? db.from("tab_captacao_lead").update(campos).eq("loja_id", lojaId).eq("id", lead.captacao_lead_id)
    : null);

  /** 1º contato da captação: desligado por padrão, um por vez, com teto, intervalo e disjuntor. */
  async function contatoFrio(cfg, config, agora) {
    if (config.numero_loja_id || !config.frio_ativo || !horarioDeContatoFrio(agora)) return 0;
    const lojaId = cfg.loja_id;
    const { data: feitos } = await db.from("tab_agente_lead").select("estado, apresentado_em, motivo_equipe, atualizado_em")
      .eq("loja_id", lojaId).eq("origem", "captacao").neq("estado", "a_contatar");
    const enviadas = (feitos || []).filter((l) => l.apresentado_em);
    const saidas = enviadas.filter((l) => l.estado === "encerrado").length;
    if (enviadas.length >= 15 && saidas / enviadas.length > 0.15) {
      await pausarFrio(lojaId, `Muita recusa: ${saidas} de ${enviadas.length} não quiseram. Revise o texto e a lista.`);
      return 0;
    }
    const inicioDoDia = new Date(`${diaLocal(agora)}T00:00:00-03:00`).getTime();
    const hoje = enviadas.filter((l) => new Date(l.apresentado_em).getTime() >= inicioDoDia);
    if (hoje.length >= config.frio_limite_dia) return 0;
    const ultimo = Math.max(0, ...hoje.map((l) => new Date(l.apresentado_em).getTime()));
    if (agora.getTime() - ultimo < config.frio_intervalo_min * 60_000) return 0;

    const { data: fila } = await db.from("tab_agente_lead").select("*").eq("loja_id", lojaId).eq("origem", "captacao")
      .eq("estado", "a_contatar").lte("proxima_acao_em", agora.toISOString()).order("proxima_acao_em").limit(5);
    for (const lead of fila || []) {
      const acao = proximaAcao({ lead, config, agora });
      if (!acao) continue;
      if (await bloqueado(lojaId, lead.telefone)) { await gravarLead(lead.id, { proxima_acao_em: null }, agora); continue; }
      const conversa = await conversaDoLead(lojaId, lead);
      if (roboPausado(conversa, agora)) continue;
      if (!(await travar(lead, acao.campos, agora))) continue;
      // O registro vem ANTES do envio: o envio demora (simula digitação) e, se a chamada for cortada no meio,
      // o contato não pode ficar sem registro nem ser enviado de novo.
      await marcarCrm(lojaId, lead.telefone, "apresentado", agora, { captado_em: agora.toISOString(), apresentado_em: agora.toISOString() });
      // Depois do CRM: o gatilho da 319 trataria a apresentação como "respondeu".
      await statusCaptacao(lojaId, lead, { status: "enviado", enviado_em: agora.toISOString(), status_em: agora.toISOString() });
      try {
        // Sem reenvio automático: contato frio que falhou não é tentado de novo.
        await enviar(cfg, conversa, acao.texto, "robo", null, { semReenvio: true });
      } catch (e) {
        console.error("1º contato da captação falhou:", lead.id, e?.message);
        await gravarLead(lead.id, { estado: "a_contatar", apresentado_em: null, proxima_acao_em: null, motivo_equipe: FALHA_ENVIO }, agora);
        await db.from("tab_whatsapp_crm_contato").update({ etapa_manual: null, apresentado_em: null, captado_em: null, atualizado_em: agora.toISOString() })
          .eq("loja_id", lojaId).eq("telefone", lead.telefone);
        await statusCaptacao(lojaId, lead, { status: "invalido", status_em: agora.toISOString() });
        const { data: falhas } = await db.from("tab_agente_lead").select("id").eq("loja_id", lojaId)
          .eq("motivo_equipe", FALHA_ENVIO).gte("atualizado_em", new Date(inicioDoDia).toISOString());
        if ((falhas?.length || 0) >= 3) await pausarFrio(lojaId, "3 envios falharam hoje. Confira a conexão do WhatsApp.");
        return 0;
      }
      return 1;
    }
    return 0;
  }

  /** 1ª mensagem automática: só quem autorizou e foi posto na fila pela tela (migration 374), um por vez. */
  async function contatoAutorizado(cfg, config, agora) {
    if (!config.numero_loja_id || !config.auto_ativo || !horarioDeContatoFrio(agora)) return 0;
    const lojaId = config.loja_id;
    const inicioDoDia = new Date(`${diaLocal(agora)}T00:00:00-03:00`).toISOString();
    // Contam também as primeiras mensagens enviadas no clique: o limite é do número, não do robô.
    const { data: hoje } = await db.from("tab_agente_lead").select("contatado_em").eq("loja_id", lojaId).gte("contatado_em", inicioDoDia);
    if ((hoje?.length || 0) >= config.auto_limite_dia) return 0;
    const ultimo = Math.max(0, ...(hoje || []).map((l) => new Date(l.contatado_em).getTime()));
    if (agora.getTime() - ultimo < config.auto_intervalo_min * 60_000) return 0;
    const { data: fila } = await db.from("tab_agente_lead").select("*").eq("loja_id", lojaId).eq("estado", "para_contatar")
      .lte("proxima_acao_em", agora.toISOString()).order("proxima_acao_em").limit(5);
    const lead = (fila || []).find((l) => l.consentimento_em && l.mensagem_inicial);
    if (!lead) return 0;
    const r = await iniciar({ cfg, lojaId, leadId: lead.id, texto: lead.mensagem_inicial, agora });
    if (!r.erro) return 1;
    // Não tenta de novo sozinho: sai da fila e aparece no cartão.
    await gravarLead(lead.id, { proxima_acao_em: null, motivo_equipe: FALHA_AUTO }, agora);
    const { data: falhas } = await db.from("tab_agente_lead").select("id").eq("loja_id", lojaId).eq("motivo_equipe", FALHA_AUTO).gte("atualizado_em", inicioDoDia);
    if ((falhas?.length || 0) >= 3) {
      const { data } = await db.from("tab_agente_config").select("config").eq("loja_id", lojaId).maybeSingle();
      await db.from("tab_agente_config").update({ config: { ...data?.config, auto_ativo: false, auto_pausa_motivo: "3 envios falharam hoje. Confira a conexão do WhatsApp." } }).eq("loja_id", lojaId);
    }
    return 0;
  }

  /**
   * Retorno a quem parou de responder (retornoFunil.js): encerra depois de 3 meses, avisa no cartão de quem não
   * autorizou e envia, um por vez, só a quem autorizou ou já respondeu.
   */
  async function retornos(cfg, config, agora) {
    if (!config.numero_loja_id || !config.retorno_ativo || !horarioDeContatoFrio(agora)) return 0;
    const lojaId = config.loja_id;
    const { data } = await db.from("tab_agente_lead").select("*").eq("loja_id", lojaId).in("estado", RETORNAVEIS).order("atualizado_em").limit(1000);
    const livres = await ocupados(lojaId, agora);
    // Trava atômica: se algo mudou no cartão (o cliente respondeu, outra execução pegou), não mexe.
    const pegar = async (lead, campos) => {
      const { data: ok } = await db.from("tab_agente_lead").update({ ...campos, atualizado_em: agora.toISOString() })
        .eq("id", lead.id).eq("estado", lead.estado).eq("atualizado_em", lead.atualizado_em).select("id").maybeSingle();
      return Boolean(ok);
    };
    const envios = [];
    for (const lead of data || []) {
      if ((lead.perfil?.demo_ate && new Date(lead.perfil.demo_ate) > agora) || estaNaLoja(lead, agora)) continue;
      const acao = acaoRetorno({ lead, config, ocupados: livres, agora });
      if (!acao) continue;
      if (acao.tipo === "enviar") { envios.push({ lead, acao }); continue; }
      if (await pegar(lead, acao.campos) && acao.tipo === "encerrar") await marcarCrm(lojaId, lead.telefone, "encerrado", agora);
    }
    if (!envios.length) return 0;

    // O limite e o intervalo são do número: contam também as primeiras mensagens.
    const inicioDoDia = new Date(`${diaLocal(agora)}T00:00:00-03:00`);
    const { data: mexidos } = await db.from("tab_agente_lead").select("contatado_em, perfil, motivo_equipe").eq("loja_id", lojaId).gte("atualizado_em", inicioDoDia.toISOString());
    const hoje = (mexidos || []).filter((l) => l.perfil?.retorno_em && !l.perfil.retorno_manual && new Date(l.perfil.retorno_em) >= inicioDoDia);
    if (hoje.length >= RETORNOS_POR_DIA) return 0;
    const ultimo = Math.max(0, ...hoje.map((l) => new Date(l.perfil.retorno_em).getTime()), ...(mexidos || []).map((l) => new Date(l.contatado_em || 0).getTime()));
    if (agora.getTime() - ultimo < config.auto_intervalo_min * 60_000) return 0;

    envios.sort((a, b) => situacaoRetorno(a.lead).quando - situacaoRetorno(b.lead).quando);
    for (const { lead, acao } of envios) {
      const { data: recusou } = await db.from("tab_captacao_bloqueio").select("telefone").in("telefone", variantesTelefone(lead.telefone)).limit(1);
      if (recusou?.length || await bloqueado(lojaId, lead.telefone)) { await pegar(lead, { estado: "encerrado", motivo_equipe: null, proxima_acao_em: null }); continue; }
      const conversa = await conversaDoLead(cfg.loja_id, lead);
      if (roboPausado(conversa, agora)) continue; // o Marco está conversando
      const { data: msgs } = await db.from("tab_whatsapp_mensagem").select("direcao, origem, texto, criado_em").eq("conversa_id", conversa.id)
        .order("criado_em", { ascending: false }).limit(40);
      const ultima = (msgs || []).find((m) => m.origem !== "sistema");
      if (ultima?.direcao === "entrada" && !ehRespostaAutomatica(ultima.texto)) {
        if (lead.motivo_equipe !== CLIENTE_ESPERANDO) await pegar(lead, { motivo_equipe: CLIENTE_ESPERANDO });
        continue;
      }
      // Alguém escreveu há menos de 2 dias, pela tela ou pelo celular: espera.
      if (ultima && agora.getTime() - new Date(ultima.criado_em).getTime() < 2 * 86400_000) continue;
      let texto = acao.texto;
      if (acao.comIA && escreverRetorno && config.sobre_produto) {
        texto = await escreverRetorno({ sobreProduto: config.sobre_produto, lead, n: acao.n, historico: transcrever((msgs || []).reverse()) })
          .catch((e) => { console.error("IA do retorno falhou:", e?.message); return null; }) || acao.texto;
      }
      if (!(await pegar(lead, { ...acao.campos, motivo_equipe: null }))) continue;
      try {
        await enviar(cfg, conversa, texto, "robo", null, { semReenvio: true });
        return 1;
      } catch (e) {
        console.error("retorno do funil falhou:", lead.id, e?.message);
        await gravarLead(lead.id, { motivo_equipe: FALHA_RETORNO }, agora);
        if ((mexidos || []).filter((l) => l.motivo_equipe === FALHA_RETORNO).length >= 2) {
          const { data: atual } = await db.from("tab_agente_config").select("config").eq("loja_id", lojaId).maybeSingle();
          await db.from("tab_agente_config").update({ config: { ...atual?.config, retorno_ativo: false, retorno_pausa_motivo: "3 envios falharam hoje. Confira a conexão do WhatsApp." } }).eq("loja_id", lojaId);
        }
        return 0;
      }
    }
    return 0;
  }

  async function iniciativas(cfg, config, agora) {
    if (config.numero_loja_id) return 0; // no funil, quem cuida é retornos()
    const base = () => db.from("tab_agente_lead").select("*").eq("loja_id", config.loja_id).lte("proxima_acao_em", agora.toISOString());
    const { data: conversando } = await base().neq("estado", "a_contatar").neq("estado", "para_contatar").order("proxima_acao_em").limit(20);
    const { data: novos } = await base().eq("estado", "a_contatar").neq("origem", "captacao").order("proxima_acao_em").limit(20);
    const vencidos = [...(conversando || []), ...(novos || [])];
    if (!vencidos.length) return 0;
    // 1º contato: teto por dia (e um por execução, para não disparar em rajada).
    const { count } = await db.from("tab_agente_lead").select("id", { count: "exact", head: true }).eq("loja_id", config.loja_id)
      .neq("origem", "whatsapp").neq("origem", "captacao").gte("apresentado_em", `${diaLocal(agora)}T00:00:00-03:00`);
    let podeApresentar = (count || 0) < config.limite_contato_dia;
    const livres = await ocupados(config.loja_id, agora);
    let enviados = 0;
    for (const lead of vencidos) {
      const acao = proximaAcao({ lead, config, ocupados: livres, agora });
      if (!acao || (acao.primeiroContato && !podeApresentar)) continue;
      const { data: travou } = await db.from("tab_agente_lead").update({ ...acao.campos, atualizado_em: agora.toISOString() })
        .eq("id", lead.id).eq("proxima_acao_em", lead.proxima_acao_em).select("id").maybeSingle();
      if (!travou || !acao.texto || (await bloqueado(config.loja_id, lead.telefone))) continue;
      const conversa = await conversaDoLead(cfg.loja_id, lead);
      if (roboPausado(conversa, agora)) continue; // alguém da equipe está conversando
      if (acao.primeiroContato) {
        podeApresentar = false;
        await marcarCrm(config.loja_id, lead.telefone, "apresentado", agora, { captado_em: agora.toISOString(), apresentado_em: agora.toISOString() });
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
        const config = await lerConfigAgente(lojaId);
        if (!config) continue;
        const { data: cfg } = await db.from("tab_whatsapp_config").select("*").eq("loja_id", config.numero_loja_id || lojaId).maybeSingle();
        // Dividindo o número, o funil não depende do botão do atendimento de pedidos.
        if (!cfg || cfg.status !== "conectado" || (!cfg.robo_ativo && !config.numero_loja_id)) continue;
        enviados += await lembretes(cfg, config, agora);
        enviados += await iniciativas(cfg, config, agora);
        enviados += await contatoFrio(cfg, config, agora);
        const retornou = await retornos(cfg, config, agora);
        enviados += retornou;
        if (!retornou) enviados += await contatoAutorizado(cfg, config, agora); // um envio por vez
      } catch (e) { console.error("agente de vendas falhou:", lojaId, e?.message); }
    }
    return { enviados };
  }

  return { configDe, numeroTemFunil, aoReceber, aoSair, rotina, donoDaConversa, escreveuParaLoja, entradaPeloLink, aoIniciar, iniciar, enviarLink };
}

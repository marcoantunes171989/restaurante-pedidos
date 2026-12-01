// ════════════════════════════════════════════════════════════
//  Edge Function: whatsapp-evolution
//  WhatsApp automático por loja (Evolution API) — robô, atendente com IA
//  e avisos de status do pedido.
//
//  Chamadores:
//    1) Evolution API (webhook)  → ?acao=webhook&i=<instância>&t=<token>
//       token = HMAC-SHA256(WHATSAPP_WEBHOOK_SECRET, instância); cada loja
//       tem o seu, sem guardar nada no banco.
//    2) Trigger de tab_pedidos (pg_net, migration 239) → header
//       x-webhook-secret (Vault 'whatsapp_webhook_secret').
//    3) Painel admin (JWT do usuário) → { acao: status|conectar|reiniciar|
//       desconectar|salvar|teste, loja_id, ... } — só quem pode gerir a loja.
//
//  Deploy (uma vez por ambiente):
//    supabase functions deploy whatsapp-evolution --no-verify-jwt
//    supabase secrets set EVOLUTION_URL=https://... EVOLUTION_API_KEY=... \
//      WHATSAPP_PREFIXO=hml|prod APP_ORIGEM=https://...
//    (segredo do webhook: Vault 'whatsapp_webhook_secret', lido via
//     whatsapp_segredo_webhook() — gerado no banco, nunca copiado.)
//    (ANTHROPIC_API_KEY: a mesma do copiloto-ia. SUPABASE_URL, SUPABASE_ANON_KEY
//     e SUPABASE_SERVICE_ROLE_KEY já vêm do runtime.)
// ════════════════════════════════════════════════════════════

import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import Anthropic from "npm:@anthropic-ai/sdk@1.14.0";
import {
  lerWebhook, roboPausado, pausaAte, detectarIntencao, linkCardapio,
  textoStatusPedidos, textoAvisoStatus, historicoAtual, acrescentarHistorico,
  nomeInstancia, lojaDaInstancia, normalizarTelefone, telefoneDoPedido, totalItens,
  previaMensagem, limparModelos, limparRespostasRapidas,
  statusNormalizado, pedidoDaMensagem, textoPedidoConfirmado,
  pedidoAguardandoPagamento, textoLembretePagamento,
} from "./robo.js";
import {
  nomeDitoNaMensagem, nomeComoResposta, nomeDeTratamento, linkRecente, contemLinkCardapio, formatarWhatsapp,
  tempoDigitando, boasVindasRobo, textoNomeRegistrado, textoNomeAlterado, textoCardapioRobo, textoAudioSemTranscricao,
  textoImagemRecebida, textoChamandoEquipe, textoNaoEntendiRobo, capitalizarNome,
} from "./humano.js";
import { transcreverAudio } from "./transcricao.js";
import {
  montarCardapioTexto, montarSystemPrompt, montarContextoTurno, conversarComIA,
  itensParaRpc, enderecoParaRpc, enderecoEmTexto,
} from "./ia.js";
import { criarEvolution, qrDaResposta, ErroEvolution } from "./evolution.js";

const env = (k: string) => Deno.env.get(k) || "";
const SUPABASE_URL = env("SUPABASE_URL");
const ANON_KEY = env("SUPABASE_ANON_KEY");
const SERVICE_ROLE_KEY = env("SUPABASE_SERVICE_ROLE_KEY");
let WEBHOOK_SECRET = env("WHATSAPP_WEBHOOK_SECRET");
const PREFIXO = env("WHATSAPP_PREFIXO") || "pp";
const APP_ORIGEM = env("APP_ORIGEM") || "https://pedidoprime.com.br";
const ANTHROPIC_API_KEY = env("ANTHROPIC_API_KEY");

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-webhook-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });
// Funções pub_* (as mesmas do cardápio digital) só têm EXECUTE para anon/authenticated.
const publico = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false } });

let evoCache: ReturnType<typeof criarEvolution> | null = null;
const evolution = () => (evoCache ||= criarEvolution({ url: env("EVOLUTION_URL"), apiKey: env("EVOLUTION_API_KEY") }));

// ── segurança ────────────────────────────────────────────────
// Segredo único no Vault ('whatsapp_webhook_secret', migration 239): o mesmo
// que o trigger usa. Env WHATSAPP_WEBHOOK_SECRET só como alternativa.
async function segredo() {
  if (!WEBHOOK_SECRET) {
    const { data } = await admin.rpc("whatsapp_segredo_webhook");
    WEBHOOK_SECRET = typeof data === "string" ? data : "";
  }
  if (!WEBHOOK_SECRET) throw new Error("Segredo do webhook não configurado no Vault (whatsapp_webhook_secret).");
  return WEBHOOK_SECRET;
}
async function hmac(texto: string) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(await segredo()), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(texto)));
  return Array.from(sig).map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 40);
}
function iguais(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
async function urlWebhook(instancia: string) {
  return `${SUPABASE_URL}/functions/v1/whatsapp-evolution?acao=webhook&i=${encodeURIComponent(instancia)}&t=${await hmac(instancia)}`;
}

// ── dados ────────────────────────────────────────────────────
async function lerConfig(lojaId: number) {
  const { data } = await admin.from("tab_whatsapp_config").select("*").eq("loja_id", lojaId).maybeSingle();
  return data;
}
async function gravarConfig(lojaId: number, campos: Record<string, unknown>) {
  const { data, error } = await admin.from("tab_whatsapp_config")
    .upsert({ loja_id: lojaId, instancia: nomeInstancia(PREFIXO, lojaId), ...campos, atualizado_em: new Date().toISOString() }, { onConflict: "loja_id" })
    .select("*").single();
  if (error) throw new Error(error.message);
  return data;
}
async function lerLoja(lojaId: number) {
  const { data } = await admin.from("tab_lojas").select("id, nome, prefixo, config_externo").eq("id", lojaId).maybeSingle();
  return data;
}
async function conversaDe(lojaId: number, jid: string, telefone: string, nome: string) {
  const { data, error } = await admin.from("tab_whatsapp_conversa")
    .upsert({ loja_id: lojaId, jid, ...(telefone ? { telefone } : {}), ...(nome ? { nome } : {}) }, { onConflict: "loja_id,jid", ignoreDuplicates: false })
    .select("*").single();
  if (error) throw new Error(error.message);
  return data;
}
async function registrarMensagem(m: Record<string, unknown>) {
  const { data, error } = await admin.from("tab_whatsapp_mensagem").insert(m).select("id").single();
  if (error) {
    if ((error as { code?: string }).code === "23505") return null; // já registrada (webhook repetido)
    throw new Error(error.message);
  }
  // Resumo da conversa para a caixa de entrada do atendimento (migration 243).
  if (m.conversa_id && m.origem !== "sistema") {
    const entrada = m.direcao === "entrada";
    let naoLidas: number | undefined;
    if (entrada) {
      const { data: c } = await admin.from("tab_whatsapp_conversa").select("nao_lidas").eq("id", m.conversa_id).maybeSingle();
      naoLidas = (Number(c?.nao_lidas) || 0) + 1;
    }
    await admin.from("tab_whatsapp_conversa").update({
      ultima_previa: previaMensagem(String(m.texto || "")), ultima_direcao: m.direcao, ultima_msg_em: new Date().toISOString(),
      ...(naoLidas != null ? { nao_lidas: naoLidas } : {}),
    }).eq("id", m.conversa_id);
  }
  return data;
}

async function enviar(cfg: { loja_id: number; instancia: string }, conversa: { id: number; jid: string; telefone?: string | null }, textoBruto: string, origem: string, pedidoId: string | null = null) {
  // Padrão WhatsApp (negrito com 1 asterisco, parágrafos curtos). O texto do atendente
  // humano sai exatamente como ele escreveu.
  const texto = origem === "atendente" ? String(textoBruto || "").trim() : formatarWhatsapp(textoBruto);
  const linha = await registrarMensagem({ loja_id: cfg.loja_id, conversa_id: conversa.id, direcao: "saida", origem, texto, pedido_id: pedidoId });
  const destino = conversa.jid.endsWith("@s.whatsapp.net") ? (conversa.telefone || conversa.jid) : conversa.jid;
  // "digitando…" proporcional ao tamanho (parece uma pessoa escrevendo); avisos e atendente saem mais rápido.
  const delay = origem === "ia" || origem === "robo" ? tempoDigitando(texto) : 1000;
  const r = await evolution().enviarTexto(cfg.instancia, destino, texto, { delay });
  const idEvo = r?.key?.id;
  if (linha?.id && idEvo) await admin.from("tab_whatsapp_mensagem").update({ evolution_id: idEvo }).eq("id", linha.id);
  if (contemLinkCardapio(texto)) {
    await admin.from("tab_whatsapp_conversa").update({ link_enviado_em: new Date().toISOString() }).eq("id", conversa.id);
  }
}

// Áudio do cliente → texto (só com serviço de transcrição configurado: OPENAI_API_KEY).
async function transcreverMensagem(instancia: string, messageId: string) {
  const chave = env("OPENAI_API_KEY");
  if (!chave || !messageId) return null;
  const midia = await evolution().baixarMidia(instancia, messageId).catch(() => null);
  return await transcreverAudio({ base64: midia?.base64, mimetype: midia?.mimetype, apiKey: chave, url: env("STT_URL") || undefined, modelo: env("STT_MODELO") || undefined });
}

// ── avisos de status (trigger) ───────────────────────────────
async function eventoPedido(body: { pedido_id?: string; loja_id?: number; status?: string }) {
  const lojaId = Number(body.loja_id);
  const pedidoId = String(body.pedido_id || "");
  // "recebido" (status atual de pedido novo) e "pendente" (antigo) são o mesmo aviso.
  const status = statusNormalizado(String(body.status || ""));
  if (!lojaId || !pedidoId || !status) return json({ ok: false, motivo: "payload" }, 400);
  const cfg = await lerConfig(lojaId);
  if (!cfg || cfg.status !== "conectado" || !cfg.avisos_ativos) return json({ ok: true, ignorado: "whatsapp desligado" });

  const { data: pedido } = await admin.from("tab_pedidos").select("*").eq("id", pedidoId).eq("loja_id", lojaId).maybeSingle();
  if (!pedido) return json({ ok: true, ignorado: "pedido" });
  const tel = normalizarTelefone(pedido.cliente_telefone);
  if (tel.length < 12) return json({ ok: true, ignorado: "telefone" });

  const loja = await lerLoja(lojaId);
  const texto = textoAvisoStatus({ status, pedido, loja, modelos: cfg.modelos });
  if (!texto) return json({ ok: true, ignorado: "status sem aviso" });

  const { error: dup } = await admin.from("tab_whatsapp_aviso_enviado").insert({ pedido_id: pedidoId, status, loja_id: lojaId });
  if (dup) return json({ ok: true, ignorado: "já avisado" });

  const conversa = await conversaDe(lojaId, `${tel}@s.whatsapp.net`, tel, pedido.cliente || "");
  await enviar(cfg, conversa, texto, "aviso", pedidoId);
  return json({ ok: true, enviado: true });
}

// ── webhook da Evolution ─────────────────────────────────────
async function webhookEvolution(req: Request, url: URL) {
  const instancia = url.searchParams.get("i") || "";
  const token = url.searchParams.get("t") || "";
  if (!instancia || !token || !iguais(token, await hmac(instancia))) return json({ ok: false }, 401);
  const lojaId = lojaDaInstancia(PREFIXO, instancia);
  if (!lojaId) return json({ ok: false }, 404);

  const body = await req.json().catch(() => null);
  const ev = lerWebhook(body);
  if (!ev || (ev.instancia && ev.instancia !== instancia)) return json({ ok: true, ignorado: true });
  const cfg = await lerConfig(lojaId);
  if (!cfg || cfg.instancia !== instancia) return json({ ok: true, ignorado: "sem config" });

  if (ev.tipo === "qrcode") {
    // QR novo gerado pela própria Evolution: o painel lê daqui (não chama /connect,
    // que recriaria a sessão no meio do pareamento).
    if (ev.base64 && cfg.status !== "conectado") {
      await gravarConfig(lojaId, { status: "aguardando_qr", qr_base64: ev.base64, qr_atualizado_em: new Date().toISOString() });
    }
    return json({ ok: true });
  }
  if (ev.tipo === "conexao") {
    if (ev.estado === "open") {
      await gravarConfig(lojaId, { status: "conectado", conectado_em: new Date().toISOString(), qr_base64: null, ...(ev.numero ? { numero_conectado: ev.numero } : {}) });
    } else if (ev.estado === "close") {
      await gravarConfig(lojaId, { status: "desconectado" });
    }
    // Pareamento: após ler o QR o WhatsApp manda "restart required" (515) — reinicia a sessão.
    if (Number(body?.data?.statusReason) === 515) await evolution().reiniciar(instancia).catch(() => null);
    return json({ ok: true });
  }
  if (ev.tipo !== "mensagem") return json({ ok: true });
  // Chat do próprio número ("Você"): anotações/aprovações internas, nunca cliente.
  if (ev.telefone && cfg.numero_conectado && ev.telefone === cfg.numero_conectado) return json({ ok: true, ignorado: "proprio numero" });

  const conversa = await conversaDe(lojaId, ev.jid, ev.telefone, ev.deMim ? "" : ev.nome);

  if (ev.deMim) {
    // Eco do que o sistema mandou (robô, IA, aviso ou atendente pelo painel) ou
    // alguém da equipe digitando no celular da loja? Eco = mesma mensagem de saída
    // dos últimos 2 min ainda sem id da Evolution (ou com este mesmo id).
    const doisMin = new Date(Date.now() - 120_000).toISOString();
    const { data: eco } = await admin.from("tab_whatsapp_mensagem").select("id, evolution_id")
      .eq("conversa_id", conversa.id).eq("direcao", "saida").eq("texto", ev.texto)
      .or(ev.id ? `evolution_id.is.null,evolution_id.eq.${ev.id.replace(/[^A-Za-z0-9_-]/g, "")}` : "evolution_id.is.null")
      .gte("criado_em", doisMin).order("id", { ascending: false }).limit(1).maybeSingle();
    if (eco) {
      if (!eco.evolution_id && ev.id) await admin.from("tab_whatsapp_mensagem").update({ evolution_id: ev.id }).eq("id", eco.id);
      return json({ ok: true, eco: true });
    }
    await registrarMensagem({ loja_id: lojaId, conversa_id: conversa.id, direcao: "saida", origem: "atendente", texto: ev.texto, evolution_id: ev.id || null });
    await admin.from("tab_whatsapp_conversa").update({ humano_ate: pausaAte(), ultima_msg_em: new Date().toISOString(), precisa_equipe: false }).eq("id", conversa.id);
    return json({ ok: true, atendente: true });
  }

  // Áudio: transcreve (se houver serviço de transcrição configurado) e segue como texto escrito.
  let texto = ev.texto;
  let audio = false;
  if (ev.semTexto && /audio|ptt/i.test(ev.midia || "")) {
    const transcrito = await transcreverMensagem(instancia, ev.id);
    if (transcrito) { texto = transcrito; audio = true; }
  }
  const semConteudo = !texto;

  const nova = await registrarMensagem({
    loja_id: lojaId, conversa_id: conversa.id, direcao: "entrada", origem: "cliente",
    texto: audio ? `🎤 ${texto}` : (texto || `[${ev.midia || "mídia"}]`), evolution_id: ev.id || null,
  });
  if (!nova) return json({ ok: true, repetido: true });

  const agora = new Date();
  const anterior = conversa.ultima_msg_em;
  const primeiraConversa = !anterior || conversa.criado_em === anterior;
  await admin.from("tab_whatsapp_conversa").update({ ultima_msg_em: agora.toISOString() }).eq("id", conversa.id);

  if (cfg.status !== "conectado") await gravarConfig(lojaId, { status: "conectado" });
  if (!cfg.robo_ativo || roboPausado(conversa, agora)) return json({ ok: true, silencioso: true });

  const loja = await lerLoja(lojaId);
  const link = linkCardapio(APP_ORIGEM, loja?.prefixo);
  const usarIA = Boolean(cfg.ia_ativa && ANTHROPIC_API_KEY);
  const telPedido = telefoneDoPedido(ev.telefone);
  const { data: cliente } = await admin.rpc("whatsapp_cliente_contexto", { p_loja_id: lojaId, p_telefone: ev.telefone || "" });
  let nome = nomeDeTratamento({ conversa, cliente });
  const origemNome = conversa.nome_preferido ? "preferido" : nome ? "cadastro" : null;
  const linkJaFoi = linkRecente(conversa, agora);

  // Como o cliente quer ser chamado: grava na conversa e, se ele ainda não tem cadastro, cria no CRM da loja.
  const salvarNome = async (n: string) => {
    nome = n;
    conversa.nome_preferido = n;
    await admin.from("tab_whatsapp_conversa").update({ nome_preferido: n }).eq("id", conversa.id);
    if (telPedido) await publico.rpc("pub_upsert_cliente", { p_loja_id: lojaId, p_nome: n, p_telefone: telPedido }).then(() => null, () => null);
  };
  const marcarEquipe = async (motivo: string) => {
    await admin.from("tab_whatsapp_conversa").update({ precisa_equipe: true, precisa_equipe_motivo: motivo.slice(0, 300), precisa_equipe_em: agora.toISOString() }).eq("id", conversa.id);
    await registrarMensagem({ loja_id: lojaId, conversa_id: conversa.id, direcao: "saida", origem: "sistema", texto: `⚠ Verificar com a equipe: ${motivo.slice(0, 200)}` });
  };

  // Nome dito a qualquer momento ("pode me chamar de Ju") — e, no robô sem IA, a resposta à pergunta do nome.
  const nomeDito = nomeDitoNaMensagem(texto)
    || (!usarIA && !nome && conversa.nome_perguntado_em ? nomeComoResposta(texto) : null);
  const nomeAntes = nome;
  if (nomeDito && nomeDito !== nome) await salvarNome(nomeDito);

  const intencao = detectarIntencao(texto);
  if (intencao === "atendente") {
    await admin.from("tab_whatsapp_conversa").update({ humano_ate: pausaAte(agora), precisa_equipe: true, precisa_equipe_motivo: "Cliente pediu para falar com uma pessoa", precisa_equipe_em: agora.toISOString() }).eq("id", conversa.id);
    await enviar(cfg, conversa, textoChamandoEquipe(nome), "robo");
    return json({ ok: true });
  }
  if (semConteudo) {
    const resposta = /audio|ptt/i.test(ev.midia || "") ? textoAudioSemTranscricao(nome)
      : /image|video|sticker/i.test(ev.midia || "") ? textoImagemRecebida(nome)
      : textoAudioSemTranscricao(nome);
    await enviar(cfg, conversa, resposta, "robo");
    return json({ ok: true });
  }

  // Resumo que o cardápio digital abre no WhatsApp do cliente ("*PEDIDO PED-123*"):
  // confirma o pedido com a situação atual em vez de mandar as boas-vindas de novo.
  const idDoResumo = pedidoDaMensagem(texto);
  if (idDoResumo) {
    const { data: ped } = await admin.from("tab_pedidos").select("id, status, cliente_telefone").eq("id", idDoResumo).eq("loja_id", lojaId).maybeSingle();
    if (ped) {
      // O aviso automático de "pedido recebido" costuma chegar segundos antes deste
      // resumo: não manda uma segunda confirmação quase igual.
      const { data: avisoRecente } = await admin.from("tab_whatsapp_aviso_enviado").select("enviado_em")
        .eq("pedido_id", ped.id).eq("status", "pendente").maybeSingle();
      if (avisoRecente && Date.now() - new Date(avisoRecente.enviado_em).getTime() < 5 * 60_000) {
        return json({ ok: true, pedido: ped.id, ignorado: "confirmação já enviada" });
      }
      await enviar(cfg, conversa, textoPedidoConfirmado({ pedido: ped, loja }), "robo", ped.id);
      return json({ ok: true, pedido: ped.id });
    }
  }

  // ── robô SEM IA (respostas prontas, humanizadas) ───────────
  if (!usarIA) {
    if (nomeDito && nomeDito !== nomeAntes) {
      const respondeuPergunta = Boolean(conversa.nome_perguntado_em) && !nomeAntes;
      await enviar(cfg, conversa, respondeuPergunta ? textoNomeRegistrado(nomeDito, { link, mostrarLink: !linkJaFoi }) : textoNomeAlterado(nomeDito), "robo");
      return json({ ok: true, nome: true });
    }
    if (intencao === "status") {
      const { data } = await publico.rpc("pub_acompanhar_pedidos", { p_loja_id: lojaId, p_telefone: telPedido, p_comanda: null });
      await enviar(cfg, conversa, `${nome ? `${nome}, ` : ""}${textoStatusPedidos(data).replace(/^\*Seus/, "aqui estão seus").replace(/^aqui/, nome ? "aqui" : "Aqui")}`, "robo");
      return json({ ok: true });
    }
    if (intencao === "cardapio") {
      await enviar(cfg, conversa, textoCardapioRobo({ nome, link }), "robo");
      return json({ ok: true });
    }
    const recente = anterior && agora.getTime() - new Date(anterior).getTime() < 30 * 60_000;
    if (intencao === "saudacao" || !recente || primeiraConversa) {
      const perguntarNome = !nome && !conversa.nome_perguntado_em;
      if (perguntarNome) await admin.from("tab_whatsapp_conversa").update({ nome_perguntado_em: agora.toISOString() }).eq("id", conversa.id);
      await enviar(cfg, conversa, boasVindasRobo({ loja, nome, link, mostrarLink: !linkJaFoi, perguntarNome, mensagem: cfg.mensagem_boas_vindas, agora }), "robo");
      return json({ ok: true });
    }
    if (/^(ok|okay|obrigad|valeu|vlw|blz|beleza|show|certo|perfeito|combinado|👍|🙏)/i.test(String(texto).trim())) {
      await enviar(cfg, conversa, `Por nada${nome ? `, ${nome}` : ""}! 😊 Qualquer coisa, é só me chamar.`, "robo");
      return json({ ok: true });
    }
    await marcarEquipe(`Mensagem sem resposta automática: "${String(texto).slice(0, 120)}"`);
    await enviar(cfg, conversa, textoNaoEntendiRobo({ nome }), "robo");
    return json({ ok: true });
  }

  // ── atendimento com IA ────────────────────────────────────
  const [prod, grp, opc, pedeEnd] = await Promise.all([
    publico.rpc("pub_produtos_publico", { p_loja_id: lojaId }),
    publico.rpc("pub_grupos_opcoes_publico", { p_loja_id: lojaId }),
    publico.rpc("pub_opcoes_publico", { p_loja_id: lojaId }),
    publico.rpc("pub_loja_pede_endereco_entrega", { p_loja_id: lojaId }),
  ]);
  const system = montarSystemPrompt({
    loja,
    link,
    pedeEnderecoCompleto: pedeEnd.data === true,
    cardapioTexto: montarCardapioTexto({ produtos: prod.data || [], grupos: grp.data || [], opcoes: opc.data || [] }),
  });
  const historico = historicoAtual(conversa, agora);
  const perguntarNome = !nome && !conversa.nome_perguntado_em;
  if (perguntarNome) await admin.from("tab_whatsapp_conversa").update({ nome_perguntado_em: agora.toISOString() }).eq("id", conversa.id);

  const acoes = {
    registrarPedido: async (inp: Record<string, any>) => {
      if (!cfg.pedido_pelo_chat) return { erro: `Pedidos pela conversa estão desativados nesta loja. Envie o link do cardápio: ${link}` };
      if (!telPedido) return { erro: "Não identifiquei o telefone deste WhatsApp. Peça para o cliente usar o cardápio: " + link };
      const itens = itensParaRpc(inp.itens);
      if (!itens.length) return { erro: "Nenhum item válido no pedido." };
      const entrega = inp.tipo_entrega === "entrega";
      const obsBase = String(inp.observacao_pedido || "").trim();
      const comum = {
        p_loja_id: lojaId, p_itens: itens, p_comanda: `EXT-${telPedido.slice(-6)}`,
        p_cliente: String(inp.nome_cliente || nome || ev.nome || "Cliente").slice(0, 80), p_telefone: telPedido,
        p_forma_pagamento_id: inp.forma_pagamento || null,
        p_troco_para: inp.forma_pagamento === "dinheiro" && Number(inp.troco_para) > 0 ? Number(inp.troco_para) : null,
      };
      let r;
      if (entrega && pedeEnd.data === true) {
        r = await publico.rpc("pub_criar_pedido_entrega", { ...comum, p_endereco: enderecoParaRpc(inp.endereco), p_observacao_pedido: obsBase ? `${obsBase} · via WhatsApp` : "Pedido via WhatsApp" });
      } else {
        const end = entrega ? enderecoEmTexto(inp.endereco) : "";
        const obs = [obsBase, end && `Entregar em: ${end}`, "Pedido via WhatsApp"].filter(Boolean).join(" · ").slice(0, 500);
        r = await publico.rpc("pub_criar_pedido_v2", { ...comum, p_canal: "externo", p_tipo_entrega: inp.tipo_entrega, p_observacao_pedido: obs });
      }
      if (r.error) return { erro: String(r.error.message || "Não foi possível registrar.").replace(/^PPV2:\s*/, "") };
      const pedidoId = String(r.data || "");
      // O próprio robô já confirma o pedido na conversa: não repetir o aviso "recebido".
      await admin.from("tab_whatsapp_aviso_enviado").insert({ pedido_id: pedidoId, status: "pendente", loja_id: lojaId });
      const { data: ped } = await admin.from("tab_pedidos").select("itens, status").eq("id", pedidoId).maybeSingle();
      return { pedidoId, total: totalItens(ped?.itens), status: ped?.status || "pendente", aviso: "O cliente vai receber os avisos de status por aqui automaticamente." };
    },
    consultarPedidos: async () => {
      const { data } = await publico.rpc("pub_acompanhar_pedidos", { p_loja_id: lojaId, p_telefone: telPedido, p_comanda: null });
      return (Array.isArray(data) ? data : []).slice(0, 5).map((p: any) => ({ id: p.id, status: p.status, pago: p.status_pagamento === "pago", criado_em: p.criado_em, itens: (p.itens || []).map((i: any) => `${i.quantity}x ${i.name}`) }));
    },
    chamarAtendente: async (inp: { motivo?: string }) => {
      await admin.from("tab_whatsapp_conversa").update({ humano_ate: pausaAte(agora) }).eq("id", conversa.id);
      await marcarEquipe(`Cliente pediu atendimento: ${String(inp?.motivo || "").slice(0, 200)}`);
      return { ok: true, instrucao: "Diga ao cliente, com carinho, que alguém da equipe vai continuar a conversa em instantes." };
    },
    definirNome: async (inp: { nome?: string }) => {
      const n = capitalizarNome(String(inp?.nome || "").trim().slice(0, 40));
      if (n.length < 2) return { erro: "Nome vazio." };
      await salvarNome(n);
      return { ok: true, nome: n, instrucao: `A partir de agora chame o cliente de ${n}.` };
    },
    encaminharEquipe: async (inp: { motivo?: string }) => {
      await marcarEquipe(String(inp?.motivo || "Dúvida do cliente"));
      return { ok: true, instrucao: "Diga ao cliente, com gentileza, que vai verificar com a equipe/setor responsável e retorna por aqui em breve." };
    },
  };

  let resultado;
  try {
    resultado = await conversarComIA({
      client: new Anthropic({ apiKey: ANTHROPIC_API_KEY }),
      system,
      historico,
      texto: audio ? `[áudio] ${texto}` : texto,
      contexto: [
        montarContextoTurno({
          agora, nomeCliente: ev.nome, telefone: telPedido, nomeTratamento: nome, origemNome, perguntarNome,
          cliente, primeiraConversa: primeiraConversa || historico.length === 0, linkEnviadoRecente: linkJaFoi, audio,
        }),
        nomeDito && nomeDito !== nomeAntes ? `O cliente acabou de dizer como quer ser chamado: ${nomeDito} (já registrado — confirme com naturalidade).` : "",
        primeiraConversa && cfg.mensagem_boas_vindas ? `Mensagem de boas-vindas definida pela loja (use a ideia, com suas palavras): ${String(cfg.mensagem_boas_vindas).slice(0, 300)}` : "",
      ].filter(Boolean).join("\n"),
      acoes,
    });
  } catch (e) {
    console.error("IA falhou:", (e as Error)?.message);
    // Sem IA no momento: cai para o robô simples, sem perder a gentileza.
    await enviar(cfg, conversa, boasVindasRobo({ loja, nome, link, mostrarLink: !linkJaFoi, perguntarNome: false, mensagem: cfg.mensagem_boas_vindas, agora }), "robo");
    return json({ ok: true, fallback: true });
  }

  const resposta = formatarWhatsapp(resultado.resposta);
  await enviar(cfg, conversa, resposta, "ia", resultado.pedidoId);
  const novoHistorico = resultado.pedidoId ? [] : acrescentarHistorico(historico, { role: "user", content: audio ? `[áudio] ${texto}` : texto }, { role: "assistant", content: resposta });
  await admin.from("tab_whatsapp_conversa").update({ historico: novoHistorico }).eq("id", conversa.id);
  return json({ ok: true, ia: true });
}

// ── lembrete de pagamento pendente ───────────────────────────
const LEMBRETE_PAGAMENTO_MIN = 15; // no máximo 1 lembrete a cada 15 min por pedido

async function lembrarPagamento(lojaId: number, pedidoId: string) {
  if (!pedidoId) return json({ error: "Pedido não informado." }, 400);
  const cfg = await lerConfig(lojaId);
  if (!cfg || cfg.status !== "conectado" || !cfg.avisos_ativos) return json({ ok: true, enviado: false, motivo: "whatsapp desligado" });
  const { data: pedido } = await admin.from("tab_pedidos").select("*").eq("id", pedidoId).eq("loja_id", lojaId).maybeSingle();
  if (!pedido) return json({ error: "Pedido não encontrado." }, 404);
  if (!pedidoAguardandoPagamento(pedido)) return json({ ok: true, enviado: false, motivo: "pedido já pago ou não é retirada/entrega" });
  const tel = normalizarTelefone(pedido.cliente_telefone);
  if (tel.length < 12) return json({ ok: true, enviado: false, motivo: "pedido sem telefone" });

  const { data: ultimo } = await admin.from("tab_whatsapp_aviso_enviado").select("enviado_em")
    .eq("pedido_id", pedidoId).eq("status", "pagamento_pendente").maybeSingle();
  if (ultimo && Date.now() - new Date(ultimo.enviado_em).getTime() < LEMBRETE_PAGAMENTO_MIN * 60_000) {
    return json({ ok: true, enviado: false, motivo: "lembrete enviado há pouco", jaAvisado: true });
  }
  await admin.from("tab_whatsapp_aviso_enviado")
    .upsert({ pedido_id: pedidoId, status: "pagamento_pendente", loja_id: lojaId, enviado_em: new Date().toISOString() }, { onConflict: "pedido_id,status" });

  const texto = textoLembretePagamento({ pedido, loja: await lerLoja(lojaId), modelos: cfg.modelos });
  const conversa = await conversaDe(lojaId, `${tel}@s.whatsapp.net`, tel, pedido.cliente || "");
  await enviar(cfg, conversa, texto, "aviso", pedidoId);
  return json({ ok: true, enviado: true });
}

// ── painel admin ─────────────────────────────────────────────
async function painel(req: Request, body: Record<string, any>) {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Não autenticado." }, 401);
  const { data: u } = await admin.auth.getUser(token);
  if (!u?.user) return json({ error: "Sessão inválida." }, 401);
  const lojaId = Number(body.loja_id);
  if (!lojaId) return json({ error: "Loja não informada." }, 400);
  const comoUsuario = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });

  // Lembrete de pagamento: disparado pela COZINHA ao tentar liberar um pedido
  // não pago — basta ser usuário da loja (ou super admin), não precisa ser gestor.
  if (body.acao === "lembrar_pagamento") {
    const [{ data: superAdmin }, { data: lojaDoUsuario }] = await Promise.all([
      comoUsuario.rpc("app_is_super"), comoUsuario.rpc("app_loja_id"),
    ]);
    if (superAdmin !== true && Number(lojaDoUsuario) !== lojaId) return json({ error: "Sem permissão nesta loja." }, 403);
    return await lembrarPagamento(lojaId, String(body.pedido_id || ""));
  }

  const { data: pode } = await comoUsuario.rpc("app_pp_gestor_da_loja", { p_loja_id: lojaId });
  if (pode !== true) return json({ error: "Sem permissão para configurar o WhatsApp desta loja." }, 403);

  const instancia = nomeInstancia(PREFIXO, lojaId);
  const evo = evolution();
  const publicoCfg = (c: any) => c && ({
    status: c.status, numero_conectado: c.numero_conectado, robo_ativo: c.robo_ativo, ia_ativa: c.ia_ativa,
    pedido_pelo_chat: c.pedido_pelo_chat, avisos_ativos: c.avisos_ativos, mensagem_boas_vindas: c.mensagem_boas_vindas || "",
    conectado_em: c.conectado_em, ia_disponivel: Boolean(ANTHROPIC_API_KEY),
    modelos: c.modelos || {}, respostas_rapidas: Array.isArray(c.respostas_rapidas) ? c.respostas_rapidas : [],
  });
  // Sessão nova + QR novo (instância travada em "connecting" depois de uma leitura que falhou).
  const novaSessao = async () => {
    await evo.sair(instancia).catch(() => null);
    const qr = qrDaResposta(await evo.conectar(instancia).catch(() => null));
    const cfg = await gravarConfig(lojaId, { status: "aguardando_qr", qr_gerado_em: new Date().toISOString(), ...(qr ? { qr_base64: qr, qr_atualizado_em: new Date().toISOString() } : {}) });
    return { cfg, qr: qr || cfg.qr_base64 || null };
  };
  const conversaDaLoja = async (id: unknown) => {
    const { data } = await admin.from("tab_whatsapp_conversa").select("*").eq("id", Number(id)).eq("loja_id", lojaId).maybeSingle();
    return data;
  };

  switch (body.acao) {
    case "status": {
      let cfg = await lerConfig(lojaId);
      if (!cfg) return json({ config: null, ia_disponivel: Boolean(ANTHROPIC_API_KEY) });
      try {
        // Só LÊ o estado: nunca chama /instance/connect aqui (recriaria a sessão no
        // meio do pareamento). O QR vem do webhook QRCODE_UPDATED (cfg.qr_base64).
        const estado = await evo.estado(instancia);
        if (estado === "open") {
          if (cfg.status !== "conectado" || !cfg.numero_conectado) {
            const inst = await evo.buscar(instancia).catch(() => null);
            cfg = await gravarConfig(lojaId, { status: "conectado", qr_base64: null, conectado_em: cfg.conectado_em || new Date().toISOString(), numero_conectado: normalizarTelefone(inst?.ownerJid || "") || cfg.numero_conectado });
          }
        } else if (cfg.status === "conectado") {
          cfg = await gravarConfig(lojaId, { status: "desconectado" });
        }
      } catch (e) {
        if (e instanceof ErroEvolution && e.status === 404) cfg = await gravarConfig(lojaId, { status: "desconectado" });
        else return json({ config: publicoCfg(cfg), qr: null, erro_servidor: (e as Error).message });
      }
      return json({ config: publicoCfg(cfg), qr: cfg.status === "aguardando_qr" ? cfg.qr_base64 || null : null });
    }
    case "conectar": {
      const wh = await urlWebhook(instancia);
      try {
        const criado = await evo.criarInstancia(instancia, wh);
        const qr = qrDaResposta(criado);
        const cfg = await gravarConfig(lojaId, { status: "aguardando_qr", qr_gerado_em: new Date().toISOString(), ...(qr ? { qr_base64: qr, qr_atualizado_em: new Date().toISOString() } : {}) });
        return json({ config: publicoCfg(cfg), qr: qr || cfg.qr_base64 || null });
      } catch (e) {
        if (!(e instanceof ErroEvolution) || (e.status !== 403 && e.status !== 409 && e.status !== 400)) throw e;
        // Instância já existe: reaproveita, garante o webhook; se não estiver aberta, sessão nova.
        await evo.definirWebhook(instancia, wh);
        const estado = await evo.estado(instancia).catch(() => "");
        if (estado === "open") return json({ config: publicoCfg(await gravarConfig(lojaId, { status: "conectado", qr_base64: null })), qr: null });
        const r = await novaSessao();
        return json({ config: publicoCfg(r.cfg), qr: r.qr });
      }
    }
    case "reiniciar": {
      // "Já li, mas não conectou": tenta retomar o pareamento; se a Evolution recusar,
      // começa uma sessão nova com outro QR.
      const ok = await evo.reiniciar(instancia).then(() => true).catch(() => false);
      if (ok) return json({ ok: true });
      const r = await novaSessao();
      return json({ ok: true, config: publicoCfg(r.cfg), qr: r.qr });
    }
    case "desconectar": {
      await evo.sair(instancia).catch(() => null);
      return json({ config: publicoCfg(await gravarConfig(lojaId, { status: "desconectado", numero_conectado: null, qr_base64: null })) });
    }
    case "salvar": {
      const c = body.config || {};
      const campos: Record<string, unknown> = {};
      for (const k of ["robo_ativo", "ia_ativa", "pedido_pelo_chat", "avisos_ativos"]) if (typeof c[k] === "boolean") campos[k] = c[k];
      if (typeof c.mensagem_boas_vindas === "string") campos.mensagem_boas_vindas = c.mensagem_boas_vindas.trim().slice(0, 500) || null;
      if (c.modelos && typeof c.modelos === "object") campos.modelos = limparModelos(c.modelos);
      if (Array.isArray(c.respostas_rapidas)) campos.respostas_rapidas = limparRespostasRapidas(c.respostas_rapidas);
      return json({ config: publicoCfg(await gravarConfig(lojaId, campos)) });
    }

    // ── Atendimento (caixa de entrada do Pedido Prime) ─────────
    case "enviar": {
      // Atendente responde pelo Pedido Prime: sai pelo WhatsApp da loja e o robô
      // fica em silêncio nessa conversa (o atendente assumiu).
      const cfg = await lerConfig(lojaId);
      if (!cfg || cfg.status !== "conectado") return json({ error: "O WhatsApp da loja não está conectado." }, 400);
      const texto = String(body.texto || "").trim().slice(0, 4000);
      if (!texto) return json({ error: "Escreva a mensagem." }, 400);
      let conversa = body.conversa_id ? await conversaDaLoja(body.conversa_id) : null;
      if (!conversa) {
        const tel = normalizarTelefone(body.numero);
        if (tel.length < 12) return json({ error: "Conversa não encontrada. Informe um número com DDD." }, 400);
        conversa = await conversaDe(lojaId, `${tel}@s.whatsapp.net`, tel, String(body.nome || "").slice(0, 80));
      }
      await enviar(cfg, conversa, texto, "atendente");
      await admin.from("tab_whatsapp_conversa").update({ humano_ate: pausaAte(), nao_lidas: 0, precisa_equipe: false }).eq("id", conversa.id);
      return json({ ok: true, conversa_id: conversa.id });
    }
    case "assumir":
    case "devolver": {
      const conversa = await conversaDaLoja(body.conversa_id);
      if (!conversa) return json({ error: "Conversa não encontrada." }, 404);
      const humano_ate = body.acao === "assumir" ? pausaAte(new Date(), 8 * 60) : null;
      await admin.from("tab_whatsapp_conversa").update({ humano_ate }).eq("id", conversa.id);
      return json({ ok: true, humano_ate });
    }
    case "marcar_lida": {
      const conversa = await conversaDaLoja(body.conversa_id);
      if (!conversa) return json({ error: "Conversa não encontrada." }, 404);
      await admin.from("tab_whatsapp_conversa").update({ nao_lidas: 0 }).eq("id", conversa.id);
      return json({ ok: true });
    }
    case "enviar_status": {
      // Reenvia ao cliente o aviso do status ATUAL do pedido (botão no atendimento).
      const cfg = await lerConfig(lojaId);
      if (!cfg || cfg.status !== "conectado") return json({ error: "O WhatsApp da loja não está conectado." }, 400);
      const { data: pedido } = await admin.from("tab_pedidos").select("*").eq("id", String(body.pedido_id || "")).eq("loja_id", lojaId).maybeSingle();
      if (!pedido) return json({ error: "Pedido não encontrado." }, 404);
      const tel = normalizarTelefone(pedido.cliente_telefone);
      if (tel.length < 12) return json({ error: "O pedido não tem telefone do cliente." }, 400);
      const texto = textoAvisoStatus({ status: pedido.status, pedido, loja: await lerLoja(lojaId), modelos: cfg.modelos });
      if (!texto) return json({ error: "Este status não tem mensagem automática (pedido de mesa)." }, 400);
      const conversa = await conversaDe(lojaId, `${tel}@s.whatsapp.net`, tel, pedido.cliente || "");
      await enviar(cfg, conversa, texto, "aviso", pedido.id);
      return json({ ok: true, conversa_id: conversa.id });
    }
    case "teste": {
      const cfg = await lerConfig(lojaId);
      if (!cfg || cfg.status !== "conectado") return json({ error: "Conecte o WhatsApp antes de testar." }, 400);
      const tel = normalizarTelefone(body.numero);
      if (tel.length < 12) return json({ error: "Informe um número com DDD." }, 400);
      const conversa = await conversaDe(lojaId, `${tel}@s.whatsapp.net`, tel, "");
      await enviar(cfg, conversa, "✅ Teste do WhatsApp automático do Pedido Prime: a conexão está funcionando.", "sistema");
      return json({ ok: true });
    }
    default:
      return json({ error: "Ação inválida." }, 400);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);
  const url = new URL(req.url);
  try {
    if (url.searchParams.get("acao") === "webhook") return await webhookEvolution(req, url);
    const secret = req.headers.get("x-webhook-secret");
    const body = await req.json().catch(() => ({}));
    if (secret) {
      const { data: ok } = await admin.rpc("whatsapp_validar_webhook", { p_secret: secret });
      if (ok !== true) return json({ ok: false }, 401);
      return await eventoPedido(body);
    }
    return await painel(req, body);
  } catch (e) {
    const status = e instanceof ErroEvolution && e.status >= 500 ? 503 : 500;
    console.error("whatsapp-evolution:", (e as Error)?.message);
    return json({ error: (e as Error)?.message || "Erro inesperado." }, status);
  }
});

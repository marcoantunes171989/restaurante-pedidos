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
  lerWebhook, roboPausado, pausaAte, detectarIntencao, linkCardapio, linkAcompanhamento,
  textoStatusPedidos, textoAvisoStatus, historicoAtual, acrescentarHistorico,
  nomeInstancia, lojaDaInstancia, normalizarTelefone, telefoneDoPedido, totalItens,
  novoCodigoLink, previaMensagem, limparModelos, limparRespostasRapidas,
  statusNormalizado, pedidoDaMensagem, textoPedidoConfirmado,
  pedidoAguardandoPagamento, textoLembretePagamento, rotuloPedido, categoriaMidia, ehMenuRobo,
} from "./robo.js";
import {
  nomeDitoNaMensagem, nomeComoResposta, nomeDeTratamento, linkRecente, contemLinkCardapio, formatarWhatsapp,
  tempoDigitando, ritmoDe, boasVindasRobo, textoNomeRegistrado, textoNomeAlterado, textoCardapioRobo, textoAudioSemTranscricao,
  textoImagemRecebida, textoChamandoEquipe, textoNaoEntendiRobo, capitalizarNome, situacaoLink,
  mesmoAssunto, juntarMensagensTurno,
} from "./humano.js";
import { transcreverAudio } from "./transcricao.js";
import {
  montarCardapioTexto, montarIndisponiveisHojeTexto, montarSystemPrompt, montarContextoTurno, conversarComIA,
  itensParaRpc, enderecoParaRpc, enderecoEmTexto, montarPromocoesTexto, clienteConfirmou, limparRespostaIA, MODELO_IA,
} from "./ia.js";
import { deveLembrar, textoLembrete, promptLembreteIA, minutosLembrete, LEMBRETE_OPCOES_MIN } from "./lembrete.js";
import { avaliarEntrega, regrasEntrega, textoRegrasEntrega } from "./entrega.js";
import { gerarPixCopiaECola, textoPix, normalizarChavePix } from "./pix.js";
import { criarAsaas, copiaEColaDoQr, lerWebhookAsaas, valorConfere, textoPagamentoConfirmado, ErroAsaas } from "./asaas.js";
import { criarEvolution, qrDaResposta, ErroEvolution } from "./evolution.js";
import { pedidoJuntavel, pedidosEmAberto, acharPedido, marcarIncluidos, contextoPedidosAbertos } from "./juntar.js";
import {
  juntarPreferencia, juntarTermo, textoMemoriaCliente, textoVocabulario, textoSugestoes,
  diferencaItens, mudancaFeitaPeloWhatsapp, textoPedidoAlterado,
} from "./memoria.js";
import { criarReunioes } from "./reuniao.js";
import { enderecoDaLocalizacao, enderecoEmLinha } from "./localizacao.js";
import { validarAnotacaoCrm, chaveTelefone, detectarOptOut, textoOptOut, textoOptIn } from "./crm.js";
import { validarPassivo } from "./passivo.js";
import { escolherModelo, motivoComResumo, ultimaFalaDoCliente } from "./roteamento.js";
import { estaAberto, textoForaHorario, avisoRecente } from "./horario.js";
import { validarNota, validarRemocaoNota, NOTAS_POR_CONVERSA_MAX } from "./nota.js";
import { lerNota, textoPesquisa, textoAgradecimento, textoAgradecimentoComentario, efeitoDaNota, podeEnviarPesquisa, validarPesquisa, EXPIRA_HORAS } from "./pesquisa.js";
import { textoApresentacao, classificarRespostaLead, efeitoDaResposta, textoInteresse, textoSemInteresse, textoDepois, textoDuvida } from "./captacao.js";
import { criarAgente } from "./agente.js";
import { lerRetornoIA, promptRetorno } from "./retornoFunil.js";
import { criarCampanhas } from "./campanha.js";
import { criarSefazAvisos } from "./sefazAviso.js";
import { criarFiscalAvisos } from "./fiscalAviso.js";
import { integracaoLiberada, registrarConsumo } from "./consumo.js";
import { promptDuvida, limparDuvida, promptConversa, lerConversaIA, variantesTelefone } from "./agenteVendas.js";
import { formasDoCelular, conversaDoCliente, pesquisasDoCliente } from "./celular.js";

const env = (k: string) => Deno.env.get(k) || "";
const SUPABASE_URL = env("SUPABASE_URL");
const ANON_KEY = env("SUPABASE_ANON_KEY");
const SERVICE_ROLE_KEY = env("SUPABASE_SERVICE_ROLE_KEY");
let WEBHOOK_SECRET = env("WHATSAPP_WEBHOOK_SECRET");
const PREFIXO = env("WHATSAPP_PREFIXO") || "pp";
const APP_ORIGEM = env("APP_ORIGEM") || "https://pedidoprime.com.br";
const ANTHROPIC_API_KEY = env("ANTHROPIC_API_KEY");
// Opcional: modelo menor para dúvidas simples (status, horário, taxa). Vazio = sempre o modelo principal.
const MODELO_IA_CONSULTA = env("WHATSAPP_IA_MODELO_CONSULTA") || "";
// Tempo de espera para juntar mensagens seguidas. Normalmente vem do ritmo da loja
// (migration 250); a variável de ambiente só serve para forçar um valor fixo.
const AGRUPAR_MS_FIXO = Number(env("WHATSAPP_AGRUPAR_MS")) || 0;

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

async function enviar(cfg: { loja_id: number; instancia: string; ritmo?: string | null }, conversa: { id: number; jid: string; telefone?: string | null }, textoBruto: string, origem: string, pedidoId: string | null = null, { cru = false, semReenvio = false } = {}) {
  // Padrão WhatsApp (negrito com 1 asterisco, parágrafos curtos). O texto do atendente
  // humano (e códigos como o Pix copia e cola) sai exatamente como veio.
  const texto = origem === "atendente" || cru ? String(textoBruto || "").trim() : formatarWhatsapp(textoBruto);
  const linha = await registrarMensagem({ loja_id: cfg.loja_id, conversa_id: conversa.id, direcao: "saida", origem, texto, pedido_id: pedidoId });
  const destino = conversa.jid.endsWith("@s.whatsapp.net") ? (conversa.telefone || conversa.jid) : conversa.jid;
  // "digitando…" proporcional ao tamanho (parece uma pessoa escrevendo); avisos e atendente saem mais rápido.
  const delay = (origem === "ia" || origem === "robo") && !cru ? tempoDigitando(texto, cfg.ritmo) : 1000;
  let r;
  try {
    r = await evolution().enviarTexto(cfg.instancia, destino, texto, { delay });
  } catch (e) {
    // WhatsApp/servidor fora do ar: marca para a recuperação reenviar (migration 253).
    if (linha?.id && !semReenvio) await admin.from("tab_whatsapp_mensagem").update({ envio_falhou_em: new Date().toISOString() }).eq("id", linha.id).then(() => null, () => null);
    throw e;
  }
  const idEvo = r?.key?.id;
  if (linha?.id && idEvo) await admin.from("tab_whatsapp_mensagem").update({ evolution_id: idEvo }).eq("id", linha.id);
  if (contemLinkCardapio(texto)) {
    await admin.from("tab_whatsapp_conversa").update({ link_enviado_em: new Date().toISOString() }).eq("id", conversa.id);
  }
}

// Áudio do cliente → texto. Serviço compatível com a API de transcrição da OpenAI:
// Whisper no servidor da loja (STT_URL + STT_API_KEY + STT_MODELO) ou a própria
// OpenAI (OPENAI_API_KEY). Sem chave, o robô pede para o cliente escrever.
async function transcreverMensagem(lojaId: number, instancia: string, ev: { id: string; midiaBase64?: string; mimetype?: string; bruta?: unknown }) {
  const chave = env("STT_API_KEY") || env("OPENAI_API_KEY");
  if (!chave || !ev?.id) return null;
  if (!(await integracaoLiberada(admin, lojaId, "transcricao"))) return null;
  const midia = ev.midiaBase64
    ? { base64: ev.midiaBase64, mimetype: ev.mimetype }
    : await evolution().baixarMidia(instancia, ev.id, ev.bruta || null).catch(() => null);
  const texto = await transcreverAudio({ base64: midia?.base64, mimetype: midia?.mimetype || ev.mimetype, apiKey: chave, url: env("STT_URL") || undefined, modelo: env("STT_MODELO") || undefined });
  await registrarConsumo(admin, { lojaId, servico: "transcricao", sucesso: Boolean(texto) });
  return texto;
}

// ── Pix (chave da loja ou Asaas) ─────────────────────────────
// Token do webhook do Asaas por loja: derivado do segredo (nada guardado).
const tokenAsaas = async (lojaId: number) => `ppwa_${await hmac(`asaas:${lojaId}`)}`;
const urlWebhookAsaas = (lojaId: number) => `${SUPABASE_URL}/functions/v1/whatsapp-evolution?acao=asaas&l=${lojaId}`;
async function asaasDaLoja(cfg: { loja_id: number; asaas_ambiente?: string | null }) {
  const { data: chave } = await admin.rpc("whatsapp_asaas_chave", { p_loja_id: cfg.loja_id });
  return criarAsaas({ apiKey: typeof chave === "string" ? chave : "", ambiente: cfg.asaas_ambiente || "sandbox" });
}

/**
 * Gera a cobrança Pix do pedido e manda na conversa (mensagem gentil + código
 * copia e cola separado). Asaas: QR na conta da loja, confirmação automática.
 * Chave: copia e cola com a chave da loja, equipe confere o comprovante.
 */
async function enviarCobrancaPix(cfg: any, conversa: any, loja: any, nome: string | null, pedidoId: string, valor: number, rotulo = pedidoId) {
  let codigo = "";
  if (cfg.pix_provedor === "asaas" && cfg.asaas_chave_pix) {
    try {
      const asaas = await asaasDaLoja(cfg);
      const qr = await asaas.criarQr({ chave: cfg.asaas_chave_pix, valor, descricao: `Pedido ${rotulo}`, referencia: `pp:${cfg.loja_id}:${pedidoId}` });
      codigo = copiaEColaDoQr(qr);
      if (codigo) {
        await admin.from("tab_whatsapp_cobranca").insert({ loja_id: cfg.loja_id, pedido_id: pedidoId, conversa_id: conversa.id, provedor: "asaas", qr_id: qr.id || null, valor, copia_cola: codigo });
      }
    } catch (e) {
      console.error("Asaas QR falhou:", (e as Error)?.message);
    }
  }
  if (!codigo && cfg.pix_chave && cfg.pix_tipo) {
    codigo = gerarPixCopiaECola({ chave: cfg.pix_chave, tipo: cfg.pix_tipo, nome: cfg.pix_nome || loja?.nome, cidade: cfg.pix_cidade, valor, txid: `PP${pedidoId}` });
    if (codigo) await admin.from("tab_whatsapp_cobranca").insert({ loja_id: cfg.loja_id, pedido_id: pedidoId, conversa_id: conversa.id, provedor: "chave", valor, copia_cola: codigo });
  }
  if (!codigo) return false;
  await enviar(cfg, conversa, textoPix({ nome, valor, pedido: rotulo, automatico: cfg.pix_provedor === "asaas" }), "robo", pedidoId);
  await enviar(cfg, conversa, codigo, "robo", pedidoId, { cru: true });
  return true;
}

// Webhook do Asaas: pagamento recebido → confirma na conversa com o comprovante.
async function webhookAsaas(req: Request, url: URL) {
  const lojaId = Number(url.searchParams.get("l"));
  if (!lojaId) return json({ ok: false }, 400);
  const recebido = req.headers.get("asaas-access-token") || "";
  if (!recebido || !iguais(recebido, await tokenAsaas(lojaId))) return json({ ok: false }, 401);
  const ev = lerWebhookAsaas(await req.json().catch(() => null));
  if (!ev || ev.tipo !== "PIX") return json({ ok: true, ignorado: true }); // 200: o Asaas não reenvia
  const cfg = await lerConfig(lojaId);
  if (!cfg) return json({ ok: true, ignorado: "sem config" });

  // Já processado (o Asaas entrega "ao menos uma vez")?
  const { data: ja } = await admin.from("tab_whatsapp_cobranca").select("id").eq("pagamento_id", ev.pagamentoId).maybeSingle();
  if (ja) return json({ ok: true, repetido: true });

  // pixQrCodeId pode não vir no corpo: confere no próprio Asaas (fonte da verdade).
  let { qrId, comprovante, valor } = ev;
  try {
    const p = await (await asaasDaLoja(cfg)).pagamento(ev.pagamentoId);
    qrId = p?.pixQrCodeId || qrId;
    comprovante = p?.transactionReceiptUrl || comprovante;
    valor = Number(p?.value) || valor;
    if (!["RECEIVED", "CONFIRMED"].includes(String(p?.status || ""))) return json({ ok: true, ignorado: "status" });
  } catch (e) {
    console.error("Asaas pagamento:", (e as Error)?.message);
    return json({ ok: false }, 503); // o Asaas tenta de novo
  }
  if (!qrId) return json({ ok: true, ignorado: "pix sem QR do Pedido Prime" });
  const { data: cob } = await admin.from("tab_whatsapp_cobranca").select("*").eq("loja_id", lojaId).eq("qr_id", qrId).maybeSingle();
  if (!cob) return json({ ok: true, ignorado: "QR desconhecido" });
  if (cob.status === "pago") return json({ ok: true, repetido: true });

  const confere = valorConfere(valor, cob.valor);
  await admin.from("tab_whatsapp_cobranca").update({
    status: confere ? "pago" : "divergente", pagamento_id: ev.pagamentoId, valor_pago: valor, comprovante_url: comprovante, pago_em: new Date().toISOString(),
  }).eq("id", cob.id);

  const { data: conversa } = cob.conversa_id ? await admin.from("tab_whatsapp_conversa").select("*").eq("id", cob.conversa_id).maybeSingle() : { data: null };
  if (!conversa) return json({ ok: true, pago: confere });
  const brl = (n: number) => Number(n).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  // A equipe dá a baixa no caixa (o registro financeiro exige operador e caixa aberto).
  await admin.from("tab_whatsapp_conversa").update({
    precisa_equipe: true, precisa_equipe_em: new Date().toISOString(),
    precisa_equipe_motivo: confere ? `Pix confirmado pelo Asaas: ${brl(valor)} do pedido ${cob.pedido_id} — dar baixa no caixa` : `Pix com valor diferente: recebido ${brl(valor)}, esperado ${brl(cob.valor)} (pedido ${cob.pedido_id})`,
  }).eq("id", conversa.id);
  await registrarMensagem({ loja_id: lojaId, conversa_id: conversa.id, direcao: "saida", origem: "sistema", texto: confere ? `💠 Pix confirmado pelo Asaas (${brl(valor)}) — pedido ${cob.pedido_id}` : `⚠ Pix com valor diferente — conferir pedido ${cob.pedido_id}` });
  if (cfg.status === "conectado") {
    const nome = conversa.nome_preferido || null;
    const { data: ped } = await admin.from("tab_pedidos").select("*").eq("id", cob.pedido_id).maybeSingle();
    const rotulo = rotuloPedido(ped || { id: cob.pedido_id });
    const texto = confere
      ? textoPagamentoConfirmado({ nome, valor, pedido: rotulo, comprovante })
      : `Recebemos um Pix de ${brl(valor)}${nome ? `, ${nome}` : ""} 🙏\n\nO valor ficou diferente do pedido *${rotulo}* (${brl(cob.valor)}). Nossa equipe já vai verificar e te retorna por aqui.`;
    await enviar(cfg, conversa, texto, "robo", cob.pedido_id);
  }
  return json({ ok: true, pago: confere });
}

// "Não contatar" do CRM, com e sem o 9: o WhatsApp de vários DDDs chega sem ele.
async function naoContatar(lojaId: number, telefone: string) {
  const { data } = await admin.from("tab_whatsapp_crm_contato").select("telefone").eq("loja_id", lojaId)
    .in("telefone", variantesTelefone(telefone)).eq("nao_contatar", true).limit(1);
  return Boolean(data?.length);
}

// ── avisos de status (trigger) ───────────────────────────────
async function eventoPedido(body: { pedido_id?: string; loja_id?: number; status?: string }) {
  const lojaId = Number(body.loja_id);
  const pedidoId = String(body.pedido_id || "");
  // "recebido" (status atual de pedido novo) e "pendente" (antigo) são o mesmo aviso.
  const status = statusNormalizado(String(body.status || ""));
  if (!lojaId || !pedidoId || !status) return json({ ok: false, motivo: "payload" }, 400);
  const cfg = await lerConfig(lojaId);
  if (!cfg || (cfg.status !== "conectado" && !cfg.numero_conectado) || !cfg.avisos_ativos) return json({ ok: true, ignorado: "whatsapp desligado" });

  const { data: pedido } = await admin.from("tab_pedidos").select("*").eq("id", pedidoId).eq("loja_id", lojaId).maybeSingle();
  if (!pedido) return json({ ok: true, ignorado: "pedido" });
  const tel = normalizarTelefone(pedido.cliente_telefone);
  if (tel.length < 12) return json({ ok: true, ignorado: "telefone" });

  const loja = await lerLoja(lojaId);
  // Despacho (migration 309): a mensagem leva o link do mapa do entregador.
  let link = "";
  if (status === "saiu_entrega") {
    const { data: token } = await admin.rpc("app_token_acompanhamento", { p_pedido_id: pedidoId });
    link = linkAcompanhamento(APP_ORIGEM, pedidoId, token);
  }
  const texto = textoAvisoStatus({ status, pedido, loja, modelos: cfg.modelos, link });
  if (!texto) return json({ ok: true, ignorado: "status sem aviso" });

  const { error: dup } = await admin.from("tab_whatsapp_aviso_enviado").insert({ pedido_id: pedidoId, status, loja_id: lojaId });
  if (dup) return json({ ok: true, ignorado: "já avisado" });

  const conversa = await conversaDoCliente({ db: admin, conversaDe, lojaId, telefone: tel, nome: pedido.cliente || "" });
  await enviar(cfg, conversa, texto, "aviso", pedidoId);
  // Pesquisa de satisfação (migration 314): pedido entregue → agenda UMA pesquisa para daqui a N minutos.
  if (status === "entregue" && cfg.pesquisa_ativa === true) {
    const chave = chaveTelefone(tel);
    if (chave) {
      await admin.from("tab_whatsapp_pesquisa").upsert({
        loja_id: lojaId, pedido_id: pedidoId, conversa_id: conversa.id, telefone: chave, cliente: pedido.cliente || null,
        enviar_em: new Date(Date.now() + (Number(cfg.pesquisa_atraso_min) || 30) * 60_000).toISOString(),
      }, { onConflict: "loja_id,pedido_id", ignoreDuplicates: true });
    }
  }
  return json({ ok: true, enviado: true });
}

// ── pesquisa de satisfação (cron a cada minuto, migration 314) ─────
async function pesquisasSatisfacao() {
  const agora = new Date();
  await admin.from("tab_whatsapp_pesquisa").update({ status: "expirada" }).eq("status", "enviada")
    .lte("enviada_em", new Date(agora.getTime() - EXPIRA_HORAS * 3600_000).toISOString());
  const { data: vencidas } = await admin.from("tab_whatsapp_pesquisa").select("*").eq("status", "agendada")
    .lte("enviar_em", agora.toISOString()).order("enviar_em").limit(30);
  let enviadas = 0;
  for (const p of vencidas || []) {
    try {
      const cfg = await lerConfig(p.loja_id);
      if (!cfg || cfg.status !== "conectado" || cfg.pesquisa_ativa !== true) continue; // espera ligar/conectar
      const dec = podeEnviarPesquisa({ naoContatar: await naoContatar(p.loja_id, p.telefone), aberto: cfg.horario_ativo !== true || estaAberto(cfg.horario_semana, agora) });
      if (!dec.enviar) {
        if (dec.acao === "cancelar") await admin.from("tab_whatsapp_pesquisa").update({ status: "cancelada" }).eq("id", p.id).eq("status", "agendada");
        continue;
      }
      let conversa = p.conversa_id ? (await admin.from("tab_whatsapp_conversa").select("*").eq("id", p.conversa_id).maybeSingle()).data : null;
      if (!conversa) conversa = await conversaDoCliente({ db: admin, conversaDe, lojaId: p.loja_id, telefone: `55${p.telefone}`, nome: p.cliente || "" });
      if (roboPausado(conversa, agora)) continue; // atendente conversando: tenta de novo no próximo minuto
      // Trava atômica: duas execuções do cron nunca mandam duas pesquisas.
      const { data: travou } = await admin.from("tab_whatsapp_pesquisa").update({ status: "enviada", enviada_em: agora.toISOString(), conversa_id: conversa.id })
        .eq("id", p.id).eq("status", "agendada").select("id").maybeSingle();
      if (!travou) continue;
      const { data: pedido } = await admin.from("tab_pedidos").select("id, numero").eq("id", p.pedido_id).eq("loja_id", p.loja_id).maybeSingle();
      const loja = await lerLoja(p.loja_id);
      const nome = nomeDeTratamento({ conversa }) || (p.cliente ? capitalizarNome(String(p.cliente).split(/\s+/)[0]) : null);
      await enviar(cfg, conversa, textoPesquisa({ nome, pedido: rotuloPedido(pedido || { id: p.pedido_id }), loja: loja?.nome, modelo: cfg.pesquisa_mensagem }), "robo", p.pedido_id);
      enviadas += 1;
    } catch (e) { console.error("pesquisa falhou", p.id, e); }
  }
  return json({ ok: true, enviadas });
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
  return await processarEvento(lojaId, instancia, cfg, ev);
}

// ── agente de vendas (migration 334) ─────────────────────────
// Dúvida do possível cliente: a IA só usa o texto "sobre o produto" escrito no painel.
async function responderDuvida(texto: string, sobreProduto: string) {
  if (!ANTHROPIC_API_KEY) return null;
  const r = await new Anthropic({ apiKey: ANTHROPIC_API_KEY }).beta.messages.create({
    model: MODELO_IA, max_tokens: 4000, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
    output_config: { effort: "low" }, system: promptDuvida(sobreProduto),
    messages: [{ role: "user", content: String(texto).slice(0, 600) }],
  });
  await registrarConsumo(admin, { servico: "ia_whatsapp", operacao: "agente_vendas", modelo: r.model || MODELO_IA, usage: r.usage });
  if (r.stop_reason !== "end_turn") return null;
  return limparDuvida((r.content || []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n"));
}
// Conversa do funil: a IA escreve e anota; as decisões que têm efeito ficam em agenteVendas.js.
async function conversarVenda({ sobreProduto, lead, historico, texto }: { sobreProduto: string; lead: any; historico: string; texto: string }) {
  if (!ANTHROPIC_API_KEY) return null;
  const r = await new Anthropic({ apiKey: ANTHROPIC_API_KEY }).beta.messages.create({
    model: MODELO_IA, max_tokens: 4000, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
    output_config: { effort: "low" }, system: promptConversa(sobreProduto, lead),
    messages: [{ role: "user", content: `<conversa>\n${historico}\n</conversa>\n<mensagem_do_cliente>\n${String(texto).slice(0, 1500)}\n</mensagem_do_cliente>` }],
  });
  await registrarConsumo(admin, { servico: "ia_whatsapp", operacao: "agente_vendas", modelo: r.model || MODELO_IA, usage: r.usage });
  if (r.stop_reason !== "end_turn") return null;
  return lerConversaIA((r.content || []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n"));
}
// Retorno a quem já conversou e parou de responder: a IA escreve a partir da conversa; se falhar, sai o texto fixo.
async function escreverRetorno({ sobreProduto, lead, n, historico }: { sobreProduto: string; lead: any; n: number; historico: string }) {
  if (!ANTHROPIC_API_KEY) return null;
  const r = await new Anthropic({ apiKey: ANTHROPIC_API_KEY }).beta.messages.create({
    model: MODELO_IA, max_tokens: 4000, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
    output_config: { effort: "low" }, system: promptRetorno(sobreProduto, lead, n),
    messages: [{ role: "user", content: `<conversa>\n${historico}\n</conversa>` }],
  });
  await registrarConsumo(admin, { servico: "ia_whatsapp", operacao: "agente_vendas", modelo: r.model || MODELO_IA, usage: r.usage });
  if (r.stop_reason !== "end_turn") return null;
  return lerRetornoIA((r.content || []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n"));
}
// Reunião no Google Meet pela agenda de quem apresenta. Sem os dois segredos, o funil funciona sem link automático.
const reunioes = criarReunioes({ url: Deno.env.get("GOOGLE_REUNIAO_URL") || "", chave: Deno.env.get("GOOGLE_REUNIAO_CHAVE") || "" });
const agente = criarAgente({ reunioes, db: admin, enviar, conversaDe, registrarMensagem, responderDuvida, conversar: conversarVenda, escreverRetorno, pausaAte, roboPausado });
// Campanha do CRM (migration 336): fila com limites, um envio por vez.
const campanhas = criarCampanhas({ db: admin, enviar, conversaDe, roboPausado, liberada: (lojaId: number) => integracaoLiberada(admin, lojaId, "campanha") });

// Aviso de SEFAZ fora do ar para os números da loja (migration 349): lê o Monitor SEFAZ (339).
const sefazAvisos = criarSefazAvisos({
  db: admin, enviar, conversaDe,
  ufDaLoja: async (lojaId: number) => String(((await admin.rpc("app_fiscal_loja_servidor", { p_loja_id: lojaId })).data as any)?.emitente?.uf || "").toUpperCase(),
});

// Aviso de mudança fiscal aprovada (migration 388): mesmos números do aviso de SEFAZ. O e-mail usa os segredos da função email-lead.
const RESEND = { chave: Deno.env.get("RESEND_API_KEY") || "", remetente: Deno.env.get("EMAIL_REMETENTE") || "" };
const fiscalAvisos = criarFiscalAvisos({
  db: admin,
  emitenteDaLoja: async (lojaId: number) => {
    // deno-lint-ignore no-explicit-any
    const e = ((await admin.rpc("app_fiscal_loja_servidor", { p_loja_id: lojaId })).data as any)?.emitente;
    return e ? { crt: e.crt, uf: String(e.uf || "").toUpperCase(), nfce: e.nfce_habilitada === true, nfe: e.nfe_habilitada === true } : null;
  },
  enviarWhatsapp: async (lojaId: number, telefones: string[], texto: string) => {
    const { data: cfg } = await admin.from("tab_whatsapp_config").select("*").eq("loja_id", lojaId).maybeSingle();
    if (!cfg || cfg.status !== "conectado") return false;
    let algum = false;
    for (const tel of telefones) {
      try {
        const conversa = await conversaDe(lojaId, `55${tel}@s.whatsapp.net`, `55${tel}`, "Aviso fiscal");
        await enviar(cfg, conversa, texto, "sistema", null, { cru: true, semReenvio: true });
        algum = true;
      } catch { /* tenta o próximo número */ }
    }
    return algum;
  },
  enviarEmail: RESEND.chave && RESEND.remetente ? async (para: string[], assunto: string, texto: string) => {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST", headers: { Authorization: `Bearer ${RESEND.chave}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: RESEND.remetente, to: para, subject: assunto.slice(0, 200), text: texto }),
    });
    return r.ok;
  } : null,
});

// Opções da recuperação (migration 253): mensagem que chegou atrasada (servidor,
// internet ou WhatsApp fora do ar), só registrar (não é a última do cliente) ou
// mensagem já registrada que ficou sem resposta.
type OpcoesEvento = { recuperacao?: boolean; soRegistrar?: boolean; existente?: { id: number; texto: string } | null };

// Mensagens seguidas ("Oi" + "quero conhecer"): espera um instante e junta. null = quem responde é a mais nova.
// deno-lint-ignore no-explicit-any
async function juntarSeguidas(conversa: any, novaId: number, texto: string, cfg: any, agora: Date, opts: OpcoesEvento): Promise<string | null> {
  if (opts.recuperacao) return texto;
  await new Promise((r) => setTimeout(r, AGRUPAR_MS_FIXO || ritmoDe(cfg.ritmo).agruparMs));
  const { data: maisNova } = await admin.from("tab_whatsapp_mensagem").select("id")
    .eq("conversa_id", conversa.id).eq("direcao", "entrada").gt("id", novaId).limit(1).maybeSingle();
  if (maisNova) return null;
  const { data: ultimaSaida } = await admin.from("tab_whatsapp_mensagem").select("id")
    .eq("conversa_id", conversa.id).eq("direcao", "saida").lt("id", novaId).order("id", { ascending: false }).limit(1).maybeSingle();
  const { data: antes } = await admin.from("tab_whatsapp_mensagem").select("texto")
    .eq("conversa_id", conversa.id).eq("direcao", "entrada").lt("id", novaId).gt("id", ultimaSaida?.id || 0)
    .gte("criado_em", new Date(agora.getTime() - 5 * 60_000).toISOString()).order("id");
  const partes = (antes || []).map((m: { texto: string }) => String(m.texto || "").replace(/^🎤 /, "")).filter((x: string) => x && !/^\[.*\]$/.test(x));
  return [...partes, texto].join("\n");
}


// Processa um evento da Evolution: webhook ao vivo OU mensagem recuperada.
// deno-lint-ignore no-explicit-any
async function processarEvento(lojaId: number, instancia: string, cfg: any, ev: any, opts: OpcoesEvento = {}) {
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
    if (ev.motivo === 515) await evolution().reiniciar(instancia).catch(() => null);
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
    // 1ª mensagem do Marco para alguém do funil de vendas: o robô continua dali, então não pausa.
    if (await agente.aoIniciar({ lojaId, telefone: chaveTelefone(ev.telefone || conversa.telefone), jid: ev.jid, texto: ev.texto })) {
      await admin.from("tab_whatsapp_conversa").update({ humano_ate: null, ultima_msg_em: new Date().toISOString(), precisa_equipe: false }).eq("id", conversa.id);
      return json({ ok: true, funil: "contatado" });
    }
    await admin.from("tab_whatsapp_conversa").update({ humano_ate: pausaAte(), ultima_msg_em: new Date().toISOString(), precisa_equipe: false }).eq("id", conversa.id);
    return json({ ok: true, atendente: true });
  }

  // Áudio: transcreve (se houver serviço de transcrição configurado) e segue como texto escrito.
  const textoExistente = String(opts.existente?.texto || "");
  let texto = opts.existente ? textoExistente.replace(/^🎤 /, "").replace(/^\[.*\]$|^📍 Localização compartilhada$/, "") : ev.texto;
  let audio = Boolean(opts.existente && /^🎤 /.test(textoExistente));
  if (!opts.existente && ev.semTexto && /audio|ptt/i.test(ev.midia || "")) {
    const transcrito = await transcreverMensagem(lojaId, instancia, ev);
    if (transcrito) { texto = transcrito; audio = true; }
  }
  // Localização: vira endereço aproximado (OpenStreetMap) para conferir a entrega —
  // nunca mais "não consegui ouvir o áudio".
  let enderecoLocal: Awaited<ReturnType<typeof enderecoDaLocalizacao>> = null;
  if (ev.localizacao && !opts.existente) {
    enderecoLocal = await enderecoDaLocalizacao(ev.localizacao);
    if (!texto) {
      const linhaEnd = enderecoLocal ? enderecoEmLinha(enderecoLocal) : String(ev.localizacao.endereco || ev.localizacao.nome || "");
      texto = `📍 Localização enviada${linhaEnd ? `: ${linhaEnd}` : ""}`;
    }
  }
  // Reação, enquete, mensagem interativa/de sistema: não pede resposta (nem é registrada).
  if (!texto && !opts.existente && categoriaMidia(ev.midia) === "ignorar") return json({ ok: true, ignorado: "tipo sem conteúdo" });
  const semConteudo = !texto;

  const nova = opts.existente ? { id: opts.existente.id } : await registrarMensagem({
    loja_id: lojaId, conversa_id: conversa.id, direcao: "entrada", origem: "cliente",
    texto: audio ? `🎤 ${texto}` : (texto || (ev.localizacao ? "📍 Localização compartilhada" : `[${ev.midia || "mídia"}]`)), evolution_id: ev.id || null,
  });
  if (!nova) return json({ ok: true, repetido: true });
  // Localização compartilhada pelo cliente (migration 251): só é guardada se o
  // super admin liberou a exibição para esta loja (LGPD — minimização).
  if (ev.localizacao && cfg.exibir_origem_cliente === true) {
    await admin.from("tab_whatsapp_conversa").update({ localizacao: { ...ev.localizacao, em: new Date().toISOString() } }).eq("id", conversa.id);
  }

  const agora = new Date();
  const anterior = conversa.ultima_msg_em;
  let primeiraConversa = !anterior || conversa.criado_em === anterior;
  if (!opts.existente) await admin.from("tab_whatsapp_conversa").update({ ultima_msg_em: agora.toISOString() }).eq("id", conversa.id);
  // Cliente voltou a falar: libera um novo lembrete de inatividade numa próxima pausa
  // (migration 252; separado do update acima para não quebrar sem a coluna).
  if (conversa.lembrete_enviado_em) await admin.from("tab_whatsapp_conversa").update({ lembrete_enviado_em: null }).eq("id", conversa.id);
  // CRM passivo (migration 312): cliente voltou a falar numa conversa resolvida → reabre.
  if (conversa.status_atendimento === "resolvida") {
    await admin.from("tab_whatsapp_conversa").update({ status_atendimento: "aberta", resolvida_em: null }).eq("id", conversa.id);
    conversa.status_atendimento = "aberta";
  }

  if (cfg.status !== "conectado") await gravarConfig(lojaId, { status: "conectado" });
  if (opts.soRegistrar) return json({ ok: true, registrado: true });

  // CRM: o cliente pediu para não receber mais contato ("PARAR") ou voltou a querer ("VOLTAR").
  // Vale mesmo com atendente humano na conversa; a confirmação só sai se o robô estiver livre.
  const pedidoOptOut = !opts.recuperacao && texto ? detectarOptOut(texto) : null;

  // FUNIL NO MESMO NÚMERO: quem o Marco iniciou no funil fala só com o agente de vendas; o robô da loja
  // não responde a essa pessoa. Todos os outros seguem o atendimento normal, abaixo.
  // Funil e atendimento têm botões independentes. Na demonstração liberada, o robô de pedidos atende essa
  // pessoa mesmo com o atendimento desligado ou pausado.
  let contatoDoFunil = await agente.donoDaConversa({ lojaId, telefone: chaveTelefone(ev.telefone || conversa.telefone), jid: ev.jid });
  // A mesma pessoa pode ser do funil e cliente da loja: se o assunto é pedido, quem responde é o atendimento da loja
  // (com as regras dele: robô ligado e sem atendente na conversa).
  if (contatoDoFunil && !contatoDoFunil.demo && cfg.robo_ativo && texto && pedidoOptOut !== "parar") {
    const [ultimoPedido] = await pedidosDoCliente(lojaId, telefoneDoPedido(ev.telefone || conversa.telefone) || "").catch(() => []);
    if (await agente.escreveuParaLoja({ lead: contatoDoFunil.lead, texto, pedidoEm: ultimoPedido?.criado_em || null, agora })) contatoDoFunil = null;
  }
  // Link ou QR Code de vendas: quem escreveu a frase do link entra no funil e não cai no atendimento de pedidos.
  if (!contatoDoFunil && texto && !pedidoOptOut && !opts.recuperacao) {
    const porLink = await agente.entradaPeloLink({ lojaId, telefone: chaveTelefone(ev.telefone || conversa.telefone), jid: ev.jid, nome: nomeDeTratamento({ conversa }), texto, agora });
    if (porLink?.semTelefone) {
      await admin.from("tab_whatsapp_conversa").update({ precisa_equipe: true, precisa_equipe_motivo: "Quer conhecer o Pedido Prime (telefone oculto)", precisa_equipe_em: agora.toISOString() }).eq("id", conversa.id);
      return json({ ok: true, funil: "sem telefone" });
    }
    contatoDoFunil = porLink;
  }
  const demo = Boolean(contatoDoFunil?.demo) && pedidoOptOut !== "parar";
  const venda = demo ? null : contatoDoFunil;
  if (venda) {
    const sair = pedidoOptOut === "parar";
    if (!sair && (!venda.config.ativo || roboPausado(conversa, agora))) return json({ ok: true, funil: "silencioso" });
    // "PARAR" vale sozinho e na hora: junto de "Quem é?" o pedido de saída se perderia no meio do texto.
    const junto = sair ? texto : await juntarSeguidas(conversa, nova.id, texto, cfg, agora, opts);
    if (junto === null) return json({ ok: true, agrupado: true });
    // Relê: outra mensagem pode ter mudado a etapa enquanto esperava.
    const atual = await agente.donoDaConversa({ lojaId, telefone: chaveTelefone(ev.telefone || conversa.telefone), jid: ev.jid });
    if (!atual) return json({ ok: true, funil: "encerrado" });
    const r = await agente.aoReceber({ cfg, config: atual.config, lead: atual.lead, conversa, nome: nomeDeTratamento({ conversa }), texto: junto, agora });
    return json({ ok: true, funil: r.acao });
  }

  const chaveCrm = pedidoOptOut ? chaveTelefone(ev.telefone) : null;
  if (pedidoOptOut && chaveCrm) {
    const bloqueado = await naoContatar(lojaId, chaveCrm);
    // "voltar" de quem não estava bloqueado é conversa normal; "parar" de quem já está bloqueado não repete a confirmação.
    if ((pedidoOptOut === "parar" && !bloqueado) || (pedidoOptOut === "voltar" && bloqueado)) {
      const { error: eCrm } = await admin.from("tab_whatsapp_crm_contato").upsert(
        { loja_id: lojaId, telefone: chaveCrm, nao_contatar: pedidoOptOut === "parar", atualizado_em: agora.toISOString() }, { onConflict: "loja_id,telefone" });
      if (!eCrm) {
        // Voltou: libera também o registro salvo com/sem o 9 (só atualiza, não cria contato).
        if (pedidoOptOut === "voltar") await admin.from("tab_whatsapp_crm_contato").update({ nao_contatar: false }).eq("loja_id", lojaId).in("telefone", variantesTelefone(chaveCrm));
        if (pedidoOptOut === "parar") await agente.aoSair({ lojaId, telefone: chaveCrm, agora });
        await registrarMensagem({ loja_id: lojaId, conversa_id: conversa.id, direcao: "saida", origem: "sistema",
          texto: pedidoOptOut === "parar" ? "🚫 Cliente pediu para não receber mais contato (CRM: não contatar)" : "✓ Cliente voltou a aceitar contato (CRM)" });
        if (cfg.robo_ativo && !roboPausado(conversa, agora)) {
          const n = nomeDeTratamento({ conversa });
          await enviar(cfg, conversa, pedidoOptOut === "parar" ? textoOptOut(n) : textoOptIn(n), "robo");
        }
        return json({ ok: true, crm: pedidoOptOut });
      }
    }
  }
  // PESQUISA DE SATISFAÇÃO (migration 314): resposta de quem recebeu a pergunta. A nota é registrada
  // sempre; a resposta automática só sai se o robô estiver livre (ou se a nota pede a equipe).
  if (cfg.pesquisa_ativa === true && !opts.recuperacao && texto) {
    const doCliente = { lojaId, conversaId: conversa.id, telefone: chaveTelefone(ev.telefone || conversa.telefone) };
    const { data: pesq } = await pesquisasDoCliente(admin.from("tab_whatsapp_pesquisa").select("*"), doCliente).eq("status", "respondida")
      .eq("aguarda_comentario", true).order("respondida_em", { ascending: false }).limit(1).maybeSingle();
    const { data: aberta } = pesq ? { data: null } : await pesquisasDoCliente(admin.from("tab_whatsapp_pesquisa").select("*"), doCliente).eq("status", "enviada")
      .order("enviada_em", { ascending: false }).limit(1).maybeSingle();
    const n = nomeDeTratamento({ conversa });
    const roboLivre = Boolean(cfg.robo_ativo) && !roboPausado(conversa, agora);
    if (aberta) {
      const nota = lerNota(texto);
      if (nota) {
        const ef = efeitoDaNota(nota);
        await admin.from("tab_whatsapp_pesquisa").update({ nota, status: "respondida", respondida_em: agora.toISOString(), aguarda_comentario: ef.pedirComentario }).eq("id", aberta.id);
        await registrarMensagem({ loja_id: lojaId, conversa_id: conversa.id, direcao: "saida", origem: "sistema", texto: `⭐ Pesquisa de satisfação: nota ${nota} (pedido ${aberta.pedido_id})` });
        if (ef.chamarEquipe) {
          await admin.from("tab_whatsapp_conversa").update({ humano_ate: pausaAte(agora), precisa_equipe: true, precisa_equipe_motivo: `Nota ${nota} na pesquisa de satisfação (pedido ${aberta.pedido_id})`, precisa_equipe_em: agora.toISOString() }).eq("id", conversa.id);
        }
        // CRM passivo (312): nota muito baixa já nasce classificada como reclamação.
        if (ef.motivoReclamacao && "motivo" in conversa) await admin.from("tab_whatsapp_conversa").update({ motivo: "reclamacao" }).eq("id", conversa.id);
        if (roboLivre || ef.chamarEquipe) await enviar(cfg, conversa, textoAgradecimento(nota, { nome: n, link: cfg.pesquisa_link_avaliacao || "" }), "robo");
        return json({ ok: true, pesquisa: nota });
      }
    } else if (pesq) {
      // Depois da nota baixa, a próxima mensagem é o motivo.
      await admin.from("tab_whatsapp_pesquisa").update({ comentario: String(texto).slice(0, 500), aguarda_comentario: false }).eq("id", pesq.id);
      await registrarMensagem({ loja_id: lojaId, conversa_id: conversa.id, direcao: "saida", origem: "sistema", texto: "💬 Comentário da pesquisa de satisfação registrado" });
      if (roboLivre) await enviar(cfg, conversa, textoAgradecimentoComentario(n), "robo");
      return json({ ok: true, pesquisa: "comentario" });
    }
  }

  if (!demo && (!cfg.robo_ativo || roboPausado(conversa, agora))) return json({ ok: true, silencioso: true });

  // AGENTE DE VENDAS (migration 334): conduz o possível cliente até marcar a apresentação.
  // Ligado, ele assume a linha (no lugar da captação simples e do robô de cardápio), a qualquer hora.
  const configAgente = telefoneDoPedido(ev.telefone) ? await agente.configDe(lojaId) : null;
  if (configAgente) {
    const chave = chaveTelefone(ev.telefone);
    if (!chave) return json({ ok: true, silencioso: true });
    const junto = await juntarSeguidas(conversa, nova.id, texto, cfg, agora, opts);
    if (junto === null) return json({ ok: true, agrupado: true });
    const r = await agente.aoReceber({ cfg, config: configAgente, conversa, telefone: chave, nome: nomeDeTratamento({ conversa }), texto: junto, agora });
    return json({ ok: true, agente: r.acao });
  }

  // CAPTAÇÃO (migration 311): linha de divulgação do Pedido Prime. Quem escreve primeiro recebe a
  // apresentação e entra no funil do CRM; as respostas movem a etapa. Não usa o robô de cardápio.
  // Com o funil neste número ela fica de fora: respondia a quem só queria fazer um pedido.
  if (cfg.captacao_ativa === true && !opts.recuperacao && telefoneDoPedido(ev.telefone) && !(await agente.numeroTemFunil(lojaId))) {
    const chave = chaveTelefone(ev.telefone);
    if (chave) {
      const n = nomeDeTratamento({ conversa });
      const { data: lead } = await admin.from("tab_whatsapp_crm_contato").select("funil, etapa_manual, apresentado_em, nao_contatar")
        .eq("loja_id", lojaId).eq("telefone", chave).maybeSingle();
      const gravar = (campos: Record<string, unknown>) => admin.from("tab_whatsapp_crm_contato").upsert(
        { loja_id: lojaId, telefone: chave, funil: "captacao", ...campos, atualizado_em: agora.toISOString() }, { onConflict: "loja_id,telefone" });
      if (!lead?.apresentado_em) {
        await gravar({ etapa_manual: "apresentacao", captado_em: agora.toISOString(), apresentado_em: agora.toISOString() });
        await registrarMensagem({ loja_id: lojaId, conversa_id: conversa.id, direcao: "saida", origem: "sistema", texto: "🎯 Lead captado: apresentação enviada" });
        await enviar(cfg, conversa, textoApresentacao(n, cfg.captacao_apresentacao), "robo");
        return json({ ok: true, captacao: "apresentacao" });
      }
      const tipo = classificarRespostaLead(texto);
      const efeito = efeitoDaResposta(tipo, agora);
      if (efeito && lead.etapa_manual !== "sem_interesse" && lead.nao_contatar !== true) {
        await gravar({ etapa_manual: efeito.etapa, nao_contatar: efeito.nao_contatar, proximo_contato_em: efeito.proximo_contato_em });
        if (efeito.equipe) {
          await admin.from("tab_whatsapp_conversa").update({ humano_ate: pausaAte(agora), precisa_equipe: true, precisa_equipe_motivo: efeito.equipe, precisa_equipe_em: agora.toISOString() }).eq("id", conversa.id);
          await registrarMensagem({ loja_id: lojaId, conversa_id: conversa.id, direcao: "saida", origem: "sistema", texto: `⚠ Verificar com a equipe: ${efeito.equipe}` });
        }
        const resposta = tipo === "interesse" ? textoInteresse(n) : tipo === "sem_interesse" ? textoSemInteresse(n) : tipo === "depois" ? textoDepois(n) : textoDuvida(n);
        await enviar(cfg, conversa, resposta, "robo");
        return json({ ok: true, captacao: efeito.etapa });
      }
      return json({ ok: true, captacao: "sem_acao" });
    }
  }

  // HORÁRIO DE ATENDIMENTO (migration 313): fora do expediente manda UM aviso (no máximo a cada 6 h por
  // conversa) e não aciona o robô. Desligado por padrão; sem horário configurado = sempre aberto.
  if (cfg.horario_ativo === true && !opts.recuperacao && !estaAberto(cfg.horario_semana, agora)) {
    if (!avisoRecente(conversa.fora_horario_avisado_em, agora)) {
      await admin.from("tab_whatsapp_conversa").update({ fora_horario_avisado_em: agora.toISOString() }).eq("id", conversa.id);
      await enviar(cfg, conversa, textoForaHorario(nomeDeTratamento({ conversa }), { semana: cfg.horario_semana, mensagem: cfg.mensagem_fora_horario }, agora), "robo");
    }
    return json({ ok: true, foraHorario: true });
  }

  // Cliente que manda várias mensagens seguidas ("Oi" + "Boa noite"): espera um
  // instante e responde UMA vez, juntando tudo. Se chegou mensagem mais nova,
  // quem responde é o processamento dela.
  if (!opts.recuperacao) await new Promise((r) => setTimeout(r, AGRUPAR_MS_FIXO || ritmoDe(cfg.ritmo).agruparMs));
  const { data: maisNova } = await admin.from("tab_whatsapp_mensagem").select("id")
    .eq("conversa_id", conversa.id).eq("direcao", "entrada").gt("id", nova.id).limit(1).maybeSingle();
  if (maisNova) return json({ ok: true, agrupado: true });
  const { data: ultimaSaida } = await admin.from("tab_whatsapp_mensagem").select("id, texto")
    .eq("conversa_id", conversa.id).eq("direcao", "saida").lt("id", nova.id).order("id", { ascending: false }).limit(1).maybeSingle();
  const { data: pendentes } = await admin.from("tab_whatsapp_mensagem").select("id, texto")
    .eq("conversa_id", conversa.id).eq("direcao", "entrada").lt("id", nova.id).gt("id", ultimaSaida?.id || 0)
    .gte("criado_em", new Date(agora.getTime() - (opts.recuperacao ? 3 * 3600_000 : 5 * 60_000)).toISOString()).order("id");
  const anteriores = (pendentes || []).map((m: { texto: string }) => String(m.texto || "").replace(/^🎤 /, "")).filter((t: string) => t && !/^\[.*\]$/.test(t));
  // Conversa recarregada: outro processamento pode ter salvo histórico/nome nesse meio tempo.
  const { data: conversaAtual } = await admin.from("tab_whatsapp_conversa").select("*").eq("id", conversa.id).maybeSingle();
  if (conversaAtual) Object.assign(conversa, conversaAtual);
  if (!demo && roboPausado(conversa, new Date())) return json({ ok: true, silencioso: true });
  if (!ultimaSaida) primeiraConversa = true; // nunca respondemos esta conversa

  const loja = await lerLoja(lojaId);
  // Cada conversa tem um link curto exclusivo (migration 249), e assim dá para saber quando o cliente abre o cardápio.
  if (!conversa.link_codigo) {
    const sorteio = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
    const novoCodigo = novoCodigoLink(sorteio);
    const { error: erroAoGravarCodigo } = await admin
      .from("tab_whatsapp_conversa")
      .update({ link_codigo: novoCodigo })
      .eq("id", conversa.id);
    if (!erroAoGravarCodigo) conversa.link_codigo = novoCodigo;
  }
  const estadoLink = situacaoLink(conversa, agora);
  const link = linkCardapio(APP_ORIGEM, loja?.prefixo, conversa.link_codigo || "");
  const usarIA = Boolean(cfg.ia_ativa && ANTHROPIC_API_KEY) && await integracaoLiberada(admin, lojaId, "ia_whatsapp");
  const telPedido = telefoneDoPedido(ev.telefone);
  const { data: cliente } = await admin.rpc("whatsapp_cliente_contexto", { p_loja_id: lojaId, p_telefone: ev.telefone || "" });
  let nome = nomeDeTratamento({ conversa, cliente });
  const origemNome = conversa.nome_preferido ? "preferido" : nome ? "cadastro" : null;
  const linkJaFoi = linkRecente(conversa, agora);
  // Pedidos deste cliente que ainda podem receber itens (juntar pedidos, migration 253).
  const pedidosCliente = telPedido ? await pedidosDoCliente(lojaId, telPedido) : [];
  const abertos = pedidosEmAberto(pedidosCliente, agora);
  // Mensagem que chegou atrasada (servidor/internet/WhatsApp fora do ar): pede desculpas.
  if (opts.recuperacao && !usarIA) {
    await enviar(cfg, conversa, `Oi${nome ? `, ${nome}` : ""}! Desculpe a demora para responder 🙏 Tivemos uma instabilidade aqui, mas já estou com a sua mensagem.`, "robo");
  }

  // Como o cliente quer ser chamado: grava na conversa e, se ele ainda não tem cadastro, cria no CRM da loja.
  const salvarNome = async (n: string) => {
    nome = n;
    conversa.nome_preferido = n;
    await admin.from("tab_whatsapp_conversa").update({ nome_preferido: n }).eq("id", conversa.id);
    if (telPedido) await publico.rpc("pub_upsert_cliente", { p_loja_id: lojaId, p_nome: n, p_telefone: telPedido }).then(() => null, () => null);
  };
  // Assunto já repassado à equipe nas últimas 12 h e ainda não resolvido.
  const equipeJaAvisada = Boolean(conversa.precisa_equipe && conversa.precisa_equipe_em
    && agora.getTime() - new Date(conversa.precisa_equipe_em).getTime() < 12 * 3600_000);
  const marcarEquipe = async (motivo: string) => {
    await admin.from("tab_whatsapp_conversa").update({ precisa_equipe: true, precisa_equipe_motivo: motivo.slice(0, 300), precisa_equipe_em: agora.toISOString() }).eq("id", conversa.id);
    await registrarMensagem({ loja_id: lojaId, conversa_id: conversa.id, direcao: "saida", origem: "sistema", texto: `⚠ Verificar com a equipe: ${motivo.slice(0, 200)}` });
  };

  // Nome dito a qualquer momento ("pode me chamar de Ju") — e, no robô sem IA, a resposta à pergunta do nome.
  const nomeDito = nomeDitoNaMensagem(texto)
    || (!usarIA && !nome && conversa.nome_perguntado_em ? nomeComoResposta(texto) : null);
  const nomeAntes = nome;
  if (nomeDito && nomeDito !== nome) await salvarNome(nomeDito);

  // "1"/"2"/"3" só são atalhos do menu do robô se o menu foi a última mensagem enviada
  // (antes: o "3" de "comer aqui" virava "chamar atendente").
  const intencao = detectarIntencao(texto, { menuRobo: !usarIA || ehMenuRobo(ultimaSaida?.texto) });
  if (intencao === "atendente") {
    await admin.from("tab_whatsapp_conversa").update({ humano_ate: pausaAte(agora), precisa_equipe: true, precisa_equipe_motivo: "Cliente pediu para falar com uma pessoa", precisa_equipe_em: agora.toISOString() }).eq("id", conversa.id);
    await enviar(cfg, conversa, textoChamandoEquipe(nome), "robo");
    return json({ ok: true });
  }
  if (semConteudo && /image|document/i.test(ev.midia || "") && telPedido) {
    // Comprovante do Pix: há pedido recente deste cliente em Pix ainda não pago?
    const { data: pixPendente } = await admin.from("tab_pedidos").select("id, status_pagamento, pagamento_forma")
      .eq("loja_id", lojaId).in("cliente_telefone", formasDoCelular(telPedido)).ilike("pagamento_forma", "%pix%")
      .neq("status_pagamento", "pago").gte("criado_em", new Date(agora.getTime() - 6 * 3600_000).toISOString())
      .order("criado_em", { ascending: false }).limit(1).maybeSingle();
    if (pixPendente) {
      await marcarEquipe(`Comprovante Pix recebido — conferir e dar baixa no pedido ${pixPendente.id}`);
      await enviar(cfg, conversa, `Recebi o comprovante${nome ? `, ${nome}` : ""}! 💚\n\nA equipe já vai conferir o pagamento do pedido *${pixPendente.id}* e seguimos com o preparo. Obrigado!`, "robo", String(pixPendente.id));
      return json({ ok: true, comprovante: pixPendente.id });
    }
  }
  if (semConteudo) {
    const cat = categoriaMidia(ev.midia);
    if (cat === "ignorar") return json({ ok: true, ignorado: "tipo sem conteúdo" });
    const resposta = cat === "audio" ? textoAudioSemTranscricao(nome)
      : cat === "imagem" || cat === "documento" ? textoImagemRecebida(nome)
      : `Recebi${nome ? `, ${nome}` : ""}! 😊 Me conta por escrito como posso te ajudar?`;
    await enviar(cfg, conversa, resposta, "robo");
    return json({ ok: true });
  }

  // Resumo que o cardápio digital abre no WhatsApp do cliente ("*PEDIDO PED-123*"):
  // confirma o pedido com a situação atual em vez de mandar as boas-vindas de novo.
  // Só vale se o resumo chegou sozinho; com outras mensagens junto, a IA responde tudo e recebe o pedido no contexto.
  const idDoResumo = anteriores.length > 0 ? null : pedidoDaMensagem(texto);
  if (idDoResumo) {
    const { data: ped } = await admin.from("tab_pedidos").select("id, status, cliente_telefone").eq("id", idDoResumo).eq("loja_id", lojaId).maybeSingle();
    // Já existe OUTRO pedido aguardando preparo: com IA, ela confirma e pergunta se junta.
    if (ped && !(usarIA && abertos.some((p: { id: string }) => p.id !== ped.id))) {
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
    if (ev.localizacao) {
      const av = await avaliarEntrega({ cfg: loja?.config_externo || {}, endereco: enderecoLocal || {} });
      const linhaEnd = enderecoLocal ? enderecoEmLinha(enderecoLocal) : "";
      const sobre = av.atende === true ? `Entregamos aí! 🛵 Taxa de entrega: *${Number(av.taxa || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}*.`
        : "Vou pedir para a nossa equipe confirmar se a entrega chega aí e já te retorno por aqui. 🙏";
      if (av.atende !== true) await marcarEquipe(`Cliente mandou a localização${linhaEnd ? ` (${linhaEnd})` : ""} — confirmar se entregamos lá`);
      await enviar(cfg, conversa, [`📍 Recebi sua localização${linhaEnd ? `: *${linhaEnd}*` : ""}.`, sobre, link && !linkJaFoi ? `Pode fazer seu pedido por aqui:\n${link}` : ""].filter(Boolean).join("\n\n"), "robo");
      return json({ ok: true, localizacao: true });
    }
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
      const sugestoesRobo = primeiraConversa ? (await maisPedidosDaLoja(lojaId)).slice(0, 3) : [];
      await enviar(cfg, conversa, boasVindasRobo({ loja, nome, link, mostrarLink: !linkJaFoi || primeiraConversa, perguntarNome, mensagem: cfg.mensagem_boas_vindas, agora, sugestoes: sugestoesRobo }), "robo");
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
  const [prod, grp, opc, pedeEnd, promos] = await Promise.all([
    publico.rpc("pub_produtos_publico", { p_loja_id: lojaId }),
    publico.rpc("pub_grupos_opcoes_publico", { p_loja_id: lojaId }),
    publico.rpc("pub_opcoes_publico", { p_loja_id: lojaId }),
    publico.rpc("pub_loja_pede_endereco_entrega", { p_loja_id: lojaId }),
    publico.rpc("pub_promocoes_publico", { p_loja_id: lojaId }),
  ]);
  const cfgExt = loja?.config_externo || {};
  const regras = regrasEntrega(cfgExt);
  const pixAutomatico = Boolean((cfg.pix_provedor === "asaas" && cfg.asaas_chave_pix) || (cfg.pix_chave && cfg.pix_tipo));
  const system = montarSystemPrompt({
    loja,
    pedeEnderecoCompleto: pedeEnd.data === true,
    cardapioTexto: montarCardapioTexto({ produtos: prod.data || [], grupos: grp.data || [], opcoes: opc.data || [] }),
    indisponiveisHojeTexto: montarIndisponiveisHojeTexto({ produtos: prod.data || [] }),
    regrasEntregaTexto: textoRegrasEntrega(cfgExt),
    promocoesTexto: montarPromocoesTexto(promos.data || [], prod.data || []),
    pixAutomatico,
  });
  // Mensagens seguidas do cliente viram uma só para a IA.
  // Mensagens em sequência seguem numeradas, para a IA responder a cada uma.
  const mensagensTurno = [...anteriores, audio ? `[áudio] ${texto}` : texto];
  const textoTurno = juntarMensagensTurno(mensagensTurno);
  const totalMensagens = mensagensTurno.length;
  // O turno pode juntar "Sim" e "O que me sugere?": a confirmação vale em qualquer linha do turno.
  const clienteConfirmouNoTurno = () => textoTurno.split("\n").some((linha) => clienteConfirmou(linha));
  // Se o resumo do cardápio ("*PEDIDO PED-…*") veio no meio do turno, e não como
  // última mensagem, a IA ainda precisa saber que o pedido existe e em que etapa está.
  let textoResumoAnterior = "";
  const idResumoAnterior = [...anteriores, texto].map((t: string) => pedidoDaMensagem(t)).find(Boolean);
  if (idResumoAnterior) {
    const { data: pr } = await admin.from("tab_pedidos").select("*").eq("id", idResumoAnterior).eq("loja_id", lojaId).maybeSingle();
    if (pr) {
      textoResumoAnterior = `Uma das mensagens é o resumo do pedido ${pr.id} (número ${rotuloPedido(pr)}) que o cliente fez pelo cardápio digital: ele JÁ ESTÁ no sistema, status atual "${statusNormalizado(pr.status) || pr.status}". Confirme isso com naturalidade (o aviso de recebido já foi enviado) e cuide do resto do que ele pediu.`;
    }
  }
  let pixParaEnviar: { pedidoId: string; numero: string; valor: number } | null = null;
  const historico = historicoAtual(conversa, agora);
  // O que a IA já aprendeu deste cliente e o vocabulário da loja (migration 254).
  const { data: memoriaCli } = telPedido
    ? await admin.from("tab_whatsapp_cliente_memoria").select("preferencias").eq("loja_id", lojaId).eq("telefone", telPedido).maybeSingle()
    : { data: null };
  const primeiroContato = primeiraConversa || historico.length === 0;
  const textoSug = primeiroContato
    ? textoSugestoes({ maisPedidos: await maisPedidosDaLoja(lojaId), ultimoPedido: Array.isArray(cliente?.ultimo_pedido_itens) ? cliente.ultimo_pedido_itens : [] })
    : "";
  const textoLocal = ev.localizacao
    ? (enderecoLocal
      ? `O cliente mandou a LOCALIZAÇÃO. Endereço aproximado: ${enderecoEmLinha(enderecoLocal)}. Use esse CEP/bairro em consultar_entrega e confirme rua e número com ele (a localização é aproximada).`
      : "O cliente mandou a LOCALIZAÇÃO, mas não consegui identificar o endereço: peça o CEP com gentileza.")
    : "";
  const perguntarNome = !nome && !conversa.nome_perguntado_em;
  if (perguntarNome) await admin.from("tab_whatsapp_conversa").update({ nome_perguntado_em: agora.toISOString() }).eq("id", conversa.id);

  const acoes = {
    registrarPedido: async (inp: Record<string, any>) => {
      if (!cfg.pedido_pelo_chat) return { erro: `Pedidos pela conversa estão desativados nesta loja. Envie o link do cardápio: ${link}` };
      if (!telPedido) return { erro: "Não identifiquei o telefone deste WhatsApp. Peça para o cliente usar o cardápio: " + link };
      // Nada vai para a cozinha sem o "sim" do cliente ao resumo.
      if (!clienteConfirmouNoTurno()) {
        return { erro: "O cliente ainda não confirmou o resumo. Mostre o resumo completo (itens, taxa, total, modalidade, endereço e pagamento) e pergunte com delicadeza se pode enviar para a cozinha. Registre só depois do sim." };
      }
      const itens = itensParaRpc(inp.itens);
      if (!itens.length) return { erro: "Nenhum item válido no pedido." };
      const entrega = inp.tipo_entrega === "entrega";
      let taxa = 0;
      let validarEndereco = false;
      if (entrega) {
        const av = await avaliarEntrega({ cfg: cfgExt, endereco: inp.endereco || {} });
        // CEP não localizado / bairro fora da lista: segue, e a equipe confere pessoalmente.
        if (av.atende === false && !av.validar_com_equipe) return { erro: av.instrucao };
        validarEndereco = Boolean(av.validar_com_equipe);
        taxa = regras.taxa;
      }
      // A taxa de entrega não vai mais na observação: o banco guarda no pedido e o caixa já soma (migration 291).
      const obsBase = [validarEndereco ? "⚠ Endereço a confirmar pela equipe" : "", String(inp.observacao_pedido || "").trim()].filter(Boolean).join(" · ");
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
      // A origem WhatsApp é gravada pelo trigger de criação (migration 248), lendo a
      // observação "Pedido via WhatsApp"; um UPDATE direto em tab_pedidos não é aceito.
      const { data: ped } = await admin.from("tab_pedidos").select("*").eq("id", pedidoId).maybeSingle();
      const numero = rotuloPedido(ped || { id: pedidoId });
      if (validarEndereco) await marcarEquipe(`Confirmar o endereço de entrega do pedido ${numero}: ${enderecoEmTexto(inp.endereco)} (CEP não localizado ou bairro fora da lista)`);
      const subtotal = totalItens(ped?.itens);
      // Vale a taxa que o banco guardou no pedido (a mesma que o caixa cobra); banco sem a 291 = taxa da configuração.
      if (ped && Object.prototype.hasOwnProperty.call(ped, "taxa_entrega")) taxa = Number(ped.taxa_entrega) || 0;
      const total = Math.round((subtotal + taxa) * 100) / 100;
      if (inp.forma_pagamento === "pix" && pixAutomatico && total > 0) pixParaEnviar = { pedidoId, numero, valor: total };
      return {
        pedidoId, numero_do_pedido: numero, subtotal, taxa_entrega: taxa, total, status: ped?.status || "pendente",
        instrucao: `Informe ao cliente o número do pedido como ${numero}.`,
        aviso: "O cliente vai receber os avisos de status por aqui automaticamente.",
        ...(pixParaEnviar ? { pix: "O Pix copia e cola com o valor total será enviado automaticamente logo após a sua mensagem." } : {}),
      };
    },
    consultarEntrega: async (inp: Record<string, string>) => avaliarEntrega({ cfg: cfgExt, endereco: inp || {} }),
    consultarPedidos: async () => {
      const { data } = await publico.rpc("pub_acompanhar_pedidos", { p_loja_id: lojaId, p_telefone: telPedido, p_comanda: null });
      // Vão o código (PED-…) e o número curto (#N), porque o cliente pode citar qualquer um.
      const lista = (Array.isArray(data) ? data : []).slice(0, 5).map((p: any) => ({ codigo: p.id, numero: rotuloPedido(p), status: p.status, pago: p.status_pagamento === "pago", criado_em: p.criado_em, itens: (p.itens || []).map((i: any) => `${i.quantity}x ${i.name}`) }));
      return { pedidos: lista, observacao: "Do mais recente para o mais antigo. O cliente pode citar o pedido pelo código (PED-…) ou pelo número curto (#N) — são o mesmo pedido." };
    },
    anotarPreferencia: async (inp: { preferencia?: string }) => {
      if (!telPedido) return { ok: false, motivo: "Sem telefone do cliente." };
      const { data: m } = await admin.from("tab_whatsapp_cliente_memoria").select("preferencias").eq("loja_id", lojaId).eq("telefone", telPedido).maybeSingle();
      const r = juntarPreferencia(m?.preferencias, inp?.preferencia);
      if (!r.aceita) return { ok: false, motivo: "Preferência vazia ou com dado sensível — não anotada." };
      const { error } = await admin.from("tab_whatsapp_cliente_memoria").upsert({ loja_id: lojaId, telefone: telPedido, preferencias: r.lista, atualizado_em: new Date().toISOString() });
      return error ? { ok: false, motivo: "Não foi possível anotar agora." } : { ok: true, instrucao: "Anotado. Não comente com o cliente que anotou; siga a conversa." };
    },
    aprenderTermo: async (inp: { termo?: string; significado?: string }) => {
      const { data: c } = await admin.from("tab_whatsapp_config").select("vocabulario").eq("loja_id", lojaId).maybeSingle();
      const r = juntarTermo(c?.vocabulario, inp?.termo, inp?.significado);
      if (!r.aceito) return { ok: false, motivo: "Termo inválido." };
      const { error } = await admin.from("tab_whatsapp_config").update({ vocabulario: r.vocab }).eq("loja_id", lojaId);
      return error ? { ok: false, motivo: "Não foi possível guardar agora." } : { ok: true, instrucao: "Aprendido. Siga a conversa sem comentar." };
    },
    incluirNoPedido: async (inp: { pedido?: string; itens?: unknown[] }) => {
      if (!telPedido) return { erro: "Não identifiquei o telefone deste WhatsApp. Ofereça um pedido separado pelo cardápio: " + link };
      if (!clienteConfirmouNoTurno()) {
        return { erro: "O cliente ainda não confirmou. Mostre o resumo dos itens novos (com preços) e pergunte se pode incluir no pedido. Inclua só depois do sim." };
      }
      const itens = itensParaRpc(inp.itens);
      if (!itens.length) return { erro: "Nenhum item válido." };
      const ped = acharPedido(await pedidosDoCliente(lojaId, telPedido), inp.pedido);
      if (!ped) return { erro: "Não encontrei esse pedido entre os pedidos recentes deste cliente. Use consultar_meus_pedidos ou ofereça um pedido separado." };
      const pode = pedidoJuntavel(ped);
      if (!pode.ok) return { erro: `${pode.motivo} Ofereça fazer um pedido separado.` };
      if (await temCobrancaPix(ped.id)) return { erro: `O pedido ${rotuloPedido(ped)} já tem um Pix gerado — para não confundir o pagamento, ofereça um pedido separado.` };
      const { data: novos, error } = await admin.rpc("whatsapp_precificar_itens", { p_loja_id: lojaId, p_itens: itens, p_telefone: telPedido });
      if (error) return { erro: String(error.message || "Não foi possível calcular os itens.").replace(/^PPV2:\s*/, "") };
      const atualizado = await gravarItensPedido(lojaId, ped, [...(ped.itens || []), ...marcarIncluidos(novos)]);
      if (!atualizado) return { erro: `O pedido ${rotuloPedido(ped)} acabou de mudar (a cozinha pode ter começado). Ofereça um pedido separado.` };
      await marcarEquipe(`Itens incluídos pelo WhatsApp no pedido ${rotuloPedido(ped)} — conferir na cozinha`);
      return {
        ok: true, pedido: rotuloPedido(atualizado), codigo: atualizado.id,
        // deno-lint-ignore no-explicit-any
        itens_incluidos: (novos || []).map((i: any) => `${i.quantity}x ${i.name} (R$ ${Number(i.price).toFixed(2)} cada)`),
        acrescimo: totalItens(novos), total_dos_itens: totalItens(atualizado.itens),
        instrucao: "Confirme que os itens entraram no MESMO pedido (chega tudo junto), mostre o acréscimo e o novo total dos itens; a taxa de entrega, se houver, continua a mesma.",
      };
    },
    juntarPedidos: async (inp: { pedido_principal?: string; pedido_extra?: string }) => {
      if (!telPedido) return { erro: "Não identifiquei o telefone deste WhatsApp." };
      const lista = await pedidosDoCliente(lojaId, telPedido);
      const principal = acharPedido(lista, inp.pedido_principal);
      const extra = acharPedido(lista, inp.pedido_extra);
      if (!principal || !extra) return { erro: "Não encontrei os dois pedidos entre os pedidos recentes deste cliente." };
      if (principal.id === extra.id) return { erro: "São o mesmo pedido." };
      for (const p of [principal, extra]) {
        const pode = pedidoJuntavel(p);
        if (!pode.ok) return { erro: `${pode.motivo} Os pedidos continuam separados.` };
        if (await temCobrancaPix(p.id)) return { erro: `O pedido ${rotuloPedido(p)} já tem um Pix gerado — melhor manter separados.` };
      }
      const atualizado = await gravarItensPedido(lojaId, principal, [...(principal.itens || []), ...marcarIncluidos(extra.itens)]);
      if (!atualizado) return { erro: "Um dos pedidos acabou de mudar (a cozinha pode ter começado). Os pedidos continuam separados." };
      // Cancela o 2º sem mandar ao cliente o aviso de "cancelado" (foi ele quem pediu para juntar).
      await admin.from("tab_whatsapp_aviso_enviado").insert({ pedido_id: extra.id, status: "cancelado", loja_id: lojaId }).then(() => null, () => null);
      const { data: cancelado } = await admin.from("tab_pedidos")
        .update({ status: "cancelado", motivo_cancelamento: `Juntado ao pedido ${rotuloPedido(principal)} pelo WhatsApp` })
        .eq("id", extra.id).eq("loja_id", lojaId).in("status", ["pendente", "recebido"]).eq("atualizado_em", extra.atualizado_em)
        .select("id").maybeSingle();
      if (!cancelado) {
        // O 2º pedido mudou no meio do caminho: desfaz a inclusão.
        await admin.from("tab_pedidos").update({ itens: principal.itens }).eq("id", principal.id).eq("atualizado_em", atualizado.atualizado_em);
        await admin.from("tab_whatsapp_aviso_enviado").delete().eq("pedido_id", extra.id).eq("status", "cancelado");
        return { erro: "O 2º pedido acabou de mudar (a cozinha pode ter começado). Os pedidos continuam separados." };
      }
      await marcarEquipe(`Pedidos juntados pelo WhatsApp: os itens do ${rotuloPedido(extra)} foram para o ${rotuloPedido(principal)} (o ${rotuloPedido(extra)} foi cancelado)`);
      return {
        ok: true, pedido: rotuloPedido(atualizado), codigo: atualizado.id, cancelado: rotuloPedido(extra),
        total_dos_itens: totalItens(atualizado.itens),
        instrucao: `Confirme que juntou tudo no pedido ${rotuloPedido(atualizado)} (chega tudo junto) e que o ${rotuloPedido(extra)} foi cancelado para não duplicar. Mostre o novo total dos itens.`,
      };
    },
    chamarAtendente: async (inp: { motivo?: string }) => {
      await admin.from("tab_whatsapp_conversa").update({ humano_ate: pausaAte(agora) }).eq("id", conversa.id);
      await marcarEquipe(motivoComResumo({ motivo: `Cliente pediu atendimento: ${String(inp?.motivo || "").slice(0, 120)}`, ultimaFalaCliente: ultimaFalaDoCliente(historico) || textoTurno }));
      return { ok: true, instrucao: "Diga ao cliente, com carinho, que alguém da equipe vai continuar a conversa em instantes." };
    },
    definirNome: async (inp: { nome?: string }) => {
      const n = capitalizarNome(String(inp?.nome || "").trim().slice(0, 40));
      if (n.length < 2) return { erro: "Nome vazio." };
      await salvarNome(n);
      return { ok: true, nome: n, instrucao: `A partir de agora chame o cliente de ${n}.` };
    },
    encaminharEquipe: async (inp: { motivo?: string }) => {
      const motivo = String(inp?.motivo || "Dúvida do cliente");
      // Assunto já avisado e ainda em aberto: não repete o alerta.
      // Assunto novo (ex.: cancelamento depois de uma dúvida): avisa de novo e guarda o anterior.
      if (equipeJaAvisada && mesmoAssunto(conversa.precisa_equipe_motivo, motivo)) {
        return { ok: true, ja_avisada: true, instrucao: "A equipe JÁ tinha sido avisada sobre isso. Não diga que avisou agora nem peça desculpas; só confirme que a equipe está vendo e siga o atendimento." };
      }
      const anterior = equipeJaAvisada ? String(conversa.precisa_equipe_motivo || "") : "";
      await marcarEquipe(anterior ? `${motivo} (antes: ${anterior})`.slice(0, 300) : motivoComResumo({ motivo, ultimaFalaCliente: textoTurno }));
      conversa.precisa_equipe_motivo = motivo;
      return { ok: true, instrucao: "Diga ao cliente, com gentileza, que vai verificar com a equipe/setor responsável e retorna por aqui em breve. Não afirme que algo já foi feito (ex.: cancelado): a equipe é que confirma." };
    },
  };

  let resultado;
  try {
    resultado = await conversarComIA({
      modelo: escolherModelo({ texto: textoTurno, historico, modeloPrincipal: MODELO_IA, modeloConsulta: MODELO_IA_CONSULTA }),
      client: new Anthropic({ apiKey: ANTHROPIC_API_KEY }),
      onUso: (usage: unknown, modelo: string) => registrarConsumo(admin, { lojaId, servico: "ia_whatsapp", operacao: "atendimento", modelo, usage }),
      system,
      historico,
      texto: textoTurno,
      contexto: [
        montarContextoTurno({
          agora, nomeCliente: ev.nome, telefone: telPedido, nomeTratamento: nome, origemNome, perguntarNome,
          cliente, primeiraConversa: primeiraConversa || historico.length === 0, linkEnviadoRecente: linkJaFoi, audio,
          link, situacaoLink: estadoLink,
          memoria: textoMemoriaCliente(memoriaCli?.preferencias), vocabulario: textoVocabulario(cfg.vocabulario),
          sugestoes: textoSug, localizacao: textoLocal,
        }),
        nomeDito && nomeDito !== nomeAntes ? `O cliente acabou de dizer como quer ser chamado: ${nomeDito} (já registrado — confirme com naturalidade).` : "",
        equipeJaAvisada ? `A equipe da loja JÁ foi avisada sobre: "${String(conversa.precisa_equipe_motivo || "").slice(0, 200)}". Não chame encaminhar_para_equipe de novo para ESSE assunto, não peça desculpas por ele e não repita o aviso. Se o cliente trouxer um assunto NOVO (ex.: cancelar ou mudar um pedido, uma reclamação), chame encaminhar_para_equipe normalmente para o assunto novo.` : "",
        textoResumoAnterior,
        contextoPedidosAbertos(abertos),
        opts.recuperacao ? "ATENÇÃO: esta(s) mensagem(ns) do cliente chegou(aram) com ATRASO — o sistema ficou fora do ar por alguns minutos. Comece pedindo desculpas pela demora em UMA frase curta e educada e responda TUDO o que ele pediu." : "",
        totalMensagens > 1 ? `O cliente mandou ${totalMensagens} mensagens seguidas (numeradas, em ordem). Leia TODAS e responda numa única mensagem organizada que atenda CADA pedido ou pergunta — se forem assuntos diferentes, trate um por um, em blocos curtos. Não ignore nenhuma; se uma contradiz a outra, vale a mais recente.` : "",
        primeiraConversa && cfg.mensagem_boas_vindas ? `Mensagem de boas-vindas definida pela loja (use a ideia, com suas palavras): ${String(cfg.mensagem_boas_vindas).slice(0, 300)}` : "",
      ].filter(Boolean).join("\n"),
      acoes,
    });
  } catch (e) {
    console.error("IA falhou:", (e as Error)?.message);
    await registrarConsumo(admin, { lojaId, servico: "ia_whatsapp", operacao: "atendimento", sucesso: false });
    // Sem IA no momento: no começo da conversa, boas-vindas do robô; no meio dela,
    // avisa a equipe em vez de repetir as boas-vindas.
    if (primeiraConversa || historico.length === 0) {
      await enviar(cfg, conversa, boasVindasRobo({ loja, nome, link, mostrarLink: !linkJaFoi, perguntarNome: false, mensagem: cfg.mensagem_boas_vindas, agora }), "robo");
    } else {
      await marcarEquipe(`A IA não conseguiu responder: "${textoTurno.slice(0, 120)}"`);
      await enviar(cfg, conversa, `Só um instante${nome ? `, ${nome}` : ""} 🙏\n\nVou confirmar isso com a nossa equipe e já te respondo por aqui.`, "robo");
    }
    return json({ ok: true, fallback: true });
  }

  // Se o cliente escreveu de novo enquanto a IA pensava, esta resposta ficou velha e
  // não sai: o processamento da mensagem nova responde a todas de uma vez.
  // Pedido registrado e chamada de atendente nunca são descartados.
  const respostaPodeSerDescartada = !resultado.pedidoId && !resultado.chamouAtendente;
  if (respostaPodeSerDescartada) {
    const { data: entradaMaisNova } = await admin
      .from("tab_whatsapp_mensagem")
      .select("id")
      .eq("conversa_id", conversa.id)
      .eq("direcao", "entrada")
      .gt("id", nova.id)
      .limit(1)
      .maybeSingle();
    if (entradaMaisNova) return json({ ok: true, adiado: "mensagem nova do cliente — respondida junto" });
  }

  const resposta = formatarWhatsapp(resultado.resposta);
  await enviar(cfg, conversa, resposta, "ia", resultado.pedidoId);
  if (pixParaEnviar) {
    // Pix copia e cola numa mensagem só dele (fácil de copiar no celular).
    await enviarCobrancaPix(cfg, conversa, loja, nome, pixParaEnviar.pedidoId, pixParaEnviar.valor, pixParaEnviar.numero);
  }
  const novoHistorico = resultado.pedidoId ? [] : acrescentarHistorico(historico, { role: "user", content: textoTurno }, { role: "assistant", content: resposta });
  await admin.from("tab_whatsapp_conversa").update({ historico: novoHistorico }).eq("id", conversa.id);
  return json({ ok: true, ia: true });
}

// ── pedidos do cliente / juntar pedidos (migration 253) ──────
async function pedidosDoCliente(lojaId: number, telefone: string) {
  const { data } = await admin.from("tab_pedidos")
    .select("id, numero, status, status_pagamento, itens, criado_em, atualizado_em, cliente_telefone")
    .eq("loja_id", lojaId).in("cliente_telefone", formasDoCelular(telefone))
    .gte("criado_em", new Date(Date.now() - 6 * 3600_000).toISOString())
    .order("criado_em", { ascending: false }).limit(10);
  return data || [];
}
async function temCobrancaPix(pedidoId: string) {
  const { data } = await admin.from("tab_whatsapp_cobranca").select("id").eq("pedido_id", pedidoId).limit(1).maybeSingle();
  return Boolean(data);
}
// Grava os itens SÓ se o pedido continua como foi lido: ninguém mexeu (atualizado_em),
// ainda aguardando preparo e não pago. Devolve null se mudou no meio do caminho.
// deno-lint-ignore no-explicit-any
async function gravarItensPedido(lojaId: number, ped: any, itens: unknown[]) {
  const { data, error } = await admin.from("tab_pedidos").update({ itens })
    .eq("id", ped.id).eq("loja_id", lojaId).in("status", ["pendente", "recebido"])
    .or("status_pagamento.is.null,status_pagamento.neq.pago").eq("atualizado_em", ped.atualizado_em)
    .select("id, numero, status, status_pagamento, itens, criado_em, atualizado_em").maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

// ── recuperação (migration 253): nenhum cliente sem resposta ──
// Chamada a cada 2 min pelo pg_cron. Para cada loja com WhatsApp conectado:
//  1) reenvia respostas/avisos que não saíram (WhatsApp fora do ar) nos últimos 60 min;
//  2) busca na Evolution as mensagens recebidas nas últimas 3 h que não chegaram pelo
//     webhook (servidor/internet fora) e responde, pedindo desculpas pela demora;
//  3) responde mensagens que chegaram mas ficaram sem resposta (entre 3 e 60 min).
const RECUPERAR_JANELA_MS = 3 * 3600_000;
async function recuperarMensagens() {
  const inicio = Date.now();
  const tempoOk = () => Date.now() - inicio < 100_000; // margem para o limite da Edge Function
  const { data: cfgs } = await admin.from("tab_whatsapp_config").select("*").eq("robo_ativo", true)
    .not("instancia", "is", null).or("status.eq.conectado,numero_conectado.not.is.null");
  const resumo: Record<string, unknown>[] = [];
  for (const cfg of cfgs || []) {
    const r = { loja: cfg.loja_id, reenviadas: 0, recebidas: 0, respondidas: 0, erro: "" };
    resumo.push(r);
    try {
      // Estado REAL do número (o painel pode ter ficado "desconectado" depois de uma queda).
      const estadoReal = await evolution().estado(cfg.instancia).catch(() => "");
      if (estadoReal !== "open") { r.erro = `whatsapp ${estadoReal || "fora do ar"}`; continue; }
      if (cfg.status !== "conectado") await gravarConfig(cfg.loja_id, { status: "conectado" });
      // 1) reenvio do que falhou
      const { data: falhas, error: eFalhas } = await admin.from("tab_whatsapp_mensagem").select("id, conversa_id, texto")
        .eq("loja_id", cfg.loja_id).not("envio_falhou_em", "is", null).is("evolution_id", null)
        .gte("criado_em", new Date(Date.now() - 60 * 60_000).toISOString()).order("id").limit(20);
      let falhasReenvio = 0;
      if (!eFalhas) {
        for (const m of falhas || []) {
          if (!tempoOk()) break;
          const { data: c } = await admin.from("tab_whatsapp_conversa").select("id, jid, telefone").eq("id", m.conversa_id).maybeSingle();
          if (!c) continue;
          const destino = String(c.jid).endsWith("@s.whatsapp.net") ? (c.telefone || c.jid) : c.jid;
          try {
            const resp = await evolution().enviarTexto(cfg.instancia, destino, m.texto, { delay: 800 });
            await admin.from("tab_whatsapp_mensagem").update({ envio_falhou_em: null, evolution_id: resp?.key?.id || null }).eq("id", m.id);
            r.reenviadas += 1;
          } catch {
            falhasReenvio += 1; // uma mensagem com problema não trava as outras
            if (falhasReenvio >= 3) break;
          }
        }
      }

      // 2) mensagens que não chegaram pelo webhook
      // deno-lint-ignore no-explicit-any
      let registros: any[] = [];
      for (let pagina = 1; pagina <= 3; pagina += 1) {
        const resp = await evolution().buscarMensagens(cfg.instancia, (Date.now() - RECUPERAR_JANELA_MS) / 1000, pagina);
        registros = registros.concat(resp?.messages?.records || []);
        if (pagina >= Number(resp?.messages?.pages || 1)) break;
      }
      const limite = Date.now() - 90_000; // o webhook ao vivo tem prioridade
      const ultimoDaLoja = new Map<string, number>();
      for (const d of registros) {
        if (d?.key?.fromMe === true) {
          const k = String(d.key.remoteJid || "");
          ultimoDaLoja.set(k, Math.max(ultimoDaLoja.get(k) || 0, Number(d.messageTimestamp) || 0));
        }
      }
      const candidatas = registros.filter((d) => d?.key?.id && d.key.fromMe !== true && TIPOS_RECUPERAVEIS.test(String(d.messageType || ""))
        && (Number(d.messageTimestamp) || 0) * 1000 <= limite);
      const ids = [...new Set(candidatas.map((d) => String(d.key.id)))];
      const conhecidos = new Set<string>();
      for (let i = 0; i < ids.length; i += 100) {
        const { data } = await admin.from("tab_whatsapp_mensagem").select("evolution_id").eq("loja_id", cfg.loja_id).in("evolution_id", ids.slice(i, i + 100));
        for (const x of data || []) conhecidos.add(String(x.evolution_id));
      }
      // deno-lint-ignore no-explicit-any
      const porContato = new Map<string, any[]>();
      for (const d of candidatas.filter((x) => !conhecidos.has(String(x.key.id))).sort((a, b) => Number(a.messageTimestamp) - Number(b.messageTimestamp))) {
        const k = String(d.key.remoteJid || "");
        porContato.set(k, [...(porContato.get(k) || []), d]);
      }
      let conversas = 0;
      for (const [jid, lista] of porContato) {
        if (!tempoOk() || conversas >= 5) break;
        conversas += 1;
        // Alguém da loja já respondeu pelo celular depois delas: só registra.
        const lojaJaRespondeu = (ultimoDaLoja.get(jid) || 0) > Number(lista[lista.length - 1].messageTimestamp);
        for (let i = 0; i < lista.length; i += 1) {
          const ev = lerWebhook({ event: "messages.upsert", instance: cfg.instancia, data: lista[i] });
          if (!ev || ev.tipo !== "mensagem") continue;
          try {
            await processarEvento(cfg.loja_id, cfg.instancia, cfg, ev, { recuperacao: true, soRegistrar: lojaJaRespondeu || i < lista.length - 1 });
            r.recebidas += 1;
          } catch (e) {
            r.erro = textoErro(e); // segue para os próximos clientes
          }
        }
      }

      // 3) mensagens registradas que ficaram sem resposta
      const agora = Date.now();
      const { data: semResposta } = await admin.from("tab_whatsapp_conversa").select("*")
        .eq("loja_id", cfg.loja_id).eq("ultima_direcao", "entrada")
        .lte("ultima_msg_em", new Date(agora - 3 * 60_000).toISOString())
        .gte("ultima_msg_em", new Date(agora - 60 * 60_000).toISOString())
        .order("ultima_msg_em", { ascending: true }).limit(5);
      for (const c of semResposta || []) {
        if (!tempoOk()) break;
        if (c.recuperado_em && new Date(c.recuperado_em) >= new Date(c.ultima_msg_em)) continue;
        if (roboPausado(c, new Date())) continue;
        const { error: eMarca } = await admin.from("tab_whatsapp_conversa").update({ recuperado_em: new Date().toISOString() }).eq("id", c.id);
        if (eMarca) break; // sem a coluna (253) não arrisca responder duas vezes
        const { data: ultima } = await admin.from("tab_whatsapp_mensagem").select("id, texto, evolution_id")
          .eq("conversa_id", c.id).eq("direcao", "entrada").order("id", { ascending: false }).limit(1).maybeSingle();
        if (!ultima) continue;
        const ev = { tipo: "mensagem", instancia: cfg.instancia, jid: c.jid, telefone: c.telefone || "", nome: c.nome || "", texto: String(ultima.texto || ""), deMim: false, id: ultima.evolution_id || "", semTexto: false, midia: "" };
        try {
          await processarEvento(cfg.loja_id, cfg.instancia, cfg, ev, { recuperacao: true, existente: { id: ultima.id, texto: String(ultima.texto || "") } });
          r.respondidas += 1;
        } catch (e) {
          r.erro = textoErro(e);
        }
      }
    } catch (e) {
      r.erro = textoErro(e);
    }
  }
  return json({ ok: true, resumo });
}

// Só mensagens de cliente que pedem resposta (texto, áudio, mídia, localização, contato).
const TIPOS_RECUPERAVEIS = /^(conversation|extendedTextMessage|audioMessage|pttMessage|imageMessage|videoMessage|documentMessage|documentWithCaptionMessage|locationMessage|liveLocationMessage|contactMessage|buttonsResponseMessage|listResponseMessage|templateButtonReplyMessage)$/;
const textoErro = (e: unknown) => {
  const m = (e as { message?: unknown })?.message;
  return (typeof m === "string" ? m : JSON.stringify(m ?? e)).slice(0, 200);
};

// Mais pedidos da loja nos últimos 30 dias (sugestões do 1º contato). Cache de 30 min.
const cacheMaisPedidos = new Map<number, { em: number; lista: string[] }>();
async function maisPedidosDaLoja(lojaId: number): Promise<string[]> {
  const c = cacheMaisPedidos.get(lojaId);
  if (c && Date.now() - c.em < 30 * 60_000) return c.lista;
  const { data } = await admin.from("tab_pedidos").select("itens").eq("loja_id", lojaId).neq("status", "cancelado")
    .gte("criado_em", new Date(Date.now() - 30 * 86400_000).toISOString()).order("criado_em", { ascending: false }).limit(400);
  const soma = new Map<string, number>();
  for (const p of data || []) {
    for (const i of Array.isArray(p.itens) ? p.itens : []) {
      const nome = String(i?.name || "").trim();
      if (nome) soma.set(nome, (soma.get(nome) || 0) + (Number(i?.quantity) || 1));
    }
  }
  const lista = [...soma.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([n]) => n);
  cacheMaisPedidos.set(lojaId, { em: Date.now(), lista });
  return lista;
}

// ── aviso de pedido alterado pela loja (migration 254) ───────
// O atendente trocou/incluiu/removeu itens no PDV: o cliente recebe o que mudou
// e o novo total. Inclusões feitas pelo próprio WhatsApp não geram aviso (o
// cliente já foi avisado na conversa). Espera um pouco para juntar edições seguidas.
async function eventoItensPedido(body: { pedido_id?: string; loja_id?: number; itens_antes?: unknown }) {
  const lojaId = Number(body.loja_id);
  const pedidoId = String(body.pedido_id || "");
  if (!lojaId || !pedidoId) return json({ ok: false, motivo: "payload" }, 400);
  const cfg = await lerConfig(lojaId);
  if (!cfg || (cfg.status !== "conectado" && !cfg.numero_conectado) || !cfg.avisos_ativos) return json({ ok: true, ignorado: "whatsapp desligado" });
  const { data: lido } = await admin.from("tab_pedidos").select("atualizado_em").eq("id", pedidoId).eq("loja_id", lojaId).maybeSingle();
  if (!lido) return json({ ok: true, ignorado: "pedido" });
  await new Promise((r) => setTimeout(r, 15_000));
  const { data: pedido } = await admin.from("tab_pedidos").select("*").eq("id", pedidoId).eq("loja_id", lojaId).maybeSingle();
  if (!pedido || statusNormalizado(pedido.status) === "cancelado") return json({ ok: true, ignorado: "pedido" });
  if (String(pedido.atualizado_em) !== String(lido.atualizado_em)) return json({ ok: true, ignorado: "outra edição em seguida — ela avisa" });
  const tel = normalizarTelefone(pedido.cliente_telefone);
  if (tel.length < 12) return json({ ok: true, ignorado: "telefone" });
  const mudancas = diferencaItens(body.itens_antes, pedido.itens);
  if (!mudancas.length || mudancaFeitaPeloWhatsapp(mudancas)) return json({ ok: true, ignorado: "nada para avisar" });
  const conversa = await conversaDoCliente({ db: admin, conversaDe, lojaId, telefone: tel, nome: pedido.cliente || "" });
  const nome = String(conversa.nome_preferido || "").trim() || String(pedido.cliente || "").trim().split(/\s+/)[0] || "";
  await enviar(cfg, conversa, textoPedidoAlterado({ rotulo: rotuloPedido(pedido), nome, mudancas, total: totalItens(pedido.itens) }), "aviso", pedidoId);
  return json({ ok: true, enviado: true });
}

// ── lembrete de inatividade (migration 252) ──────────────────
// Chamado a cada minuto pelo pg_cron (só quando há candidata). Para cada
// conversa em que o robô/IA perguntou algo e o cliente sumiu há N minutos,
// manda UMA mensagem retomando de onde parou — escrita pela IA com o
// histórico DESTA conversa (individual), ou pelo texto pronto do robô.
async function lembretesInatividade() {
  const agora = new Date();
  const { data: cfgs } = await admin.from("tab_whatsapp_config").select("*").eq("status", "conectado").eq("robo_ativo", true).gt("lembrete_inatividade_min", 0);
  let enviados = 0;
  for (const cfg of cfgs || []) {
    const minutos = minutosLembrete(cfg);
    if (!minutos) continue;
    // Número dedicado às vendas: quem retoma conversa é o agente (com limite e sem insistir em contato frio).
    if (await agente.configDe(cfg.loja_id)) continue;
    const { data: conversas } = await admin.from("tab_whatsapp_conversa").select("*")
      .eq("loja_id", cfg.loja_id).eq("ultima_direcao", "saida").is("lembrete_enviado_em", null)
      .lte("ultima_msg_em", new Date(agora.getTime() - minutos * 60_000).toISOString())
      .gte("ultima_msg_em", new Date(agora.getTime() - 60 * 60_000).toISOString())
      .limit(30);
    for (const conversa of conversas || []) {
      try {
        const ultima = async (direcao: string) => (await admin.from("tab_whatsapp_mensagem").select("id, direcao, origem, texto, pedido_id, criado_em")
          .eq("conversa_id", conversa.id).eq("direcao", direcao).neq("origem", "sistema").order("id", { ascending: false }).limit(1).maybeSingle()).data;
        const [ultimaSaida, ultimaEntrada] = await Promise.all([ultima("saida"), ultima("entrada")]);
        if (!deveLembrar({ conversa, ultimaSaida, ultimaEntrada, agora, minutos }).lembrar) continue;
        // Cliente do funil não recebe "ainda quer pedir?": quem retoma é o agente de vendas.
        if (await agente.donoDaConversa({ lojaId: cfg.loja_id, telefone: chaveTelefone(conversa.telefone), jid: conversa.jid })) continue;
        // Trava atômica: duas execuções do cron nunca mandam dois lembretes.
        const { data: travou } = await admin.from("tab_whatsapp_conversa").update({ lembrete_enviado_em: new Date().toISOString() })
          .eq("id", conversa.id).is("lembrete_enviado_em", null).select("id").maybeSingle();
        if (!travou) continue;
        const nome = nomeDeTratamento({ conversa }) || (conversa.nome ? capitalizarNome(String(conversa.nome).split(/\s+/)[0]) : null);
        const sit = situacaoLink(conversa, agora).situacao;
        const situacao = sit === "aberto" ? "aberto" : (sit === "recente" || sit === "nao_aberto") ? "enviado" : null;
        let texto = "";
        let origem = "robo";
        const historico = historicoAtual(conversa, agora);
        if (cfg.ia_ativa && ANTHROPIC_API_KEY && historico.length && historico[historico.length - 1].role === "assistant"
          && await integracaoLiberada(admin, cfg.loja_id, "ia_whatsapp")) {
          try {
            const loja = await lerLoja(cfg.loja_id);
            const r = await new Anthropic({ apiKey: ANTHROPIC_API_KEY }).messages.create({
              model: MODELO_IA, max_tokens: 300,
              system: `Você é o atendente da loja ${loja?.nome || ""} no WhatsApp. Escreva em português do Brasil, curto e simpático.`,
              messages: [...historico, { role: "user", content: `[instrução interna, não é o cliente] ${promptLembreteIA({ nome, minutos })}` }],
            });
            await registrarConsumo(admin, { lojaId: cfg.loja_id, servico: "ia_whatsapp", operacao: "lembrete", modelo: r.model || MODELO_IA, usage: r.usage });
            texto = limparRespostaIA((r.content || []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n"));
            if (texto) {
              origem = "ia";
              const h = [...historico];
              h[h.length - 1] = { ...h[h.length - 1], content: `${h[h.length - 1].content}\n\n${texto}` };
              await admin.from("tab_whatsapp_conversa").update({ historico: h }).eq("id", conversa.id);
            }
          } catch (e) { console.error("Lembrete IA falhou:", (e as Error)?.message); }
        }
        if (!texto) texto = textoLembrete({ nome, ultimaSaida, situacaoLink: situacao });
        await enviar(cfg, conversa, texto, origem);
        // enviar() atualiza ultima_msg_em; a trava continua até o cliente responder.
        await admin.from("tab_whatsapp_conversa").update({ lembrete_enviado_em: new Date().toISOString() }).eq("id", conversa.id);
        enviados += 1;
      } catch (e) { console.error("Lembrete falhou:", (e as Error)?.message); }
    }
  }
  return json({ ok: true, enviados });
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
  const conversa = await conversaDoCliente({ db: admin, conversaDe, lojaId, telefone: tel, nome: pedido.cliente || "" });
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
    pix_tipo: c.pix_tipo || "", pix_chave: c.pix_chave || "", pix_nome: c.pix_nome || "", pix_cidade: c.pix_cidade || "",
    pix_provedor: c.pix_provedor || "chave", asaas_ambiente: c.asaas_ambiente || "", asaas_chave_pix: c.asaas_chave_pix || "", asaas_ativo_em: c.asaas_ativo_em || null,
    ritmo: c.ritmo ? c.ritmo : "natural",
    captacao_ativa: c.captacao_ativa === true, captacao_apresentacao: c.captacao_apresentacao || "", captacao_disponivel: "captacao_ativa" in c,
    lembrete_inatividade_min: minutosLembrete(c), lembrete_disponivel: "lembrete_inatividade_min" in c,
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
        let estado = await evo.estado(instancia).catch(() => "");
        if (estado !== "open") {
          // Nunca desconecta o número à toa: antes de pedir QR novo, tenta retomar a
          // sessão salva (depois de uma queda do servidor ela volta sem QR).
          await evo.reiniciar(instancia).catch(() => null);
          for (let i = 0; i < 6 && estado !== "open"; i += 1) {
            await new Promise((r) => setTimeout(r, 2500));
            estado = await evo.estado(instancia).catch(() => "");
          }
        }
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
      if (["calmo", "natural", "rapido"].includes(c.ritmo)) campos.ritmo = c.ritmo;
      if (LEMBRETE_OPCOES_MIN.includes(Number(c.lembrete_inatividade_min)) && "lembrete_inatividade_min" in (await lerConfig(lojaId) || {})) campos.lembrete_inatividade_min = Number(c.lembrete_inatividade_min);
      if (c.modelos && typeof c.modelos === "object") campos.modelos = limparModelos(c.modelos);
      if (Array.isArray(c.respostas_rapidas)) campos.respostas_rapidas = limparRespostasRapidas(c.respostas_rapidas);
      if (typeof c.pix_chave === "string") {
        // Chave Pix para o copia e cola: vazia = desliga; senão precisa bater com o tipo.
        const chave = c.pix_chave.trim();
        if (chave && !normalizarChavePix(chave, c.pix_tipo)) return json({ error: "A chave Pix não confere com o tipo escolhido." }, 400);
        campos.pix_chave = chave || null;
        campos.pix_tipo = chave ? c.pix_tipo : null;
        campos.pix_nome = String(c.pix_nome || "").trim().slice(0, 60) || null;
        campos.pix_cidade = String(c.pix_cidade || "").trim().slice(0, 40) || null;
      }
      return json({ config: publicoCfg(await gravarConfig(lojaId, campos)) });
    }

    // ── Pix integrado (Asaas, na conta da loja) ─────────────────
    case "pix_asaas_ativar": {
      const ambiente = body.ambiente === "producao" ? "producao" : "sandbox";
      const chaveApi = String(body.api_key || "").trim();
      // A chave de API é digitada pelo dono da loja e vai direto para o Vault.
      if (chaveApi) await admin.rpc("whatsapp_asaas_salvar_chave", { p_loja_id: lojaId, p_chave: chaveApi }).then((r) => { if (r.error) throw new Error(r.error.message); });
      const atual = await lerConfig(lojaId);
      if (!atual) return json({ error: "Conecte o WhatsApp antes de ativar o Pix integrado." }, 400);
      try {
        const asaas = await asaasDaLoja({ loja_id: lojaId, asaas_ambiente: ambiente });
        await asaas.conta();
        const chaves = await asaas.chavesPix();
        const escolhida = String(body.chave_pix || "").trim();
        const chavePix = escolhida && chaves.some((k: any) => k.key === escolhida) ? escolhida : chaves[0]?.key;
        if (!chavePix) return json({ error: "Cadastre uma chave Pix na sua conta Asaas (menu Pix → Minhas chaves) e tente de novo." }, 400);
        const urlWh = urlWebhookAsaas(lojaId);
        const email = String(u.user.email || "").trim();
        if (!email) return json({ error: "Seu usuário não tem e-mail para receber avisos do Asaas." }, 400);
        const lista = await asaas.webhooks().catch(() => ({ data: [] }));
        const existente = (Array.isArray(lista?.data) ? lista.data : []).find((w: any) => w?.url === urlWh);
        const dadosWh = { url: urlWh, email, token: await tokenAsaas(lojaId) };
        if (existente?.id) await asaas.atualizarWebhook(existente.id, dadosWh); else await asaas.criarWebhook(dadosWh);
        const cfg = await gravarConfig(lojaId, { pix_provedor: "asaas", asaas_ambiente: ambiente, asaas_chave_pix: chavePix, asaas_ativo_em: new Date().toISOString() });
        return json({ config: publicoCfg(cfg), chaves: chaves.map((k: any) => ({ chave: k.key, tipo: k.type })) });
      } catch (e) {
        if (e instanceof ErroAsaas) {
          const msg = e.status === 401 ? "Chave de API do Asaas inválida para o ambiente escolhido." : `Asaas: ${e.message}`;
          return json({ error: msg }, 400);
        }
        throw e;
      }
    }
    case "pix_asaas_desativar": {
      await admin.rpc("whatsapp_asaas_salvar_chave", { p_loja_id: lojaId, p_chave: "" });
      return json({ config: publicoCfg(await gravarConfig(lojaId, { pix_provedor: "chave", asaas_chave_pix: null, asaas_ativo_em: null })) });
    }
    case "cobrancas": {
      const { data } = await admin.from("tab_whatsapp_cobranca").select("id, pedido_id, provedor, valor, valor_pago, status, comprovante_url, criado_em, pago_em")
        .eq("loja_id", lojaId).order("id", { ascending: false }).limit(30);
      return json({ cobrancas: data || [] });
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
        // CRM: contato marcado como "não contatar" não recebe mensagem nova iniciada pela loja.
        const chaveCrm = chaveTelefone(tel);
        if (chaveCrm) {
          if (await naoContatar(lojaId, chaveCrm)) return json({ error: "Este contato está marcado como \"não contatar\" no CRM." }, 400);
        }
        conversa = await conversaDe(lojaId, `${tel}@s.whatsapp.net`, tel, String(body.nome || "").slice(0, 80));
      }
      await enviar(cfg, conversa, texto, "atendente");
      await admin.from("tab_whatsapp_conversa").update({ humano_ate: pausaAte(), nao_lidas: 0, precisa_equipe: false }).eq("id", conversa.id);
      if (conversa.status_atendimento === "aberta") await admin.from("tab_whatsapp_conversa").update({ status_atendimento: "em_atendimento" }).eq("id", conversa.id);
      return json({ ok: true, conversa_id: conversa.id });
    }
    case "funil_iniciar": {
      // Funil de vendas: 1ª mensagem pela tela, sempre por clique. Só o administrador geral usa o funil.
      const { data: superAdmin } = await comoUsuario.rpc("app_is_super");
      if (superAdmin !== true) return json({ error: "Só o administrador geral usa o funil de vendas." }, 403);
      const cfg = await lerConfig(lojaId);
      if (!cfg || cfg.status !== "conectado") return json({ error: "O WhatsApp da loja não está conectado." }, 400);
      const r = await agente.iniciar({ cfg, lojaId, leadId: Number(body.lead_id), texto: body.texto });
      return "erro" in r ? json({ error: r.erro }, 400) : json({ ok: true, conversa_id: r.conversa_id });
    }
    case "funil_link": {
      const { data: superAdmin } = await comoUsuario.rpc("app_is_super");
      if (superAdmin !== true) return json({ error: "Só o administrador geral usa o funil de vendas." }, 403);
      const cfg = await lerConfig(lojaId);
      if (!cfg || cfg.status !== "conectado") return json({ error: "O WhatsApp da loja não está conectado." }, 400);
      const r = await agente.enviarLink({ cfg, lojaId, leadId: Number(body.lead_id) });
      return "erro" in r ? json({ error: r.erro }, 400) : json({ ok: true, link: r.link });
    }
    case "assumir":
    case "devolver": {
      const conversa = await conversaDaLoja(body.conversa_id);
      if (!conversa) return json({ error: "Conversa não encontrada." }, 404);
      const humano_ate = body.acao === "assumir" ? pausaAte(new Date(), 8 * 60) : null;
      await admin.from("tab_whatsapp_conversa").update({ humano_ate }).eq("id", conversa.id);
      // CRM passivo (312): quem assume passa a atender; sem a coluna (312 não aplicada) nada muda.
      if (body.acao === "assumir" && conversa.status_atendimento === "aberta") await admin.from("tab_whatsapp_conversa").update({ status_atendimento: "em_atendimento" }).eq("id", conversa.id);
      return json({ ok: true, humano_ate });
    }
    case "resolver_equipe": {
      // A equipe já tratou o assunto que a IA encaminhou: tira o selo "Precisa da equipe".
      const conversa = await conversaDaLoja(body.conversa_id);
      if (!conversa) return json({ error: "Conversa não encontrada." }, 404);
      await admin.from("tab_whatsapp_conversa").update({ precisa_equipe: false }).eq("id", conversa.id);
      await registrarMensagem({ loja_id: lojaId, conversa_id: conversa.id, direcao: "saida", origem: "sistema", texto: "✓ Assunto resolvido pela equipe" });
      return json({ ok: true });
    }
    case "exibir_origem": {
      // "De onde o cliente fala" (migration 251): só o administrador geral libera/bloqueia.
      const { data: superAdmin } = await comoUsuario.rpc("app_is_super");
      if (superAdmin !== true) return json({ error: "Só o administrador geral pode liberar esta opção." }, 403);
      const cfg = await lerConfig(lojaId);
      if (!cfg) return json({ error: "Esta loja ainda não configurou o WhatsApp." }, 400);
      const liberado = body.liberado === true;
      const { error } = await admin.from("tab_whatsapp_config").update({ exibir_origem_cliente: liberado, atualizado_em: new Date().toISOString() }).eq("loja_id", lojaId);
      if (error) return json({ error: /exibir_origem_cliente|42703/.test(`${error.code} ${error.message}`) ? "Falta a atualização 251 do banco neste ambiente." : error.message }, 400);
      // Bloqueou: apaga as localizações guardadas desta loja (LGPD — minimização).
      if (!liberado) await admin.from("tab_whatsapp_conversa").update({ localizacao: null }).eq("loja_id", lojaId).not("localizacao", "is", null);
      return json({ ok: true, liberado });
    }
    case "captacao_salvar": {
      // Funil de captação (migration 311): liga/desliga a linha e guarda o texto de apresentação.
      const cfg = await lerConfig(lojaId);
      if (!cfg) return json({ error: "Esta loja ainda não configurou o WhatsApp." }, 400);
      if (!("captacao_ativa" in cfg)) return json({ error: "Falta a atualização 311 do banco neste ambiente." }, 400);
      const campos: Record<string, unknown> = { atualizado_em: new Date().toISOString() };
      if ("ativa" in body) campos.captacao_ativa = body.ativa === true;
      if ("apresentacao" in body) campos.captacao_apresentacao = String(body.apresentacao ?? "").trim().slice(0, 1500) || null;
      const { error } = await admin.from("tab_whatsapp_config").update(campos).eq("loja_id", lojaId);
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true });
    }
    case "nota_salvar": {
      // Notas internas (migration 315): recado da equipe sobre a conversa. Nunca vai ao cliente.
      const v = validarNota(body);
      if (v.erro) return json({ error: v.erro }, 400);
      const conversa = await conversaDaLoja(v.conversaId);
      if (!conversa) return json({ error: "Conversa não encontrada." }, 404);
      const { count } = await admin.from("tab_whatsapp_nota").select("id", { count: "exact", head: true }).eq("conversa_id", conversa.id);
      if ((count || 0) >= NOTAS_POR_CONVERSA_MAX) return json({ error: "Limite de notas desta conversa atingido." }, 400);
      const { data, error } = await admin.from("tab_whatsapp_nota").insert({ loja_id: lojaId, conversa_id: conversa.id, autor: v.autor, texto: v.texto })
        .select("id, autor, texto, criado_em").single();
      if (error) return json({ error: /tab_whatsapp_nota|42P01/.test(`${error.code} ${error.message}`) ? "Falta a atualização 315 do banco neste ambiente." : error.message }, 400);
      return json({ ok: true, nota: data });
    }
    case "nota_remover": {
      const v = validarRemocaoNota(body);
      if (v.erro) return json({ error: v.erro }, 400);
      const { error } = await admin.from("tab_whatsapp_nota").delete().eq("id", v.id).eq("loja_id", lojaId);
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true });
    }
    case "pesquisa_salvar": {
      // Pesquisa de satisfação (migration 314): liga/desliga, espera, texto e link de avaliação.
      const v = validarPesquisa(body);
      if (v.erro) return json({ error: v.erro }, 400);
      const cfg = await lerConfig(lojaId);
      if (!cfg) return json({ error: "Esta loja ainda não configurou o WhatsApp." }, 400);
      if (!("pesquisa_ativa" in cfg)) return json({ error: "Falta a atualização 314 do banco neste ambiente." }, 400);
      const { error } = await admin.from("tab_whatsapp_config").update({ ...v.campos, atualizado_em: new Date().toISOString() }).eq("loja_id", lojaId);
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true });
    }
    case "passivo_salvar": {
      // CRM passivo (migration 312): status, responsável, motivo da conversa e meta de resposta (SLA).
      const v = validarPassivo(body);
      if (v.erro) return json({ error: v.erro }, 400);
      const semColuna = (e: { code?: string; message?: string }) => /status_atendimento|motivo|responsavel|sla_resposta|42703/.test(`${e.code} ${e.message}`);
      if (v.conversaId !== null && Object.keys(v.campos).length > 0) {
        const conversa = await conversaDaLoja(v.conversaId);
        if (!conversa) return json({ error: "Conversa não encontrada." }, 404);
        const extra: Record<string, unknown> = {};
        // Resolvida = assunto encerrado: tira o selo "Precisa da equipe".
        if (v.campos.status_atendimento === "resolvida" && conversa.precisa_equipe) extra.precisa_equipe = false;
        const { error } = await admin.from("tab_whatsapp_conversa").update({ ...v.campos, ...extra }).eq("id", conversa.id);
        if (error) return json({ error: semColuna(error) ? "Falta a atualização 312 do banco neste ambiente." : error.message }, 400);
        if (v.campos.status_atendimento === "resolvida") {
          await registrarMensagem({ loja_id: lojaId, conversa_id: conversa.id, direcao: "saida", origem: "sistema", texto: "✓ Atendimento marcado como resolvido" });
        }
      }
      if (v.horario) {
        const { error } = await admin.from("tab_whatsapp_config").update({ ...v.horario, atualizado_em: new Date().toISOString() }).eq("loja_id", lojaId);
        if (error) return json({ error: semColuna(error) || /horario|mensagem_fora/.test(error.message) ? "Falta a atualização 313 do banco neste ambiente." : error.message }, 400);
      }
      if (v.sla !== null) {
        const { error } = await admin.from("tab_whatsapp_config").update({ sla_resposta_min: v.sla, atualizado_em: new Date().toISOString() }).eq("loja_id", lojaId);
        if (error) return json({ error: semColuna(error) ? "Falta a atualização 312 do banco neste ambiente." : error.message }, 400);
      }
      return json({ ok: true });
    }
    case "crm_salvar": {
      // CRM do WhatsApp (migration 310): anotações da equipe por contato.
      const v = validarAnotacaoCrm(body);
      if (v.erro) return json({ error: v.erro }, 400);
      const { error } = await admin.from("tab_whatsapp_crm_contato").upsert(
        { loja_id: lojaId, telefone: v.telefone, ...v.campos, atualizado_em: new Date().toISOString() },
        { onConflict: "loja_id,telefone" },
      );
      if (error) return json({ error: /tab_whatsapp_crm_contato|42P01/.test(`${error.code} ${error.message}`) ? "Falta a atualização 310 do banco neste ambiente." : error.message }, 400);
      return json({ ok: true, telefone: v.telefone });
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
      const conversa = await conversaDoCliente({ db: admin, conversaDe, lojaId, telefone: tel, nome: pedido.cliente || "" });
      await enviar(cfg, conversa, texto, "aviso", pedido.id);
      return json({ ok: true, conversa_id: conversa.id });
    }
    // ── Aviso de SEFAZ fora do ar (migration 349) ───────────────
    case "sefaz_aviso_situacao": {
      const r = await sefazAvisos.situacao(lojaId);
      return r.erro ? json({ error: r.erro }, 400) : json(r);
    }
    case "sefaz_aviso_salvar": {
      const r = await sefazAvisos.salvar(lojaId, body, u.user.email);
      return r.erro ? json({ error: r.erro }, 400) : json(r);
    }
    case "sefaz_aviso_teste": {
      const r = await sefazAvisos.teste(lojaId);
      return r.erro ? json({ error: r.erro }, 400) : json(r);
    }
    // ── Campanha do CRM (migration 336) ─────────────────────────
    case "campanha_situacao": return json(await campanhas.situacao(lojaId));
    case "campanha_previa": return json(await campanhas.previa(lojaId, body.telefones));
    case "campanha_criar": {
      const cfg = await lerConfig(lojaId);
      if (!cfg || cfg.status !== "conectado") return json({ error: "O WhatsApp da loja não está conectado." }, 400);
      const r = await campanhas.criar(lojaId, { mensagem: body.mensagem, telefones: body.telefones, segmento: body.segmento, autor: u.user.email });
      return r.erro ? json({ error: r.erro }, 400) : json({ ok: true, ...r });
    }
    case "campanha_acao": {
      const r = await campanhas.acao(lojaId, body.campanha_id, String(body.operacao || ""));
      return r.erro ? json({ error: r.erro }, 400) : json({ ok: true });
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

// O cliente abriu o link curto do cardápio (/c/<PREFIXO>/<código>). A chamada é pública:
// só marca a abertura da conversa dona do código, que é aleatório e não dá para adivinhar.
async function registrarAberturaDoLink(codigoBruto: unknown) {
  const codigo = String(codigoBruto || "");
  if (!/^[A-Za-z0-9]{6,16}$/.test(codigo)) return json({ ok: false }, 400);
  const { data: conversaDoLink } = await admin
    .from("tab_whatsapp_conversa")
    .select("id, link_aberturas")
    .eq("link_codigo", codigo)
    .maybeSingle();
  if (conversaDoLink) {
    await admin.from("tab_whatsapp_conversa").update({
      link_aberto_em: new Date().toISOString(),
      link_aberturas: (Number(conversaDoLink.link_aberturas) || 0) + 1,
    }).eq("id", conversaDoLink.id);
  }
  return json({ ok: true });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);
  const url = new URL(req.url);
  try {
    if (url.searchParams.get("acao") === "webhook") return await webhookEvolution(req, url);
    if (url.searchParams.get("acao") === "asaas") return await webhookAsaas(req, url);
    const secret = req.headers.get("x-webhook-secret");
    const body = await req.json().catch(() => ({}));
    if (secret) {
      const { data: ok } = await admin.rpc("whatsapp_validar_webhook", { p_secret: secret });
      if (ok !== true) return json({ ok: false }, 401);
      if (body?.evento === "lembretes_inatividade") return await lembretesInatividade();
      if (body?.evento === "pesquisas_satisfacao") return await pesquisasSatisfacao();
      if (body?.evento === "recuperar_mensagens") return await recuperarMensagens();
      if (body?.evento === "agente_vendas") return json({ ok: true, ...(await agente.rotina()) });
      if (body?.evento === "campanhas") return json({ ok: true, ...(await campanhas.rotina()) });
      if (body?.evento === "avisos_sefaz") return json({ ok: true, ...(await sefazAvisos.rotina()), fiscal: await fiscalAvisos.rotina().catch(() => null) });
      if (body?.evento === "itens_pedido") return await eventoItensPedido(body);
      return await eventoPedido(body);
    }
    if (body?.acao === "link_aberto") return await registrarAberturaDoLink(body.codigo);
    return await painel(req, body);
  } catch (e) {
    const status = e instanceof ErroEvolution && e.status >= 500 ? 503 : 500;
    console.error("whatsapp-evolution:", (e as Error)?.message);
    return json({ error: (e as Error)?.message || "Erro inesperado." }, status);
  }
});

// ════════════════════════════════════════════════════════════
//  WhatsApp automático — regras PURAS do robô (sem Deno/IO).
//  Usado pela Edge Function whatsapp-evolution e testado pelo vitest
//  (tests/whatsapp/robo.test.js).
//
//  Responsável por: ler o webhook da Evolution API, decidir se o robô
//  responde, entender intenções simples (cardápio, status, atendente),
//  montar as respostas do robô sem IA e os avisos de status do pedido.
// ════════════════════════════════════════════════════════════

export const PAUSA_ATENDENTE_MIN = 120; // atendente humano assumiu → robô fica quieto
export const LIMITE_HISTORICO = 20;     // mensagens guardadas para a IA
export const HISTORICO_EXPIRA_H = 6;    // conversa parada há mais tempo recomeça do zero

const brl = (n) => Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Número do pedido para o cliente: "#27" (curto, migration 247) ou o PED- antigo. */
export function rotuloPedido(p) {
  const n = Number(p?.numero);
  return Number.isInteger(n) && n > 0 ? `#${n}` : String(p?.id || "");
}

/** Só dígitos, com DDI 55 quando vier só DDD + número. */
export function normalizarTelefone(valor) {
  const d = String(valor ?? "").split("@")[0].split(":")[0].replace(/\D/g, "");
  if (!d) return "";
  if (d.length === 10 || d.length === 11) return `55${d}`;
  return d;
}

/** Telefone salvo no pedido (padrão do cardápio: DDD + número, sem 55). */
export function telefoneDoPedido(numeroWhatsapp) {
  const d = normalizarTelefone(numeroWhatsapp);
  return d.startsWith("55") && (d.length === 12 || d.length === 13) ? d.slice(2) : d;
}

function textoDaMensagem(m) {
  if (!m || typeof m !== "object") return "";
  return String(
    m.conversation
    || m.extendedTextMessage?.text
    || m.imageMessage?.caption
    || m.videoMessage?.caption
    || m.buttonsResponseMessage?.selectedDisplayText
    || m.listResponseMessage?.title
    || m.templateButtonReplyMessage?.selectedDisplayText
    || ""
  ).trim();
}

/**
 * Localização que o próprio cliente compartilhou (locationMessage /
 * liveLocationMessage). null quando não há coordenada válida.
 */
export function localizacaoDaMensagem(m) {
  const l = m?.locationMessage || m?.liveLocationMessage;
  if (!l || typeof l !== "object") return null;
  const lat = Number(l.degreesLatitude);
  const lng = Number(l.degreesLongitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) return null;
  return {
    lat: Math.round(lat * 1e6) / 1e6,
    lng: Math.round(lng * 1e6) / 1e6,
    nome: String(l.name || "").trim().slice(0, 120),
    endereco: String(l.address || "").trim().slice(0, 200),
  };
}

/**
 * Normaliza o corpo do webhook da Evolution API v2.
 * Retorna null quando não é algo que o robô trate.
 */
export function lerWebhook(body) {
  if (!body || typeof body !== "object") return null;
  const evento = String(body.event || "").toLowerCase().replace(/_/g, ".");
  const instancia = String(body.instance || body.instanceName || "");

  if (evento === "connection.update") {
    const estado = String(body.data?.state || body.data?.status || "").toLowerCase();
    return { tipo: "conexao", instancia, estado, numero: normalizarTelefone(body.data?.wuid || body.sender || ""), motivo: Number(body.data?.statusReason) || 0 };
  }
  if (evento === "qrcode.updated") {
    const q = body.data?.qrcode || body.data || {};
    const b = String(q.base64 || "");
    return { tipo: "qrcode", instancia, base64: b ? (b.startsWith("data:") ? b : `data:image/png;base64,${b}`) : "" };
  }
  if (evento !== "messages.upsert") return null;

  const d = Array.isArray(body.data) ? body.data[0] : body.data;
  const key = d?.key || {};
  const jid = String(key.remoteJid || "");
  if (!jid || jid.endsWith("@g.us") || jid.endsWith("@broadcast") || jid.endsWith("@newsletter")) return null;

  // Endereçamento @lid: o número real vem em remoteJidAlt/senderPn (Baileys recente).
  const alt = String(key.remoteJidAlt || key.senderPn || d?.senderPn || "");
  const telefone = jid.endsWith("@s.whatsapp.net") ? normalizarTelefone(jid) : normalizarTelefone(alt);

  const texto = textoDaMensagem(d?.message);
  const tipoMidia = d?.messageType || Object.keys(d?.message || {})[0] || "";
  return {
    tipo: "mensagem",
    instancia,
    jid,
    telefone,
    nome: String(d?.pushName || "").trim().slice(0, 80),
    texto: texto.slice(0, 2000),
    deMim: key.fromMe === true,
    id: String(key.id || ""),
    semTexto: !texto,
    midia: tipoMidia,
    localizacao: localizacaoDaMensagem(d?.message),
    // Áudio/mídia: com o webhook em base64 a Evolution já manda o arquivo junto
    // (ela não guarda as mensagens). `bruta` é a reserva para baixar depois.
    midiaBase64: String(d?.message?.base64 || ""),
    mimetype: String((d?.message?.audioMessage || d?.message?.pttMessage || {}).mimetype || ""),
    bruta: d?.message ? { key, message: Object.fromEntries(Object.entries(d.message).filter(([k]) => k !== "base64")) } : null,
  };
}

/** Robô parado porque um atendente humano está conversando? */
export function roboPausado(conversa, agora = new Date()) {
  const ate = conversa?.humano_ate ? new Date(conversa.humano_ate) : null;
  return Boolean(ate && ate.getTime() > agora.getTime());
}

export function pausaAte(agora = new Date(), minutos = PAUSA_ATENDENTE_MIN) {
  return new Date(agora.getTime() + minutos * 60_000).toISOString();
}

const sem = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Intenções simples, usadas pelo robô sem IA (e como atalho com IA). */
/**
 * Intenção da mensagem. Números soltos ("1", "2", "3") só valem como atalho do
 * menu do ROBÔ quando a última mensagem enviada foi esse menu — se a IA tinha
 * mostrado outra lista numerada (ex.: 3 = comer aqui), o número é da lista dela.
 */
export function detectarIntencao(texto, { menuRobo = true } = {}) {
  const t = sem(texto).trim();
  if (!t) return "vazio";
  if (/\b(atendente|humano|pessoa|falar com (alguem|voce|voces|o dono|a loja)|gerente)\b/.test(t) || (menuRobo && t === "3")) return "atendente";
  if (/\b(status|meu pedido|cade|onde esta|acompanhar|ja saiu|demora|previsao)\b/.test(t) || (menuRobo && t === "2")) return "status";
  if (/\b(cardapio|menu|pedir|quero pedir|fazer (um )?pedido|link|catalogo|precos?)\b/.test(t) || (menuRobo && t === "1")) return "cardapio";
  if (/^(oi+|ola|opa|bom dia|boa tarde|boa noite|e ai|eai|hello|hi|ei)\b/.test(t)) return "saudacao";
  return "outro";
}

/** A mensagem enviada é o menu numerado do robô (1 cardápio · 2 pedido · 3 equipe)? */
export function ehMenuRobo(texto) {
  return /\*3\*\s*(—|-|para)\s*falar/i.test(String(texto || ""));
}

/**
 * Tipo de mensagem SEM texto: áudio, imagem/vídeo/figurinha, documento,
 * localização — ou "ignorar" (reação, enquete, mensagem interativa/de sistema,
 * protocolo): essas não pedem resposta e nunca viram "não consegui ouvir o áudio".
 */
export function categoriaMidia(midia) {
  const m = String(midia || "");
  if (/audio|ptt/i.test(m)) return "audio";
  if (/location/i.test(m)) return "localizacao";
  if (/image|video|sticker/i.test(m)) return "imagem";
  if (/document/i.test(m)) return "documento";
  if (/contact/i.test(m)) return "contato";
  return "ignorar";
}

/** tab_pedidos grava pedido novo como "recebido" (versões antigas: "pendente"). */
export function statusNormalizado(status) {
  return status === "recebido" ? "pendente" : String(status || "");
}

/** Mensagem de resumo que o cardápio abre no WhatsApp do cliente ("*PEDIDO PED-123*"). */
export function pedidoDaMensagem(texto) {
  const m = String(texto || "").match(/\bPEDIDO\s+\*?([A-Z]{2,6}-[A-Za-z0-9-]{2,30})\*?/);
  return m ? m[1] : null;
}

export function textoPedidoConfirmado({ pedido, loja }) {
  const rotulo = ROTULO_STATUS[pedido?.status] || pedido?.status || "recebido";
  return [
    `✅ *${loja?.nome || "A loja"}* já registrou seu pedido *${rotuloPedido(pedido)}*.`,
    `Situação agora: *${rotulo}*.`,
    "",
    "Vou te avisando por aqui a cada etapa. Para falar com alguém da equipe, responda *3*.",
  ].join("\n");
}

/** Link de acompanhamento do pedido (migration 309): abre o mapa do entregador, sem login. */
export function linkAcompanhamento(origem, pedidoId, token) {
  const base = String(origem || "https://pedidoprime.com.br").replace(/\/+$/, "");
  if (!pedidoId || !/^[0-9a-f]{24}$/.test(String(token || ""))) return "";
  return `${base}/cardapio/acompanhar?p=${encodeURIComponent(pedidoId)}&k=${token}`;
}

export function linkCardapio(origem, prefixo, codigo = "") {
  const base = String(origem || "https://pedidoprime.com.br").replace(/\/+$/, "");
  const identificador = String(prefixo || "");
  // Link curto da conversa (/c/<PREFIXO>/<código>): assim sabemos quando o cliente abre.
  const podeUsarLinkCurto = Boolean(codigo)
    && /^[A-Za-z0-9_-]{1,20}$/.test(identificador)
    && /^[A-Za-z0-9]{6,16}$/.test(codigo);
  return podeUsarLinkCurto
    ? `${base}/c/${identificador}/${codigo}`
    : `${base}/cardapio?e=${encodeURIComponent(identificador)}`;
}

// Sem i, l, o, I, O, 0 e 1, que se confundem na leitura.
const ALFABETO_DO_CODIGO = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const TAMANHO_DO_CODIGO = 8;

/** Código aleatório do link curto (8 letras e números, sem caracteres ambíguos). */
export function novoCodigoLink(aleatorio = () => Math.random()) {
  const letras = [];
  for (let i = 0; i < TAMANHO_DO_CODIGO; i += 1) {
    const posicao = Math.floor(aleatorio() * ALFABETO_DO_CODIGO.length) % ALFABETO_DO_CODIGO.length;
    letras.push(ALFABETO_DO_CODIGO[posicao]);
  }
  return letras.join("");
}

export function textoBoasVindas({ loja, link, mensagem, comIa }) {
  const nome = loja?.nome || "nossa loja";
  const intro = String(mensagem || "").trim() || `Olá! 👋 Bem-vindo(a) à *${nome}*.`;
  const linhas = [intro, ""];
  if (comIa) {
    linhas.push("Pode me dizer aqui mesmo o que deseja pedir que eu monto o pedido para você. 😊", "");
    linhas.push(`Se preferir ver fotos e escolher sozinho(a), o cardápio está aqui:\n${link}`);
  } else {
    linhas.push(`📲 Faça seu pedido pelo cardápio digital:\n${link}`, "");
    linhas.push("Responda com:", "*1* — Ver o cardápio", "*2* — Status do meu pedido", "*3* — Falar com um atendente");
  }
  return linhas.join("\n");
}

export const ROTULO_STATUS = {
  pendente: "Recebido — aguardando preparo",
  recebido: "Recebido — aguardando preparo",
  preparando: "Em preparo",
  finalizado: "Pronto",
  entregue: "Entregue",
  cancelado: "Cancelado",
};

function tipoEntrega(mesa) {
  const m = String(mesa || "");
  if (/entrega|delivery/i.test(m)) return "entrega";
  if (/retirada/i.test(m)) return "retirada";
  if (/^externo/i.test(m)) return "local";
  return "mesa";
}

export function textoStatusPedidos(pedidos) {
  const lista = (Array.isArray(pedidos) ? pedidos : []).filter(Boolean).slice(0, 3);
  if (!lista.length) return "Não encontrei pedidos recentes neste número. Se pediu por outro telefone, me envie o número do pedido.";
  return ["*Seus pedidos recentes:*", ...lista.map((p) => `• Pedido *${rotuloPedido(p)}* — ${ROTULO_STATUS[p.status] || p.status}${p.status_pagamento === "pago" ? " · pago" : ""}`)].join("\n");
}

/**
 * Total dos itens gravados, cada um arredondado ao centavo, como no caixa e no banco.
 * Cópia de src/lib/valorDoItem.js: a função publicada só leva os arquivos desta pasta
 * (tests/whatsapp/robo.test.js confere que as duas dão o mesmo valor).
 */
export function totalItens(itens) {
  const centavos = (preco, quantidade) => {
    const p = Math.round((Number(preco) || 0) * 1e4);
    const q = Math.round((Number(quantidade) || 0) * 1e4);
    return Math.round((p * q) / 1e6);
  };
  return (Array.isArray(itens) ? itens : []).reduce((s, i) => s + centavos(i?.price, i?.quantity), 0) / 100;
}

/**
 * Mensagens automáticas de status — textos padrão, editáveis por loja
 * (tab_whatsapp_config.modelos, migration 243). Marcadores aceitos:
 * {cliente} {pedido} {loja} {total} {itens} {motivo}. Linha que ficar só
 * com um marcador vazio ({itens}/{total}/{motivo}) é removida.
 */
export const MODELOS_AVISO = Object.freeze([
  { chave: "pendente", rotulo: "Pedido recebido",
    padrao: "✅ *{loja}* recebeu seu pedido *{pedido}*.\n\n{itens}\n\n{total}\n\nVou te avisando por aqui a cada etapa." },
  { chave: "preparando", rotulo: "Em preparo",
    padrao: "👨‍🍳 Seu pedido *{pedido}* está em preparo." },
  { chave: "pronto_entrega", rotulo: "Pronto · entrega",
    padrao: "🛵 Seu pedido *{pedido}* está pronto e vai sair para entrega." },
  { chave: "saiu_entrega", rotulo: "Saiu para entrega (com o link do mapa)",
    padrao: "🛵 Seu pedido *{pedido}* saiu para entrega{entregador}!\n\nAcompanhe no mapa: {link}\n\nCódigo de entrega: *{codigo}* — informe ao entregador quando receber." },
  { chave: "pronto_retirada", rotulo: "Pronto · retirada",
    padrao: "🛍️ Seu pedido *{pedido}* está pronto para retirada no balcão." },
  { chave: "pronto_local", rotulo: "Pronto · consumo no local",
    padrao: "🍽️ Seu pedido *{pedido}* está pronto!" },
  { chave: "entregue", rotulo: "Entregue",
    padrao: "🙌 Pedido *{pedido}* entregue. Obrigado pela preferência — bom apetite!" },
  { chave: "cancelado", rotulo: "Cancelado",
    padrao: "❌ Seu pedido *{pedido}* foi cancelado.\n{motivo}\nSe precisar, responda esta mensagem." },
  { chave: "pagamento_pendente", rotulo: "Pagamento pendente (pedido pronto, ainda não pago)",
    padrao: "Oi, {cliente}! 😊 Seu pedido *{pedido}* já está pronto.\nSó falta confirmar o pagamento de *{valor}*{forma}.\nAssim que o pagamento for confirmado, liberamos seu pedido. Qualquer dúvida, é só responder aqui." },
]);
export const MARCADORES_AVISO = ["{cliente}", "{pedido}", "{loja}", "{total}", "{valor}", "{forma}", "{itens}", "{motivo}", "{entregador}", "{link}", "{codigo}"];

/** Retirada/entrega ainda não paga: só pode ser liberada depois do pagamento. */
export function pedidoAguardandoPagamento(pedido) {
  const tipo = tipoEntrega(pedido?.mesa);
  return (tipo === "entrega" || tipo === "retirada") && pedido?.status_pagamento !== "pago";
}

/** Linha amigável acrescentada ao aviso de "pronto" quando ainda falta pagar. */
export function linhaPagamentoPendente(pedido) {
  const total = totalItens(pedido?.itens);
  const forma = String(pedido?.pagamento_forma || "").trim();
  return `💳 Falta só confirmar o pagamento${total > 0 ? ` de *${brl(total)}*` : ""}${forma ? ` (${forma})` : ""}. Assim que confirmar, liberamos seu pedido.`;
}

/** Chave do modelo para o status + modalidade do pedido (null = sem aviso). */
export function chaveAviso(status, mesa) {
  const tipo = tipoEntrega(mesa);
  if (tipo === "mesa") return null;
  // Despacho (migration 309): o pedido continua "finalizado", mas saiu com o entregador.
  if (status === "saiu_entrega") return tipo === "entrega" ? "saiu_entrega" : null;
  if (status === "finalizado") return `pronto_${tipo}`;
  const st = statusNormalizado(status);
  return ["pendente", "preparando", "entregue", "cancelado"].includes(st) ? st : null;
}

export function aplicarModelo(modelo, valores) {
  const linhas = String(modelo || "").split("\n").filter((linha) => {
    const t = linha.trim();
    if (["{itens}", "{total}", "{motivo}"].some((m) => t === m && !valores[m.slice(1, -1)])) return false;
    // Linha com {link} ou {codigo} sem valor (ex.: link ainda indisponível) sai inteira.
    return !["link", "codigo"].some((k) => t.includes(`{${k}}`) && !valores[k]);
  });
  return linhas.join("\n")
    .replace(/\{(cliente|pedido|loja|total|valor|forma|itens|motivo|entregador|link|codigo)\}/g, (_, k) => String(valores[k] ?? ""))
    .replace(/Oi, !/g, "Oi!")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Aviso automático de mudança de status. Retorna null quando o status
 * não gera aviso (ex.: mesa — o cliente está na loja).
 */
function valoresDoPedido(pedido, loja, extras = {}) {
  const total = totalItens(pedido?.itens);
  const motivo = String(pedido?.motivo_cancelamento || "").trim();
  const forma = String(pedido?.pagamento_forma || "").trim();
  return {
    cliente: String(pedido?.cliente || "").trim().split(/\s+/)[0] || "",
    pedido: rotuloPedido(pedido),
    loja: loja?.nome || "a loja",
    itens: (Array.isArray(pedido?.itens) ? pedido.itens : []).slice(0, 15)
      .map((i) => `• ${Number(i?.quantity) || 1}x ${i?.name || "Item"}`).join("\n"),
    total: total > 0 ? `Total: *${brl(total)}*` : "",
    valor: total > 0 ? brl(total) : "seu pedido",
    forma: forma ? ` (${forma})` : "",
    motivo: motivo ? `Motivo: ${motivo}` : "",
    entregador: String(pedido?.entregador_nome || "").trim() ? ` com ${String(pedido.entregador_nome).trim()}` : "",
    codigo: String(pedido?.codigo_entrega || "").trim(),
    link: String(extras.link || "").trim(),
  };
}

export function textoAvisoStatus({ status, pedido, loja, modelos = {}, link = "" }) {
  const chave = chaveAviso(status, pedido?.mesa);
  if (!chave) return null;
  const padrao = MODELOS_AVISO.find((m) => m.chave === chave)?.padrao || "";
  const personalizado = String(modelos?.[chave] || "").trim();
  const texto = aplicarModelo(personalizado || padrao, valoresDoPedido(pedido, loja, { link }));
  // Pronto (retirada/entrega) ainda sem pagamento: já avisa, com carinho, que falta pagar.
  if ((chave === "pronto_entrega" || chave === "pronto_retirada") && pedidoAguardandoPagamento(pedido)) {
    return `${texto}\n\n${linhaPagamentoPendente(pedido)}`;
  }
  return texto;
}

/** Lembrete amigável quando a equipe tenta liberar um pedido ainda não pago. */
export function textoLembretePagamento({ pedido, loja, modelos = {} }) {
  const personalizado = String(modelos?.pagamento_pendente || "").trim();
  const padrao = MODELOS_AVISO.find((m) => m.chave === "pagamento_pendente").padrao;
  return aplicarModelo(personalizado || padrao, valoresDoPedido(pedido, loja));
}

/** Resumo de uma linha para a lista de conversas do atendimento. */
export function previaMensagem(texto, max = 90) {
  const t = String(texto || "").replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

/** Valida/limpa o que o painel manda salvar (modelos e respostas rápidas). */
export function limparModelos(entrada) {
  const out = {};
  for (const { chave } of MODELOS_AVISO) {
    const v = String(entrada?.[chave] ?? "").trim().slice(0, 1000);
    if (v) out[chave] = v;
  }
  return out;
}

export function limparRespostasRapidas(lista) {
  return (Array.isArray(lista) ? lista : [])
    .map((r) => ({ titulo: String(r?.titulo || "").trim().slice(0, 40), texto: String(r?.texto || "").trim().slice(0, 1000) }))
    .filter((r) => r.titulo && r.texto)
    .slice(0, 30);
}

/** Histórico curto para a IA (só texto; expira após horas sem conversa). */
export function historicoAtual(conversa, agora = new Date()) {
  const h = Array.isArray(conversa?.historico) ? conversa.historico : [];
  const ultima = conversa?.ultima_msg_em ? new Date(conversa.ultima_msg_em) : null;
  if (ultima && agora.getTime() - ultima.getTime() > HISTORICO_EXPIRA_H * 3600_000) return [];
  return h.filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content);
}

export function acrescentarHistorico(historico, ...novas) {
  const out = [...(Array.isArray(historico) ? historico : []), ...novas.filter((m) => m && m.content)];
  let corte = out.slice(-LIMITE_HISTORICO);
  while (corte.length && corte[0].role !== "user") corte = corte.slice(1); // API exige começar por user
  return corte;
}

/** Nome da instância na Evolution (separado por ambiente e loja). */
export function nomeInstancia(prefixoAmbiente, lojaId) {
  const p = String(prefixoAmbiente || "pp").toLowerCase().replace(/[^a-z0-9-]/g, "") || "pp";
  return `${p}-loja-${Number(lojaId)}`;
}

export function lojaDaInstancia(prefixoAmbiente, instancia) {
  const m = String(instancia || "").match(/-loja-(\d+)$/);
  if (!m) return null;
  return nomeInstancia(prefixoAmbiente, m[1]) === instancia ? Number(m[1]) : null;
}

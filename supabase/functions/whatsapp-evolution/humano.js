// ════════════════════════════════════════════════════════════
//  WhatsApp automático — atendimento HUMANIZADO (regras puras, sem IO).
//  Testado em tests/whatsapp/humano.test.js.
//
//  • Nome: como o cliente quer ser chamado (cadastro do CRM ou o que ele
//    disser — "pode me chamar de Ju" vale a qualquer momento).
//  • Link do cardápio: no máximo de tempos em tempos, nunca em toda mensagem.
//  • Formatação no padrão do WhatsApp (negrito com *um asterisco*, parágrafos
//    curtos, sem markdown de site).
//  • Tempo de "digitando…" proporcional ao tamanho da resposta.
// ════════════════════════════════════════════════════════════

export const LINK_INTERVALO_MIN = 120; // reenviar o link do cardápio só depois de 2 h

/**
 * Junta as mensagens que o cliente mandou em sequência num único texto para a
 * IA. Uma mensagem sozinha segue como veio; mais de uma sai numerada, para
 * que cada pedido ou pergunta tenha a sua resposta.
 */
export function juntarMensagensTurno(mensagens) {
  const textos = (mensagens || []).map((mensagem) => String(mensagem || "").trim()).filter(Boolean);
  if (textos.length > 1) return textos.map((texto, indice) => `(${indice + 1}) ${texto}`).join("\n\n");
  return textos[0] || "";
}

// Palavras genéricas que não identificam o assunto de um alerta.
const PALAVRAS_GENERICAS = new Set([
  "cliente", "quer", "saber", "pediu", "equipe", "loja", "hoje", "para", "pela", "pelo", "sobre",
  "confirmar", "verificar", "pedido", "pedidos",
]);

/** Palavras do ASSUNTO de um texto: sem acento, com mais de 3 letras, sem número nem palavra genérica. */
function palavrasDoAssunto(texto) {
  const semAcento = String(texto || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const candidatas = semAcento.split(/[^a-z0-9]+/);
  return new Set(candidatas.filter((palavra) => (
    palavra.length > 3 && !/^\d+$/.test(palavra) && !PALAVRAS_GENERICAS.has(palavra)
  )));
}

/**
 * Diz se dois motivos de "chamar a equipe" tratam do mesmo assunto, ou seja,
 * se têm palavras relevantes em comum. Serve para não repetir o aviso sobre o
 * que já foi avisado e, ao mesmo tempo, deixar passar um assunto novo (depois
 * de "tem oferta hoje?", um "quero cancelar meu pedido").
 */
export function mesmoAssunto(a, b) {
  const palavrasA = palavrasDoAssunto(a);
  const palavrasB = palavrasDoAssunto(b);
  if (palavrasA.size === 0 || palavrasB.size === 0) return false;
  const emComum = [...palavrasA].filter((palavra) => palavrasB.has(palavra)).length;
  return emComum / Math.min(palavrasA.size, palavrasB.size) >= 0.5;
}

const semAcento = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Palavras que NÃO são nome (respostas comuns que poderiam parecer um nome curto).
const NAO_NOME = new Set([
  "oi", "ola", "opa", "eai", "e ai", "bom dia", "boa tarde", "boa noite", "sim", "nao", "ok", "okay", "obrigado", "obrigada",
  "valeu", "blz", "beleza", "cardapio", "menu", "pedido", "status", "atendente", "quero", "quero pedir", "tudo bem", "td bem",
  "tudo", "certo", "isso", "pode ser", "claro", "nada", "ninguem", "teste", "hamburguer", "lanche", "pizza", "combo", "bebida",
  "entrega", "retirada", "pix", "cartao", "dinheiro", "hello", "hi", "ei", "obg", "vlw", "show", "top", "legal", "aham", "uhum",
]);

/** Primeira letra maiúscula em cada parte do nome ("ANA maria" → "Ana Maria"; "de/da/dos" ficam minúsculos). */
export function capitalizarNome(nome) {
  return String(nome || "").trim().replace(/\s+/g, " ").toLowerCase()
    .split(" ")
    .map((p, i) => (i > 0 && ["de", "da", "do", "das", "dos", "e"].includes(p) ? p : p.charAt(0).toUpperCase() + p.slice(1)))
    .join(" ");
}

function nomeValido(n) {
  const t = String(n || "").trim();
  if (t.length < 2 || t.length > 30) return false;
  if (!/^[A-Za-zÀ-ÿ' ]+$/.test(t)) return false;
  if (t.split(/\s+/).length > 3) return false;
  return !NAO_NOME.has(semAcento(t));
}

/**
 * Nome dito explicitamente em qualquer momento da conversa:
 * "me chamo Ana", "meu nome é Ana", "pode me chamar de Ju", "me chama de Ju", "sou o Pedro".
 */
export function nomeDitoNaMensagem(texto) {
  const t = String(texto || "").trim();
  const m = t.match(/(?:pode\s+me\s+chamar\s+de|me\s+chama(?:r)?\s+de|prefiro\s+ser\s+chamad[oa]\s+de|meu\s+nome\s+(?:é|e)|me\s+chamo|eu\s+sou\s+(?:o|a)|sou\s+(?:o|a))\s+([A-Za-zÀ-ÿ']+(?:\s+[A-Za-zÀ-ÿ']+){0,2})/i);
  if (!m) return null;
  const nome = m[1].replace(/\s+(e|mas|por favor|pfv|pf)\b.*$/i, "").trim();
  return nomeValido(nome) ? capitalizarNome(nome) : null;
}

/** Resposta curta logo depois de perguntarmos o nome ("Marco", "é o Marco", "Marco Antunes"). */
export function nomeComoResposta(texto) {
  const dito = nomeDitoNaMensagem(texto);
  if (dito) return dito;
  const t = String(texto || "").trim().replace(/^(é|e)\s+(o|a)\s+/i, "").replace(/[.!😊🙂👋]+$/u, "").trim();
  return nomeValido(t) ? capitalizarNome(t) : null;
}

/** Como chamar o cliente: o que ele pediu > nome do cadastro (primeiro nome). */
export function nomeDeTratamento({ conversa, cliente } = {}) {
  const preferido = String(conversa?.nome_preferido || "").trim();
  if (preferido) return preferido;
  const cadastro = String(cliente?.nome || "").trim();
  if (cadastro && cadastro.toLowerCase() !== "cliente") return capitalizarNome(cadastro.split(/\s+/)[0]);
  return null;
}

/** Já mandamos o link do cardápio há pouco? */
export function linkRecente(conversa, agora = new Date(), minutos = LINK_INTERVALO_MIN) {
  const t = conversa?.link_enviado_em ? new Date(conversa.link_enviado_em).getTime() : 0;
  return Boolean(t && agora.getTime() - t < minutos * 60_000);
}

const PADRAO_LINK_CARDAPIO = /\/cardapio\?e=|\/c\/[A-Za-z0-9_-]+\/[A-Za-z0-9]{6,16}/;

export const contemLinkCardapio = (texto) => PADRAO_LINK_CARDAPIO.test(String(texto || ""));

/**
 * Situação do link do cardápio nesta conversa. A IA usa o valor para decidir
 * se oferece o link outra vez:
 *  "nunca"      — o link ainda não foi enviado;
 *  "recente"    — foi enviado há pouco (não repetir);
 *  "aberto"     — o cliente abriu o cardápio pelo link;
 *  "nao_aberto" — foi enviado há um tempo e ele não abriu (dá para oferecer de novo, com contexto).
 */
export function situacaoLink(conversa, agora = new Date()) {
  const comoData = (valor) => (valor ? new Date(valor) : null);
  const enviado = comoData(conversa?.link_enviado_em);
  const aberto = comoData(conversa?.link_aberto_em);
  if (aberto && (!enviado || aberto >= enviado)) return { situacao: "aberto", desde: aberto };
  if (!enviado) return { situacao: "nunca", desde: null };
  const situacao = linkRecente(conversa, agora) ? "recente" : "nao_aberto";
  return { situacao, desde: enviado };
}

/**
 * Formatação final no padrão do WhatsApp (a IA às vezes escreve como site):
 * **negrito** → *negrito*, títulos "# ..." → *...*, [texto](url) → texto: url,
 * espaços sobrando e linhas em branco demais.
 */
export function formatarWhatsapp(texto) {
  return String(texto || "")
    .replace(/\r\n/g, "\n")
    .replace(/\*\*(.+?)\*\*/g, "*$1*")
    .replace(/__(.+?)__/g, "_$1_")
    .replace(/^#{1,6}\s*(.+)$/gm, "*$1*")
    .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, "$1: $2")
    .replace(/^\s*[-–]\s+/gm, "• ")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Ritmos das respostas automáticas, escolhidos por loja (migration 250).
 *   agruparMs: espera para juntar mensagens seguidas do cliente;
 *   digitando*: duração do "digitando…" (mínimo, máximo e ms por caractere).
 * O tempo que a IA leva para pensar (de 4 a 10 s, em média) não entra aqui.
 */
export const RITMOS = Object.freeze(Object.fromEntries([
  ["rapido", { rotulo: "Rápido", agruparMs: 1500, digitandoMin: 500, digitandoMax: 2500, porCaractere: 8 }],
  ["natural", { rotulo: "Natural", agruparMs: 2500, digitandoMin: 1200, digitandoMax: 6500, porCaractere: 22 }],
  ["calmo", { rotulo: "Calmo", agruparMs: 4000, digitandoMin: 2000, digitandoMax: 9000, porCaractere: 32 }],
]));

/** Ritmo pelo nome; se o nome não existir, vale o "natural". */
export function ritmoDe(nome) {
  const configurado = RITMOS[nome];
  return configurado || RITMOS.natural;
}

/** Quantos ms mostrar "digitando…" antes de enviar, para parecer uma pessoa escrevendo. */
export function tempoDigitando(texto, ritmo = "natural") {
  const { digitandoMin, digitandoMax, porCaractere } = ritmoDe(ritmo);
  const proporcional = digitandoMin + String(texto || "").length * porCaractere;
  return Math.min(Math.max(proporcional, digitandoMin), digitandoMax);
}

/** Saudação conforme o horário (fuso da loja). */
export function saudacaoDoHorario(agora = new Date(), fuso = "America/Sao_Paulo") {
  const h = Number(agora.toLocaleString("en-US", { timeZone: fuso, hour: "2-digit", hour12: false }));
  if (h >= 5 && h < 12) return "Bom dia";
  if (h >= 12 && h < 18) return "Boa tarde";
  return "Boa noite";
}

// ── Textos do robô SEM IA (também humanizados) ────────────────

export function boasVindasRobo({ loja, nome, link, mostrarLink, perguntarNome, mensagem, agora, sugestoes = [] }) {
  const nomeLoja = loja?.nome || "nossa loja";
  const ola = nome ? `${saudacaoDoHorario(agora)}, ${nome}! 😊` : `${saudacaoDoHorario(agora)}! 😊`;
  const intro = String(mensagem || "").trim() || `Aqui é da *${nomeLoja}*. Que bom falar com você!`;
  const partes = [`${ola}\n${intro}`];
  const sug = (Array.isArray(sugestoes) ? sugestoes : []).filter(Boolean).slice(0, 3);
  if (sug.length) partes.push(`Os queridinhos da casa hoje:\n${sug.map((s) => `• ${s}`).join("\n")}`);
  if (perguntarNome) partes.push("Antes de tudo: como você gostaria de ser chamado(a)?");
  if (mostrarLink && link) partes.push(convitePagina(link));
  partes.push("Se preferir, me responda com:\n*1* — Ver o cardápio\n*2* — Acompanhar meu pedido\n*3* — Falar com alguém da equipe");
  return partes.join("\n\n");
}

export function textoNomeRegistrado(nome, { link, mostrarLink } = {}) {
  const partes = [`Prazer, ${nome}! 😊 Vou te chamar assim. Se quiser mudar, é só me dizer "pode me chamar de ...".`];
  if (mostrarLink && link) partes.push(convitePagina(link));
  partes.push("Posso te ajudar em algo? Responda *1* para o cardápio, *2* para acompanhar um pedido ou *3* para falar com a equipe.");
  return partes.join("\n\n");
}

export function textoNomeAlterado(nome) {
  return `Combinado, ${nome}! 😊 A partir de agora vou te chamar assim.`;
}

/**
 * Convite elegante para a página de pedidos. O WhatsApp não aceita "texto com
 * link escondido": o endereço vai sozinho na última linha e o próprio WhatsApp
 * mostra o cartão de prévia (título e imagem da página) — o visual fica limpo.
 */
export function convitePagina(link) {
  return `🛒 *Faça seu pedido pela nossa página* — com fotos, preços e promoções:\n${link}`;
}

export function textoCardapioRobo({ nome, link }) {
  return `${nome ? `Claro, ${nome}! ` : "Claro! "}É rapidinho escolher por lá e você acompanha tudo por aqui. 😊\n\nSe precisar de ajuda, é só me chamar.\n\n${convitePagina(link)}`;
}

export function textoAudioSemTranscricao(nome) {
  return `${nome ? `${nome}, ` : ""}desculpa, por aqui eu ainda não consigo ouvir áudios 🙏\n\nVocê pode me escrever o que precisa? Vou te responder rapidinho.`;
}

export function textoImagemRecebida(nome) {
  return `Recebi sua imagem${nome ? `, ${nome}` : ""}! 😊\n\nPara eu te ajudar direitinho, pode me contar por escrito o que você precisa?`;
}

export function textoChamandoEquipe(nome) {
  return `${nome ? `Certo, ${nome}! ` : "Certo! "}Já chamei alguém da nossa equipe. 🙋\n\nEm instantes uma pessoa continua o atendimento por aqui. Obrigado pela paciência!`;
}

export function textoNaoEntendiRobo({ nome }) {
  return `${nome ? `${nome}, ` : ""}não tenho certeza se entendi direitinho 😅\n\nVou pedir para alguém da equipe verificar e te responder por aqui, tá bom? Se preferir, responda *1* para ver o cardápio.`;
}

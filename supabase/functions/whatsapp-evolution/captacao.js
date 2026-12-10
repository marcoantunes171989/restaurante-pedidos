// Captação de clientes (divulgação do Pedido Prime) — regras PURAS, sem rede.
// Usada pela Edge Function whatsapp-evolution quando a loja liga "captação automática"
// e espelhada na tela do CRM. Só entra no funil quem ESCREVEU primeiro para o número.

export const APRESENTACAO_PADRAO = `Oi{nome}! 👋 Aqui é do *Pedido Prime*, o sistema que organiza o restaurante inteiro: cardápio digital, pedidos pelo WhatsApp com atendente virtual, caixa/PDV, cozinha, entregadores e nota fiscal.

Posso te mostrar como funciona em poucos minutos?
Responda *SIM* para combinarmos uma demonstração, ou *DEPOIS* se prefere que eu volte a falar mais tarde.

_Se não quiser receber mensagens, responda PARAR._`;

const sem = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const limpo = (s) => sem(s).replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();

/** Texto da apresentação (personalizado pela loja ou padrão), com {nome}. */
export function textoApresentacao(nome, custom) {
  const base = String(custom || "").trim() || APRESENTACAO_PADRAO;
  const n = nome ? `, ${nome}` : "";
  return base.replace(/{nome}/gi, n).slice(0, 1500);
}

const SEM_INTERESSE = /\b(sem interesse|nao (tenho|tem) interesse|nao me interessa|nao quero|nao preciso|nao obrigad[oa]|ja tenho (sistema|um sistema)|ja uso|nao e pra mim)\b|^nao$/;
const DEPOIS = /\b(depois|mais tarde|semana que vem|amanha|outro dia|agora nao|me chama (depois|mais tarde)|retorna|volta (a|mais) (falar|tarde)|no momento nao|mes que vem|segunda|terca|quarta|quinta|sexta)\b/;
const INTERESSE = /^(sim|s|quero|tenho|pode|pode ser|claro|vamos|bora|ok|okay|com certeza|tenho sim|quero sim|manda|me mostra|mostra)$|\b(tenho interesse|quero (conhecer|saber|testar|ver|contratar|agendar|uma demonstracao|a demonstracao|um teste)|como funciona|quanto (custa|e|fica)|qual (o )?(valor|preco|plano)|valores?|planos?|precos?|demonstracao|demo|teste gratis|gratis|me (explica|explique|mostra|mostre|fala mais)|mais informacoes|pode (me )?(mostrar|ligar|chamar)|agendar)\b/;

/**
 * O que o lead respondeu depois da apresentação?
 *  "sem_interesse" | "depois" | "interesse" | "duvida" (precisa de gente) | "vazio"
 * Ordem: recusa explícita > "depois" > interesse > dúvida.
 */
export function classificarRespostaLead(texto) {
  const t = limpo(texto);
  if (!t) return "vazio";
  if (SEM_INTERESSE.test(t)) return "sem_interesse";
  if (DEPOIS.test(t)) return "depois";
  if (INTERESSE.test(t)) return "interesse";
  return "duvida";
}

export function textoInteresse(nome) {
  return `Que bom${nome ? `, ${nome}` : ""}! 🎉 Já avisei a nossa equipe para falar com você e combinar a demonstração.\n\nPara adiantar: qual o *nome do seu restaurante* e a *cidade*?`;
}
export function textoSemInteresse(nome) {
  return `Sem problema${nome ? `, ${nome}` : ""}, obrigado pela atenção! 🙂 Não vamos te incomodar. Se um dia precisar organizar o restaurante, é só chamar por aqui.`;
}
export function textoDepois(nome) {
  return `Combinado${nome ? `, ${nome}` : ""}! 🙂 Volto a falar com você daqui a uns dias. Se mudar de ideia antes, é só responder aqui.`;
}
export function textoDuvida(nome) {
  return `Anotei${nome ? `, ${nome}` : ""}! 😊 Já chamei alguém da equipe para te responder com calma.`;
}

/** Etapa do funil + efeitos para cada tipo de resposta. */
export function efeitoDaResposta(tipo, agora = new Date()) {
  const dias = (n) => new Date(agora.getTime() + n * 86400000).toISOString();
  switch (tipo) {
    case "interesse": return { etapa: "interessado", equipe: "Lead interessado no Pedido Prime: combinar demonstração", nao_contatar: false, proximo_contato_em: null };
    case "sem_interesse": return { etapa: "sem_interesse", equipe: null, nao_contatar: true, proximo_contato_em: null };
    case "depois": return { etapa: "aguardando_retorno", equipe: null, nao_contatar: false, proximo_contato_em: dias(3) };
    case "duvida": return { etapa: "apresentacao", equipe: "Lead respondeu com uma dúvida sobre o Pedido Prime", nao_contatar: false, proximo_contato_em: null };
    default: return null;
  }
}

/** Link wa.me para divulgar (bio do Instagram, anúncio, QR Code). */
export function linkCaptacao(numero, mensagem = "Olá! Quero conhecer o Pedido Prime.") {
  const d = String(numero ?? "").replace(/\D/g, "");
  if (d.length < 12) return "";
  return `https://wa.me/${d}?text=${encodeURIComponent(mensagem)}`;
}

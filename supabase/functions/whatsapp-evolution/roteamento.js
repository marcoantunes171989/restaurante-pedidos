// Roteamento do atendimento com IA e resumo para a equipe — regras PURAS, sem rede.
//
// 1) Qual modelo responde este turno?
//    Montar pedido exige o modelo mais forte; dúvida simples (status do pedido, horário, endereço,
//    taxa, formas de pagamento) pode ir para um modelo menor, mais rápido e mais barato.
//    Fica DESLIGADO por padrão: só vale quando o segredo WHATSAPP_IA_MODELO_CONSULTA estiver definido.
//    Na dúvida, SEMPRE o modelo principal.
// 2) Resumo para a equipe quando a IA passa a conversa para uma pessoa.

const sem = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Quem está montando/fechando pedido, ou falando de dinheiro/problema, fica no modelo principal.
const PEDIDO = /\b(quero|queria|vou querer|me ve|manda|mande|pedir|fazer pedido|novo pedido|adiciona|adicionar|coloca|tira|sem cebola|troca|trocar|mais um|outro|cancel\w*|confirm\w*|fechar (a )?(conta|pedido)|endereco|rua|bairro|numero|pix|cartao|dinheiro|troco|pagar|reclam\w*|errad\w*|atrasad\w*|demor\w*|frio|faltou|estorno|reembols\w*)\b/;
const CONSULTA = /\b(horario|horas|abre|abrem|fecha|fecham|aberto|funcionamento|onde fica|localizacao|endereco da loja|taxa de entrega|entrega|frete|tempo de entrega|quanto tempo|formas? de pagamento|aceita|status|cade meu pedido|meu pedido|ja saiu|cardapio|link|promocao|promocoes|cupom|wifi|estacionamento)\b/;

/**
 * Tipo do turno: "pedido" (modelo principal) ou "consulta" (pode usar o modelo menor).
 * Regras de segurança: ao menor sinal de pedido/pagamento/reclamação, ou se a conversa está no meio
 * de um pedido (a IA acabou de mostrar um resumo), o turno é "pedido".
 */
export function classificarTurno(texto, historico = []) {
  const t = sem(texto);
  if (!t.trim()) return "pedido";
  const ultimaIa = [...historico].reverse().find((m) => m.role === "assistant");
  const conteudo = sem(typeof ultimaIa?.content === "string" ? ultimaIa.content : JSON.stringify(ultimaIa?.content || ""));
  const noMeioDoPedido = /resumo|total|confirma|posso (registrar|fechar)|forma de pagamento|qual (o )?endereco/.test(conteudo);
  if (noMeioDoPedido || PEDIDO.test(t)) return "pedido";
  if (t.split(/\s+/).length <= 14 && CONSULTA.test(t)) return "consulta";
  return "pedido";
}

/** Modelo do turno. `modeloConsulta` vazio = sem roteamento (sempre o principal). */
export function escolherModelo({ texto, historico = [], modeloPrincipal, modeloConsulta = "" }) {
  const alt = String(modeloConsulta || "").trim();
  if (!alt) return modeloPrincipal;
  return classificarTurno(texto, historico) === "consulta" ? alt : modeloPrincipal;
}

const limpo = (s, max) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/**
 * Motivo para a equipe com contexto: o assunto + a última fala do cliente + a situação do pedido.
 * Cabe nos 300 caracteres do campo; o motivo original nunca é cortado primeiro.
 */
export function motivoComResumo({ motivo, ultimaFalaCliente = "", pedidoEmAndamento = "" } = {}, max = 300) {
  const base = limpo(motivo, 160) || "Cliente precisa de atendimento";
  const partes = [base];
  const fala = limpo(ultimaFalaCliente, 90);
  if (fala) partes.push(`Cliente disse: "${fala}"`);
  const ped = limpo(pedidoEmAndamento, 60);
  if (ped) partes.push(`Pedido: ${ped}`);
  let out = partes.join(" · ");
  if (out.length > max) out = out.slice(0, max - 1) + "…";
  return out;
}

/** Última fala do cliente no histórico (texto puro). */
export function ultimaFalaDoCliente(historico = []) {
  const m = [...historico].reverse().find((x) => x.role === "user" && typeof x.content === "string");
  return m ? m.content.replace(/^\[.*?\]\s*/, "") : "";
}

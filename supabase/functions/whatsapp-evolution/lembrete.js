// ════════════════════════════════════════════════════════════
//  Lembrete de inatividade — regras PURAS (sem Deno/IO).
//  Usado pela Edge Function whatsapp-evolution (rotina a cada minuto via
//  pg_cron, migration 252) e testado pelo vitest (tests/whatsapp/lembrete.test.js).
//
//  Cliente parou de responder no MEIO do atendimento (o robô/IA perguntou algo
//  e ele sumiu): depois de N minutos mandamos UMA mensagem curta, retomando de
//  onde parou. Nunca insiste (1 lembrete por pausa), nunca lembra quem se
//  despediu, quem já fez o pedido, quem está com atendente humano ou quem
//  precisa da equipe.
// ════════════════════════════════════════════════════════════

export const LEMBRETE_MIN_PADRAO = 5;
export const LEMBRETE_OPCOES_MIN = [0, 3, 5, 10, 15]; // 0 = desligado
export const LEMBRETE_JANELA_MAX_MIN = 60; // pausa maior que isso: conversa já esfriou, não lembra

const sem = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Minutos válidos da configuração da loja (0 = desligado). */
export function minutosLembrete(cfg) {
  const n = Number(cfg?.lembrete_inatividade_min);
  return LEMBRETE_OPCOES_MIN.includes(n) ? n : (cfg && "lembrete_inatividade_min" in cfg ? 0 : LEMBRETE_MIN_PADRAO);
}

/** Cliente encerrou a conversa ("obrigado", "valeu", "só isso", "tchau")? */
export function clienteEncerrou(texto) {
  const t = sem(texto).replace(/[!.?,;]+/g, " ").trim();
  if (!t) return false;
  return /\b(obrigad[oa]s?|brigad[oa]|valeu|vlw|tchau|ate (mais|logo|amanha)|falou|so isso|era so isso|nao quero|deixa pra la|desisti|depois eu (vejo|peco)|bom descanso)\b/.test(t)
    && t.split(/\s+/).length <= 8;
}

/** A última fala do robô/IA fechou o atendimento (pedido feito, despedida)? */
export function atendimentoFechado(texto) {
  const t = sem(texto);
  return /(pedido (foi )?(registrado|confirmado|recebido|enviado para a cozinha)|seu pedido #?\d|obrigad[oa] pela preferencia|volte sempre|ate a proxima|tenha um(a)? (otim[oa]|bo[ma]) (noite|dia|tarde|refeicao)|bom apetite)/.test(t);
}

/**
 * Decide se esta conversa recebe o lembrete AGORA.
 * conversa: linha de tab_whatsapp_conversa; ultimaSaida/ultimaEntrada: mensagens.
 * Retorna { lembrar: boolean, motivo }.
 */
export function deveLembrar({ conversa, ultimaSaida, ultimaEntrada, agora = new Date(), minutos = LEMBRETE_MIN_PADRAO }) {
  const nao = (motivo) => ({ lembrar: false, motivo });
  if (!minutos) return nao("desligado");
  if (!conversa) return nao("sem conversa");
  if (conversa.lembrete_enviado_em) return nao("ja lembrado nesta pausa");
  if (conversa.precisa_equipe) return nao("equipe vai responder");
  const humano = conversa.humano_ate ? new Date(conversa.humano_ate) : null;
  if (humano && humano > agora) return nao("atendente humano");
  if (!ultimaEntrada) return nao("cliente nunca escreveu");
  if (!ultimaSaida) return nao("nada a retomar");
  if (!["robo", "ia"].includes(ultimaSaida.origem)) return nao("ultima saida nao e do robo");
  const tSaida = new Date(ultimaSaida.criado_em);
  const tEntrada = new Date(ultimaEntrada.criado_em);
  if (!(tSaida > tEntrada)) return nao("cliente falou por ultimo");
  const parado = (agora - tSaida) / 60000;
  if (parado < minutos) return nao("ainda dentro do prazo");
  if (parado > LEMBRETE_JANELA_MAX_MIN) return nao("conversa esfriou");
  if (ultimaSaida.pedido_id || atendimentoFechado(ultimaSaida.texto)) return nao("atendimento concluido");
  if (clienteEncerrou(ultimaEntrada.texto)) return nao("cliente se despediu");
  return { lembrar: true, motivo: "cliente parado" };
}

/**
 * Lembrete sem IA, de acordo com onde a conversa parou.
 * situacaoLink: "enviado" (recebeu e não abriu) | "aberto" | null.
 */
export function textoLembrete({ nome, ultimaSaida, situacaoLink = null }) {
  const oi = nome ? `${nome}, ainda está por aí?` : "Ainda está por aí?";
  const t = sem(ultimaSaida?.texto);
  if (situacaoLink === "enviado") return `${oi} 😊\n\nConseguiu abrir o cardápio? Se preferir, me diz aqui mesmo o que deseja que eu anoto pra você.`;
  if (situacaoLink === "aberto") return `${oi} 😊\n\nVi que você deu uma olhada no cardápio. Já escolheu? Posso te ajudar a montar o pedido por aqui.`;
  if (/(endereco|rua|bairro|cep|numero da casa)/.test(t)) return `${oi} 😊\n\nSó falta o endereço de entrega para eu seguir com o seu pedido.`;
  if (/(pix|pagamento|forma de pagamento|dinheiro|cartao|troco)/.test(t)) return `${oi} 😊\n\nSó falta combinarmos a forma de pagamento para eu finalizar o seu pedido.`;
  if (/(confirm|posso fechar|tudo certo|esta correto|correto\?)/.test(t)) return `${oi} 😊\n\nPosso confirmar o seu pedido? É só me responder *sim* que eu já mando para a cozinha.`;
  if (/\?\s*$/.test(String(ultimaSaida?.texto || "").trim())) return `${oi} 😊\n\nFiquei aguardando sua resposta para continuarmos.`;
  return `${oi} 😊\n\nSe quiser continuar, é só me mandar uma mensagem. Estou por aqui!`;
}

/** Instrução para a IA escrever o lembrete com o contexto desta conversa. */
export function promptLembreteIA({ nome, minutos }) {
  return [
    `O cliente${nome ? ` (${nome})` : ""} parou de responder há ${minutos} minutos, no meio do atendimento.`,
    "Escreva UMA mensagem curta (no máximo 2 frases) chamando o cliente de volta, retomando exatamente de onde a conversa parou",
    "(o que faltava escolher, confirmar ou informar). Tom leve e simpático, como uma pessoa da loja.",
    "Pergunte se ainda está por aí ou se podemos prosseguir. Não repita o cardápio nem o link, não invente preços, não pressione, não use ferramentas.",
  ].join(" ");
}

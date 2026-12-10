// Pesquisa de satisfação do WhatsApp — resultados para o CRM passivo (migration 314).
// Funções puras: recebem as linhas de tab_whatsapp_pesquisa e devolvem nota média, % satisfeitos,
// taxa de resposta, distribuição das notas e as avaliações mais recentes.

export const NOTAS = [5, 4, 3, 2, 1];
export const ATRASOS = [15, 30, 60, 120];
export const MENSAGEM_PADRAO = "Oi{nome}! Como foi o seu pedido {pedido}? 😊\n\nResponda com uma nota de *1 a 5* (5 = excelente). Sua opinião ajuda a {loja} a melhorar!";

export const estrelas = (n) => (n >= 1 && n <= 5 ? "★".repeat(n) + "☆".repeat(5 - n) : "—");
const ms = (iso) => (iso ? new Date(iso).getTime() : 0);

/** Mensagem de exemplo (mesmos marcadores do servidor). */
export function previaPesquisa({ nome = "Maria", pedido = "#42", loja = "sua loja", modelo = "" } = {}) {
  return (String(modelo || "").trim() || MENSAGEM_PADRAO)
    .replace(/\{nome\}/gi, nome ? `, ${nome}` : "").replace(/\{pedido\}/gi, pedido).replace(/\{loja\}/gi, loja);
}

/**
 * linhas: tab_whatsapp_pesquisa do período (status enviada/respondida/expirada).
 * Satisfeito = nota 4 ou 5. Taxa de resposta = respondidas ÷ enviadas.
 */
export function resumoPesquisas(linhas) {
  const lista = (Array.isArray(linhas) ? linhas : []).filter((p) => ["enviada", "respondida", "expirada"].includes(p.status));
  const respondidas = lista.filter((p) => p.status === "respondida" && p.nota >= 1 && p.nota <= 5);
  const distribuicao = Object.fromEntries(NOTAS.map((n) => [n, respondidas.filter((p) => p.nota === n).length]));
  const soma = respondidas.reduce((s, p) => s + p.nota, 0);
  const satisfeitos = respondidas.filter((p) => p.nota >= 4).length;
  const recentes = [...respondidas].sort((a, b) => ms(b.respondida_em) - ms(a.respondida_em));
  return {
    enviadas: lista.length,
    respondidas: respondidas.length,
    aguardando: lista.filter((p) => p.status === "enviada").length,
    taxaResposta: lista.length ? respondidas.length / lista.length : null,
    media: respondidas.length ? soma / respondidas.length : null,
    satisfacao: respondidas.length ? satisfeitos / respondidas.length : null,
    distribuicao,
    insatisfeitos: respondidas.filter((p) => p.nota <= 3).length,
    recentes,
    semResposta: lista.filter((p) => p.status === "enviada" || p.status === "expirada").length,
  };
}

/** Tom da nota média: verde (>= 4,5), laranja (>= 4), vermelho abaixo. */
export function tomMedia(media) {
  if (media == null) return "neutro";
  if (media >= 4.5) return "verde";
  if (media >= 4) return "alerta";
  return "critico";
}

// Indicadores do atendente virtual (IA) — formatação pura sobre o retorno de app_whatsapp_ia_indicadores (migration 320).

const pct = (a, b) => (b > 0 ? a / b : null);

/** Normaliza o retorno do banco e calcula as taxas. */
export function resumoIa(d) {
  if (!d || typeof d !== "object") return null;
  const n = (k) => Math.max(0, Number(d[k]) || 0);
  const conversas = n("conversas");
  const comIa = n("com_ia");
  const iaSozinha = Math.min(n("ia_sozinha"), comIa);
  const encaminhadas = n("encaminhadas");
  const pedidos = n("pedidos_pela_ia");
  const seg = d.mediana_resposta_ia_seg == null ? null : Number(d.mediana_resposta_ia_seg);
  return {
    conversas, comIa, iaSozinha, encaminhadas, pedidos, mensagensIa: n("mensagens_ia"),
    medianaRespostaSeg: Number.isFinite(seg) ? seg : null,
    taxaIaSozinha: pct(iaSozinha, comIa),            // das conversas em que a IA falou, quantas não precisaram da equipe
    taxaEncaminhamento: pct(encaminhadas, conversas), // das conversas, quantas a equipe teve de assumir
    pedidosPorConversa: comIa > 0 ? pedidos / comIa : null, // uma conversa pode fechar mais de um pedido: não é porcentagem
  };
}

export function formatarSegundos(seg) {
  if (seg == null) return "—";
  if (seg < 60) return `${Math.round(seg)} s`;
  return `${Math.round(seg / 60)} min`;
}

export const formatarPct = (v) => (v == null ? "—" : `${Math.round(v * 100)}%`);

/** Sinal para a equipe: a IA está encaminhando demais ou resolvendo pouco? */
export function alertaIa(r) {
  if (!r || r.comIa < 20) return null; // amostra pequena não alerta
  if (r.taxaIaSozinha != null && r.taxaIaSozinha < 0.5) return "A IA está resolvendo menos da metade das conversas sozinha: vale revisar as regras e o cardápio dela.";
  if (r.medianaRespostaSeg != null && r.medianaRespostaSeg > 60) return "A IA está demorando mais de 1 minuto para responder.";
  return null;
}

// Alerta ao vivo do atendimento: conversas esperando resposta além da meta (SLA) da loja.
// Funções puras (sem rede); o hook useForaDaMetaWhatsapp e a tela de Atendimento usam as mesmas regras.

const digitos = (v) => String(v ?? "").replace(/\D/g, "");

/** Minutos que o cliente espera (última mensagem é dele e o assunto não foi resolvido); null se não espera. */
export function esperaEmMinutos(c, agora = new Date()) {
  if (!c || c.ultima_direcao !== "entrada" || c.status_atendimento === "resolvida" || !c.ultima_msg_em) return null;
  return Math.max(0, (agora.getTime() - new Date(c.ultima_msg_em).getTime()) / 60000);
}

/** Passou da meta de resposta? */
export function foraDaMeta(c, slaMin, agora = new Date()) {
  const e = esperaEmMinutos(c, agora);
  return e != null && Boolean(slaMin) && e > slaMin;
}

/** { qtd, maisAntigaMin, sla } das conversas que passaram da meta (ignora o número da própria loja). */
export function contarConversasForaDaMeta(conversas, slaMin, agora = new Date(), numeroProprio = "") {
  const proprio = digitos(numeroProprio);
  let qtd = 0;
  let mais = 0;
  for (const c of Array.isArray(conversas) ? conversas : []) {
    if (proprio && digitos(c.telefone) === proprio) continue;
    const e = esperaEmMinutos(c, agora);
    if (e != null && e > slaMin) { qtd += 1; mais = Math.max(mais, e); }
  }
  return { qtd, maisAntigaMin: Math.round(mais), sla: slaMin };
}

/** "47 min" / "2 h 5 min" para o banner. */
export function textoEspera(min) {
  if (min == null) return "";
  if (min < 60) return `${Math.max(1, Math.round(min))} min`;
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return m ? `${h} h ${m} min` : `${h} h`;
}

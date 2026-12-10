// Horário de atendimento — regras PURAS (sem rede), fuso America/Sao_Paulo.
// ESPELHO de supabase/functions/whatsapp-evolution/horario.js (o teste tests/whatsapp/horario.test.js confere as duas iguais).
// Usado pelo CRM passivo para marcar o que chegou fora do expediente e pelo painel de horário.
//
// semana = { "0": [["11:00","23:00"]], "1": [...], ... }   0 = domingo.
// Faixa que vira a madrugada vale: ["18:00","02:00"] abre às 18h e fecha às 2h do dia seguinte.
// Dia ausente = fechado. Semana vazia (nada configurado) = sempre aberto (nunca silencia a loja por engano).

export const FUSO_PADRAO = "America/Sao_Paulo";
export const AVISO_INTERVALO_H = 6;
const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;
const ORDEM_SEMANA = [1, 2, 3, 4, 5, 6, 0]; // seg → dom
const CURTO = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const EXTENSO = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const ARTIGO = ["no", "na", "na", "na", "na", "na", "no"];

export const MENSAGEM_PADRAO = "Oi{nome}! No momento estamos fechados. 😊 Nosso atendimento: {horarios}.\n\nDeixe sua mensagem que respondemos assim que abrirmos ({abre}).";

const mins = (hhmm) => { const [h, m] = String(hhmm).split(":").map(Number); return h * 60 + m; };

/** Dia da semana (0 = domingo) e minutos desde 00:00 no fuso da loja. */
export function partesLocais(data = new Date(), fuso = FUSO_PADRAO) {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: fuso, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const p = Object.fromEntries(f.formatToParts(data).map((x) => [x.type, x.value]));
  return { dia: { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[p.weekday], minutos: Number(p.hour) * 60 + Number(p.minute) };
}

const faixasDoDia = (semana, dia) => (Array.isArray(semana?.[String(dia)]) ? semana[String(dia)] : []);
const semNada = (semana) => !semana || Object.values(semana).every((f) => !Array.isArray(f) || f.length === 0);

/** A loja está atendendo agora? */
export function estaAberto(semana, agora = new Date(), fuso = FUSO_PADRAO) {
  if (semNada(semana)) return true;
  const { dia, minutos } = partesLocais(agora, fuso);
  for (const [de, ate] of faixasDoDia(semana, dia)) {
    const d = mins(de); const a = mins(ate);
    if (a > d ? minutos >= d && minutos < a : minutos >= d) return true;
  }
  // Faixa de ontem que vira a madrugada.
  for (const [de, ate] of faixasDoDia(semana, (dia + 6) % 7)) {
    const d = mins(de); const a = mins(ate);
    if (a < d && minutos < a) return true;
  }
  return false;
}

/** Próxima abertura: { offsetDias, hhmm, dia } ou null (já aberto / sem horário). */
export function proximaAbertura(semana, agora = new Date(), fuso = FUSO_PADRAO) {
  if (semNada(semana) || estaAberto(semana, agora, fuso)) return null;
  const { dia, minutos } = partesLocais(agora, fuso);
  for (let off = 0; off <= 7; off += 1) {
    const d = (dia + off) % 7;
    const inicios = faixasDoDia(semana, d).map(([de]) => mins(de)).filter((m) => off > 0 || m > minutos).sort((x, y) => x - y);
    if (inicios.length) {
      const m = inicios[0];
      return { offsetDias: off, dia: d, hhmm: `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}` };
    }
  }
  return null;
}

export function textoAbertura(prox) {
  if (!prox) return "em breve";
  if (prox.offsetDias === 0) return `hoje às ${prox.hhmm}`;
  if (prox.offsetDias === 1) return `amanhã às ${prox.hhmm}`;
  return `${ARTIGO[prox.dia]} ${EXTENSO[prox.dia]} às ${prox.hhmm}`;
}

/** "Seg a Sex, 11:00 às 23:00 · Sáb, 12:00 às 00:00" (agrupa dias seguidos iguais). */
export function resumoHorarios(semana) {
  const chave = (d) => faixasDoDia(semana, d).map(([de, ate]) => `${de} às ${ate}`).join(" e ");
  const grupos = [];
  for (const d of ORDEM_SEMANA) {
    const k = chave(d);
    if (!k) continue;
    const ult = grupos[grupos.length - 1];
    if (ult && ult.k === k && ORDEM_SEMANA.indexOf(ult.dias[ult.dias.length - 1]) === ORDEM_SEMANA.indexOf(d) - 1) ult.dias.push(d);
    else grupos.push({ k, dias: [d] });
  }
  return grupos.map((g) => {
    const rot = g.dias.length === 1 ? CURTO[g.dias[0]] : g.dias.length === 2 ? `${CURTO[g.dias[0]]} e ${CURTO[g.dias[1]]}` : `${CURTO[g.dias[0]]} a ${CURTO[g.dias[g.dias.length - 1]]}`;
    return `${rot}, ${g.k}`;
  }).join(" · ");
}

/** Aviso enviado fora do expediente (texto da loja ou padrão). */
export function textoForaHorario(nome, { semana, mensagem } = {}, agora = new Date(), fuso = FUSO_PADRAO) {
  const base = String(mensagem || "").trim() || MENSAGEM_PADRAO;
  return base
    .replace(/\{nome\}/gi, nome ? `, ${nome}` : "")
    .replace(/\{abre\}/gi, textoAbertura(proximaAbertura(semana, agora, fuso)))
    .replace(/\{horarios\}/gi, resumoHorarios(semana) || "consulte nossos horários")
    .slice(0, 1500);
}

/** Já avisou esta conversa há pouco (no máximo 1 aviso a cada AVISO_INTERVALO_H)? */
export function avisoRecente(avisadoEm, agora = new Date()) {
  if (!avisadoEm) return false;
  return agora.getTime() - new Date(avisadoEm).getTime() < AVISO_INTERVALO_H * 3600_000;
}

/**
 * Valida o que o painel grava: { ativo?, semana?, mensagem? } (atualização parcial).
 * Retorna { erro } ou { campos } com as colunas de tab_whatsapp_config.
 */
export function validarHorario(h = {}) {
  const campos = {};
  if ("ativo" in h) campos.horario_ativo = h.ativo === true;
  if ("semana" in h) {
    const s = h.semana;
    if (!s || typeof s !== "object" || Array.isArray(s)) return { erro: "Horário inválido." };
    const limpo = {};
    for (const [k, faixas] of Object.entries(s)) {
      if (!/^[0-6]$/.test(k)) return { erro: "Dia da semana inválido." };
      if (faixas === null || (Array.isArray(faixas) && faixas.length === 0)) continue;
      if (!Array.isArray(faixas) || faixas.length > 2) return { erro: "Use no máximo 2 faixas por dia." };
      const lista = [];
      for (const f of faixas) {
        if (!Array.isArray(f) || f.length !== 2 || !HHMM.test(f[0]) || !HHMM.test(f[1])) return { erro: "Horário inválido: use HH:MM." };
        if (f[0] === f[1]) return { erro: "Abertura e fechamento não podem ser iguais." };
        lista.push([f[0], f[1]]);
      }
      limpo[k] = lista;
    }
    campos.horario_semana = limpo;
  }
  if ("mensagem" in h) campos.mensagem_fora_horario = String(h.mensagem ?? "").trim().slice(0, 1500) || null;
  if (Object.keys(campos).length === 0) return { erro: "Nada para salvar." };
  return { campos };
}

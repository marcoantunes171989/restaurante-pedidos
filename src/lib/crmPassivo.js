// CRM passivo do WhatsApp — controle do atendimento interno (o cliente procura a loja).
// Funções puras: recebem as linhas de app_crm_passivo_conversas (migration 312) e devolvem
// fila, tempos de resposta, SLA, robô × equipe, motivos e desempenho por atendente.

import { estaAberto } from "./horarioAtendimento";

export const MIN_MS = 60000;

export const STATUS = [
  { id: "aberta", rotulo: "Aberta", cor: "bg-[rgba(243,133,37,0.15)] text-[#8A4A10]" },
  { id: "em_atendimento", rotulo: "Em atendimento", cor: "bg-[rgba(1,46,70,0.08)] text-[#012E46]" },
  { id: "resolvida", rotulo: "Resolvida", cor: "bg-[rgba(94,140,49,0.15)] text-[#3F6420]" },
];
export const STATUS_POR_ID = Object.fromEntries(STATUS.map((s) => [s.id, s]));

export const MOTIVOS = [
  { id: "duvida", rotulo: "Dúvida" }, { id: "pedido", rotulo: "Fazer pedido" }, { id: "status_pedido", rotulo: "Status do pedido" },
  { id: "reclamacao", rotulo: "Reclamação" }, { id: "elogio", rotulo: "Elogio" }, { id: "pagamento", rotulo: "Pagamento" }, { id: "outro", rotulo: "Outro" },
];
export const MOTIVO_POR_ID = Object.fromEntries(MOTIVOS.map((m) => [m.id, m]));
export const SLA_OPCOES = [2, 5, 10, 15, 30, 60];
export const PERIODOS = [
  { id: "hoje", rotulo: "Hoje", dias: 0 },
  { id: "7d", rotulo: "7 dias", dias: 6 },
  { id: "30d", rotulo: "30 dias", dias: 29 },
];

const ms = (iso) => (iso ? new Date(iso).getTime() : null);
const minEntre = (a, b) => (a != null && b != null && b >= a ? (b - a) / MIN_MS : null);

/** Início do período (hoje = meia-noite local) e fim = agora. `dias` volta a partir de hoje: "7 dias" = hoje e os 6 anteriores, como nas demais telas. */
export function intervaloDoPeriodo(id, agora = new Date()) {
  const p = PERIODOS.find((x) => x.id === id) || PERIODOS[1];
  const ini = new Date(agora);
  ini.setHours(0, 0, 0, 0);
  ini.setDate(ini.getDate() - p.dias);
  return { desde: ini.toISOString(), ate: agora.toISOString() };
}

/** 90 s → "1 min 30 s"; 125 min → "2 h 5 min"; null → "—". Entrada em minutos. */
export function formatarDuracao(min) {
  if (min == null || Number.isNaN(min)) return "—";
  if (min < 1) return `${Math.max(1, Math.round(min * 60))} s`;
  if (min < 60) return `${Math.round(min)} min`;
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  if (h >= 48) return `${Math.floor(h / 24)} dias`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export function mediana(valores) {
  const v = valores.filter((x) => x != null && !Number.isNaN(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const meio = Math.floor(v.length / 2);
  return v.length % 2 ? v[meio] : (v[meio - 1] + v[meio]) / 2;
}

/** Métricas de UMA conversa. `agora` só importa para quem está esperando resposta. */
export function metricasConversa(c, agora = new Date(), horario = null) {
  const status = STATUS_POR_ID[c.status_atendimento] ? c.status_atendimento : "aberta";
  const entrada = ms(c.primeira_entrada_em);
  const primeira = minEntre(entrada, ms(c.primeira_resposta_em));
  const humana = minEntre(entrada, ms(c.primeira_resposta_humana_em));
  const humanoNaConversa = Number(c.saidas_atendente) > 0 || Boolean(c.precisa_equipe);
  // Esperando = última mensagem é do cliente e o assunto não foi encerrado.
  const esperando = status !== "resolvida" && c.ultima_direcao === "entrada";
  const espera = esperando ? Math.max(0, (agora.getTime() - ms(c.ultima_msg_em)) / MIN_MS) : null;
  return {
    status, primeira, humana, esperando, espera, humanoNaConversa,
    robo: !humanoNaConversa && Number(c.saidas_robo) > 0, // o robô/IA atendeu sozinho, sem equipe
    semResposta: primeira === null,
    // Chegou fora do expediente da loja (só se o horário de atendimento estiver ligado).
    foraHorario: Boolean(horario?.ativo && entrada != null && !estaAberto(horario.semana, new Date(entrada))),
  };
}

/** Linhas enriquecidas com as métricas. */
export function enriquecer(conversas, agora = new Date(), horario = null) {
  return (Array.isArray(conversas) ? conversas : []).map((c) => ({ ...c, m: metricasConversa(c, agora, horario) }));
}

/** Fila de ação: quem espera resposta (mais tempo primeiro) + conversas que precisam da equipe. */
export function filaAtendimento(linhas) {
  return linhas
    .filter((c) => c.m.esperando || (c.precisa_equipe && c.m.status !== "resolvida"))
    .sort((a, b) => (b.m.espera ?? -1) - (a.m.espera ?? -1));
}

/** Resumo do período. slaMin = meta de resposta da loja. */
export function resumoPassivo(linhas, { slaMin = 10 } = {}) {
  const total = linhas.length;
  const contar = (f) => linhas.filter(f).length;
  const tempos = linhas.map((c) => c.m.primeira).filter((x) => x != null);
  const dentro = tempos.filter((t) => t <= slaMin).length;
  const humanas = linhas.map((c) => c.m.humana).filter((x) => x != null);
  const esperando = linhas.filter((c) => c.m.esperando);
  const robo = contar((c) => c.m.robo);
  const equipe = contar((c) => c.m.humanoNaConversa);

  const porMotivo = Object.fromEntries(MOTIVOS.map((m) => [m.id, 0]));
  let semMotivo = 0;
  for (const c of linhas) { if (c.motivo && porMotivo[c.motivo] !== undefined) porMotivo[c.motivo] += 1; else semMotivo += 1; }

  const porAtendente = new Map();
  for (const c of linhas) {
    const nome = c.responsavel_nome || "";
    if (!nome) continue;
    const a = porAtendente.get(nome) || { nome, conversas: 0, resolvidas: 0, tempos: [] };
    a.conversas += 1;
    if (c.m.status === "resolvida") a.resolvidas += 1;
    if (c.m.humana != null) a.tempos.push(c.m.humana);
    porAtendente.set(nome, a);
  }

  const porHora = Array.from({ length: 24 }, () => 0);
  for (const c of linhas) { if (c.primeira_entrada_em) porHora[new Date(c.primeira_entrada_em).getHours()] += 1; }

  return {
    total,
    foraHorario: contar((c) => c.m.foraHorario),
    abertas: contar((c) => c.m.status === "aberta"),
    emAtendimento: contar((c) => c.m.status === "em_atendimento"),
    resolvidas: contar((c) => c.m.status === "resolvida"),
    aguardando: esperando.length,
    foraDoSla: esperando.filter((c) => c.m.espera > slaMin).length,
    medianaPrimeiraResposta: mediana(tempos),
    dentroDoSla: tempos.length ? dentro / tempos.length : null,
    medianaRespostaHumana: mediana(humanas),
    roboResolveu: robo, roboPct: total ? robo / total : 0,
    equipeAtendeu: equipe, equipePct: total ? equipe / total : 0,
    porMotivo, semMotivo,
    porAtendente: [...porAtendente.values()].map((a) => ({ nome: a.nome, conversas: a.conversas, resolvidas: a.resolvidas, tempoMediano: mediana(a.tempos) }))
      .sort((x, y) => y.conversas - x.conversas),
    porHora, horaDePico: porHora.some(Boolean) ? porHora.indexOf(Math.max(...porHora)) : null,
  };
}

export function filtrarPassivo(linhas, { aba = "todas", busca = "" } = {}) {
  const q = busca.trim().toLowerCase();
  const dig = q.replace(/\D/g, "");
  return linhas.filter((c) => {
    if (aba === "aguardando" && !c.m.esperando) return false;
    if (aba === "em_atendimento" && c.m.status !== "em_atendimento") return false;
    if (aba === "resolvida" && c.m.status !== "resolvida") return false;
    if (aba === "equipe" && !(c.precisa_equipe && c.m.status !== "resolvida")) return false;
    if (!q) return true;
    return String(c.nome_preferido || c.nome || "").toLowerCase().includes(q) || (dig && String(c.telefone || "").includes(dig))
      || String(c.responsavel_nome || "").toLowerCase().includes(q);
  });
}

/** Cor do tempo de espera em relação à meta: ok / atenção (passou da meta) / crítico (3x). */
export function tomEspera(espera, slaMin) {
  if (espera == null) return "ok";
  if (espera > slaMin * 3) return "critico";
  if (espera > slaMin) return "atencao";
  return "ok";
}

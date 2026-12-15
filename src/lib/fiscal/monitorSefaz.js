// ════════════════════════════════════════════════════════════
//  Monitor SEFAZ — regras da tela (puras). O servidor devolve o status por
//  AUTORIZADOR; aqui ele vira status por UF, com idade do dado e orientação.
// ════════════════════════════════════════════════════════════

import { UFS_SEFAZ, autorizadorDe, autorizadoresDe, ufsDoAutorizador, contingenciaDe } from "./sefazMapa.js";

export const STATUS = Object.freeze({
  operando: { rotulo: "Operando", ordem: 3 },
  instavel: { rotulo: "Instável", ordem: 1 },
  indisponivel: { rotulo: "Indisponível", ordem: 0 },
  sem_dados: { rotulo: "Sem dados", ordem: 2 },
});

/** Dado sem atualização há mais que isso não vale como "operando". */
export const VALIDADE_MS = 15 * 60 * 1000;

export const ROTULO_FONTE = Object.freeze({ portal: "Portal nacional", svrs: "Portal da SVRS", consulta: "Consulta direta à SEFAZ" });

const SERVIDORES_VIRTUAIS = ["SVRS", "SVAN", "SVSP", "SVC-AN", "SVC-RS"];
export const nomeAutorizador = (a) => (SERVIDORES_VIRTUAIS.includes(a) ? a : `SEFAZ-${a}`);

function situacaoDe(item, agoraMs) {
  if (!item) return { status: "sem_dados", motivo: null, antigo: false, desde: null, coletadoEm: null, fonte: null };
  const antigo = agoraMs - new Date(item.coletado_em).getTime() > VALIDADE_MS;
  return {
    status: antigo ? "sem_dados" : item.status,
    ultimoStatus: item.status,
    motivo: antigo ? "Dado antigo: não foi possível atualizar." : item.motivo,
    antigo,
    desde: item.desde,
    coletadoEm: item.coletado_em,
    verificadoEm: item.verificado_em,
    fonte: item.fonte,
  };
}

const indice = (itens) => new Map((itens || []).map((i) => [`${i.modelo}:${i.autorizador}`, i]));

/** Contingência publicada/detectada que alcança a UF (só NF-e tem SVC publicada). */
export function contingenciaDaUf(lista, documento, uf) {
  if (documento !== "nfe") return null;
  return (lista || []).find((c) => c.ufs?.includes(uf)) || null;
}

export function linhasPorUf(snapshot, documento, agoraMs = Date.now()) {
  const mapa = indice(snapshot?.itens);
  return UFS_SEFAZ.map((uf) => {
    const autorizador = autorizadorDe(documento, uf);
    return {
      uf,
      autorizador,
      ...situacaoDe(mapa.get(`${documento}:${autorizador}`), agoraMs),
      contingencia: contingenciaDaUf(snapshot?.contingencia?.ativa, documento, uf),
      agendada: contingenciaDaUf(snapshot?.contingencia?.agendada, documento, uf),
    };
  });
}

export function linhasPorAutorizador(snapshot, documento, agoraMs = Date.now()) {
  const mapa = indice(snapshot?.itens);
  const lista = [...autorizadoresDe(documento), ...(documento === "nfe" ? ["SVC-AN", "SVC-RS"] : [])];
  return lista.map((a) => ({
    autorizador: a,
    ufs: ufsDoAutorizador(documento, a),
    ...situacaoDe(mapa.get(`${documento}:${a}`), agoraMs),
  }));
}

export function resumo(linhas) {
  const r = { operando: 0, instavel: 0, indisponivel: 0, sem_dados: 0, contingencia: 0 };
  for (const l of linhas) {
    r[l.status] += 1;
    if (l.contingencia) r.contingencia += 1;
  }
  return r;
}

/** O que fazer agora, em uma frase. */
export function orientacao(documento, linha) {
  const { uf, status, contingencia } = linha;
  if (status === "sem_dados" && !contingencia) {
    return documento === "nfce"
      ? "Sem leitura desta SEFAZ. Siga emitindo normalmente; se a nota falhar, o caixa oferece a contingência."
      : "Sem leitura desta SEFAZ no momento.";
  }
  const svc = contingenciaDe(documento, uf);
  if (documento === "nfce") {
    if (status === "indisponivel") return "Venda normalmente. Emita a NFC-e em contingência off-line e transmita até o 1º dia útil seguinte.";
    if (status === "instavel") return "Pode emitir. Se a nota demorar ou falhar, use a contingência off-line.";
    return "Emissão normal.";
  }
  if (documento === "nfe") {
    if (contingencia) return `Contingência ${contingencia.svc} habilitada: emita a NF-e pela ${contingencia.svc}.`;
    if (status === "indisponivel") return `Aguarde a ${svc} ser habilitada ou registre a NF-e por EPEC.`;
    if (status === "instavel") return `Pode emitir. Acompanhe: a contingência desta UF é a ${svc}.`;
    return "Emissão normal.";
  }
  if (status === "indisponivel") return `Contingência do CT-e: ${svc} (quando habilitada pela SEFAZ).`;
  if (status === "instavel") return `Pode emitir. A contingência desta UF é a ${svc}.`;
  return "Emissão normal.";
}

export const HORAS_GRAFICO = 24;
export const SITUACOES_GRAFICO = Object.freeze(["operando", "instavel", "indisponivel", "sem_dados"]);
/** Uma leitura vale por até este tempo (a consulta direta é de 5 em 5 min). */
export const MINUTOS_DE_VALIDADE = 6;
const MIN_MS = 60 * 1000;
const HORA_MS = 60 * MIN_MS;
const DA_LETRA = { o: "operando", i: "instavel", x: "indisponivel", s: "sem_dados" };

/** Leituras de um documento na UF nas últimas 24 h: [{ t, status }] em ordem, só minutos lidos. */
export function leiturasDaUf(horas, uf, documento, agoraMs = Date.now()) {
  const autorizador = autorizadorDe(documento, uf);
  const fim = Math.floor(agoraMs / MIN_MS) * MIN_MS;
  const inicio = fim - (HORAS_GRAFICO * 60 - 1) * MIN_MS;
  const lista = [];
  for (const h of horas || []) {
    if (h.modelo !== documento || h.autorizador !== autorizador) continue;
    const base = new Date(h.hora).getTime();
    [...String(h.minutos || "")].forEach((letra, i) => {
      const t = base + i * MIN_MS;
      if (DA_LETRA[letra] && t >= inicio && t <= fim) lista.push({ t, status: DA_LETRA[letra] });
    });
  }
  return lista.sort((a, b) => a.t - b.t);
}

/**
 * Trechos da linha: períodos contínuos na mesma situação. Uma leitura vale até
 * a seguinte, por no máximo 6 min; depois disso há um buraco (sem linha).
 * "sem_dados" também é buraco: não sabemos a situação.
 */
export function trechosDaLinha(leituras, agoraMs = Date.now()) {
  const trechos = [];
  leituras.forEach((l, i) => {
    if (l.status === "sem_dados") return;
    const proxima = leituras[i + 1]?.t ?? agoraMs + MIN_MS;
    const ate = Math.min(proxima, l.t + MINUTOS_DE_VALIDADE * MIN_MS, agoraMs + MIN_MS);
    const ultimo = trechos.at(-1);
    if (ultimo && ultimo.status === l.status && ultimo.ate >= l.t) ultimo.ate = ate;
    else trechos.push({ de: l.t, ate, status: l.status, emenda: !!ultimo && ultimo.ate >= l.t ? ultimo.status : null });
  });
  return trechos;
}

/** Totais do período, em minutos, sobre o que foi de fato acompanhado. */
export function resumoDaLinha(trechos) {
  const min = { operando: 0, instavel: 0, indisponivel: 0 };
  for (const t of trechos) min[t.status] += Math.round((t.ate - t.de) / MIN_MS);
  const total = min.operando + min.instavel + min.indisponivel;
  return { ...min, total, disponibilidade: total ? Math.floor((min.operando / total) * 1000) / 10 : null };
}

/** 24 colunas (uma por hora, a última é a hora atual) com a contagem de minutos lidos. */
export function barrasDaUf(leituras, agoraMs = Date.now()) {
  const fim = Math.floor(agoraMs / HORA_MS) * HORA_MS;
  const barras = Array.from({ length: HORAS_GRAFICO }, (_, i) => ({
    hora: fim - (HORAS_GRAFICO - 1 - i) * HORA_MS,
    partes: Object.fromEntries(SITUACOES_GRAFICO.map((s) => [s, 0])),
    total: 0,
  }));
  for (const l of leituras) {
    const b = barras[HORAS_GRAFICO - 1 - (fim - Math.floor(l.t / HORA_MS) * HORA_MS) / HORA_MS];
    if (b) { b.partes[l.status] += 1; b.total += 1; }
  }
  return barras;
}

/** POST na /api/fiscal-emitir com o token do usuário. */
export async function chamarMonitor(supabase, corpo, fetchFn = (...a) => globalThis.fetch(...a)) {
  const { data } = (await supabase?.auth?.getSession?.()) || {};
  const token = data?.session?.access_token;
  if (!token) return { ok: false, erro: "Faça login novamente para ver o monitor." };
  try {
    const r = await fetchFn("/api/fiscal-emitir", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify(corpo),
    });
    return (await r.json()) || { ok: false, erro: "Resposta inválida do servidor." };
  } catch {
    return { ok: false, erro: "Sem conexão com o servidor." };
  }
}

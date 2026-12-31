// ════════════════════════════════════════════════════════════
//  Tela "Atualizar Produção" — cliente de /api/releases.
//  A promoção (homologacao → main) só funciona no site de homologação,
//  onde ficam os tokens do GitHub e a chave de checagem do PROD.
// ════════════════════════════════════════════════════════════
import { supabase } from "./supabase";

export const CONFIRMACAO_PROMOVER = "PROMOVER";
export const CONFIRMACAO_AGENDAR = "AGENDAR";
export const CONFIRMACAO_CANCELAR = "CANCELAR";
export const INTERVALO_STATUS_MS = 5000;
export const INTERVALO_PREFLIGHT_MS = 20000;
// Mesmo mínimo exigido pelo servidor (api/releases.js → parseScheduledAt,
// server/release-core.js → MIN_SCHEDULE_LEAD_MS). Mantenha os dois em sincronia.
export const AGENDAMENTO_FOLGA_MIN_MS = 5 * 60_000;
// +60s de folga sobre o mínimo do servidor: o <input type="datetime-local">
// só tem precisão de minuto (trunca os segundos). Sem essa margem, perto da
// virada do minuto o horário sugerido/aceito no cliente cai a poucos segundos
// do mínimo real e o servidor recusa (INVALID_SCHEDULE_TIME) mesmo com a tela
// já validando como ok.
export const AGENDAMENTO_FOLGA_CLIENTE_MS = AGENDAMENTO_FOLGA_MIN_MS + 60_000;

// Horário de Brasília como string p/ <input type="datetime-local"> (sem lib de datas).
export function brasiliaDatetimeLocal(offsetMs = 0, agoraMs = Date.now()) {
  const d = new Date(agoraMs + offsetMs);
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
  });
  const p = fmt.formatToParts(d).reduce((acc, x) => { acc[x.type] = x.value; return acc; }, {});
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

// Valida o valor do <input type="datetime-local"> de agendamento com a mesma
// folga que o cliente oferece (AGENDAMENTO_FOLGA_CLIENTE_MS) — usado tanto no
// atributo `min` do input quanto na revalidação no clique de "Agendar".
export function agendamentoMinimoValido(valorLocal, agoraMs = Date.now()) {
  return !!valorLocal && valorLocal >= brasiliaDatetimeLocal(AGENDAMENTO_FOLGA_CLIENTE_MS, agoraMs);
}

async function tokenSessao() {
  try {
    const { data } = await supabase.auth.getSession();
    return data?.session?.access_token || null;
  } catch {
    // Se getSession() falhar (ex.: sessão expirando bem nesta hora), trata
    // como "sem sessão" em vez de deixar a exceção subir sem tratamento —
    // isso travava quem chamava (ex.: botão preso em "Enviando…" para sempre).
    return null;
  }
}

export async function chamarReleases(body) {
  const token = await tokenSessao();
  if (!token) return { httpStatus: 401, body: { error: "sessao_ausente" } };
  let response;
  try {
    response = await fetch("/api/releases", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    });
  } catch {
    return { httpStatus: 0, body: { error: "rede" } };
  }
  let json = null;
  try { json = await response.json(); } catch { /* corpo não-JSON */ }
  return { httpStatus: response.status, body: json || {} };
}

export const buscarPreflight = () => chamarReleases({ action: "preflight" });
export const buscarStatus = (releaseId) => chamarReleases({ action: "status", ...(releaseId ? { releaseId } : {}) });
export const buscarScriptMigration = (file, targetSha) => chamarReleases({ action: "migration_sql", file, targetSha });
export const buscarHistorico = (limit) => chamarReleases({ action: "history", ...(limit ? { limit } : {}) });
export const promover = ({ targetSha }) =>
  chamarReleases({ action: "promote", targetSha, confirmation: CONFIRMACAO_PROMOVER });
// Agenda a publicação para um instante futuro (mín. 1 min de folga); o
// Supabase Cron do HML dispara sozinho na hora certa — ver /api/releases-executor.
export const agendar = ({ targetSha, scheduledAtUtc }) =>
  chamarReleases({ action: "schedule", targetSha, scheduledAt: scheduledAtUtc, confirmation: CONFIRMACAO_AGENDAR });
// Só cancela uma release ainda não disparada (SCHEDULED/REQUESTED/WAITING) — nunca um build já em andamento no GitHub.
export const cancelarAgendamento = ({ releaseId }) =>
  chamarReleases({ action: "cancel", releaseId, confirmation: CONFIRMACAO_CANCELAR });

const BLOQUEIOS = {
  NO_CHANGES_TO_RELEASE: "A produção já está igual à homologação. Não há nada para atualizar.",
  BRANCH_DIVERGED: "A homologação não está alinhada com a produção (a produção tem alterações que a homologação não tem).",
  TARGET_SHA_CHANGED: "A homologação mudou enquanto você olhava. Atualize a tela.",
  GITHUB_UNAVAILABLE: "Não foi possível consultar o GitHub agora.",
  MIGRATIONS_UNAVAILABLE: "Não foi possível conferir os scripts de banco no GitHub. Aguarde e atualize a tela.",
};

export function textoBloqueio(code) {
  return BLOQUEIOS[code] || `Bloqueio: ${code}`;
}

/** Linha da conferência sobre os scripts de banco (puro, testável). */
export function textoDosScripts({ total, deProducao, conferidos = true }) {
  if (!conferidos) return "Scripts de banco ainda não conferidos.";
  if (total === 0) return "Sem script de banco.";
  const soHml = total - deProducao;
  const pulados = soHml > 0 ? ` Outros ${soHml} são só da homologação e não vão.` : "";
  return `${deProducao} script(s) de banco serão aplicados na produção antes da publicação.${pulados}`;
}

const ERROS = {
  USERS_ONLINE: "Há usuários usando a produção. Aguarde todos saírem.",
  PROD_CHECK_NOT_CONFIGURED: "A checagem de usuários do PROD ainda não está configurada neste site.",
  PROD_CHECK_UNAVAILABLE: "Não foi possível consultar os usuários do PROD agora.",
  RELEASE_NOT_READY: "A versão não está pronta para publicar. Atualize a tela.",
  RELEASE_ALREADY_IN_PROGRESS: "Já existe uma atualização em andamento.",
  GITHUB_RELEASE_UNAVAILABLE: "O robô de publicação não está configurado neste site. Use o site de homologação.",
  GITHUB_UNAVAILABLE: "Não foi possível consultar o GitHub para ler os scripts de banco agora.",
  WORKFLOW_DISPATCH_FAILED: "O GitHub não aceitou iniciar a publicação. Tente de novo.",
  RELEASE_REGISTRY_UNAVAILABLE: "Não foi possível registrar a atualização agora.",
  MIGRATION_SEM_ROLLBACK: "Uma migration pendente não tem um bloco \"-- Rollback:\" — corrija o arquivo antes de publicar.",
  MIGRATION_FAILED: "Um script de banco falhou ao rodar no PROD. O que já tinha sido aplicado nesta tentativa foi revertido.",
  MIGRATION_INCOMPATIVEL_PROD: "Um script de banco tem um comando que o PROD não aceita na atualização automática. Nada foi alterado — corrija o arquivo antes de publicar.",
  SIMULACAO_FALHOU: "O ensaio dos scripts de banco no PROD encontrou um erro. Nada foi alterado no PROD — corrija o script antes de publicar.",
  SIMULACAO_INDISPONIVEL: "Não foi possível ensaiar os scripts de banco no PROD (simulador ausente). Nada foi alterado.",
  PROD_MIGRATE_NOT_CONFIGURED: "A execução automática de scripts no PROD ainda não está configurada neste site.",
  INVALID_SCHEDULE_TIME: "Escolha um horário pelo menos 1 minuto no futuro.",
  RELEASE_NOT_CANCELABLE: "Essa atualização já começou a rodar e não pode mais ser cancelada por aqui.",
  RELEASE_NOT_FOUND: "Agendamento não encontrado — a tela já deve ter atualizado sozinha.",
  sessao_ausente: "Sua sessão expirou. Entre de novo.",
  rede: "Sem conexão com o servidor.",
};

export function textoErro(body, httpStatus) {
  const code = body?.error || "";
  if (ERROS[code]) return ERROS[code];
  if (httpStatus === 403) return "Só o administrador geral pode usar esta tela.";
  if (httpStatus === 404) return "Esta função não existe neste site. Use o site de homologação.";
  return "Algo deu errado. Tente de novo.";
}

// Etapas mostradas na tela durante a publicação.
export const ETAPAS = Object.freeze([
  { id: "pedido", label: "Pedido registrado" },
  { id: "testes", label: "Testes e build no GitHub" },
  { id: "publicacao", label: "Publicando na produção" },
  { id: "pronto", label: "Concluído" },
]);

/** Estado de cada etapa a partir do status da release (puro, testável). */
export function etapasDaRelease(status) {
  const ordem = { REQUESTED: 0, VALIDATING: 0, DISPATCHED: 1, RUNNING: 1, SUCCEEDED: 3, FAILED: -1, BLOCKED: -1, CANCELED: -1 };
  const pos = ordem[status];
  if (pos === undefined) return ETAPAS.map((e) => ({ ...e, estado: "pendente" }));
  if (pos === -1) {
    return ETAPAS.map((e, i) => ({ ...e, estado: i === 0 ? "feito" : i === 1 ? "erro" : "pendente" }));
  }
  if (status === "SUCCEEDED") return ETAPAS.map((e) => ({ ...e, estado: "feito" }));
  return ETAPAS.map((e, i) => ({ ...e, estado: i < pos ? "feito" : i === pos ? "andando" : "pendente" }));
}

export const STATUS_FINAIS = new Set(["SUCCEEDED", "FAILED", "BLOCKED", "CANCELED"]);

/**
 * Pode publicar? Retorna { pode, motivos[] } (puro, testável).
 * Os scripts de banco pendentes rodam automaticamente como parte da
 * publicação (RELEASE-AUTO-07) — não há mais confirmação manual prévia
 * aqui; o servidor resolve, aplica e reverte sozinho se algo falhar.
 */
export function podePublicar({ preflight }) {
  const motivos = [];
  if (!preflight) return { pode: false, motivos: ["Carregando…"] };
  if (!preflight.releaseReady) {
    (preflight.blockers || []).forEach((b) => motivos.push(textoBloqueio(b.code)));
    if (motivos.length === 0) motivos.push("A versão não está pronta.");
  }
  const prod = preflight.prodCheck;
  if (!prod?.ok) motivos.push(ERROS[prod?.error] || ERROS.PROD_CHECK_UNAVAILABLE);
  else if (prod.online > 0) motivos.push(`${prod.online} usuário(s) usando a produção agora.`);
  return { pode: motivos.length === 0, motivos };
}

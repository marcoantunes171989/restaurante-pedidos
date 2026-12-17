// ════════════════════════════════════════════════════════════
//  Microgate 08-B3-B — Cliente HTTP do aviso de manutenção (frontend).
//  Microgate 08-B5-B — helpers puros do Frontend Operation Guard.
//
//  Único consumidor previsto do fetch: useMaintenanceState. Lê GET
//  /api/maintenance (leitura pública, sem Authorization) e valida
//  defensivamente o payload — nunca confia ciegamente no shape
//  devolvido pela API. Nenhuma escrita, nenhum write fence de
//  autoridade: isto é puramente informativo (fase NOTICE) + UX
//  safety (isMaintenanceWriteBlocked / assertMaintenanceWriteAllowed).
// ════════════════════════════════════════════════════════════

const VALID_PHASES = new Set([
  "NORMAL",
  "NOTICE",
  "FENCING",
  "DRAINING",
  "QUIESCENT",
  "RELEASING",
  "SMOKE",
  "RECOVERING",
  "ABORTING",
  "FAILED",
  "CANCELED",
]);

// Timestamp ISO é string não vazia que o Date consegue interpretar.
function isValidIsoTimestamp(value) {
  return typeof value === "string" && value !== "" && Number.isFinite(new Date(value).getTime());
}

// Campos opcionais aceitam null/undefined; se vierem, precisam ser válidos.
const optional = (isValid) => (value) => value == null || isValid(value);

const isValidEpoch = (value) => Number.isInteger(value) && value >= 0;

// Regras por campo do payload, na ordem em que são conferidas.
const STATE_RULES = [
  ["phase", (value) => VALID_PHASES.has(value)],
  ["epoch", isValidEpoch],
  ["updatedAt", isValidIsoTimestamp],
  ["fenceEffectiveAt", optional(isValidIsoTimestamp)],
  ["noticeStartedAt", optional(isValidIsoTimestamp)],
  ["scheduledFor", optional(isValidIsoTimestamp)],
  ["messagePublic", optional((value) => typeof value === "string")],
];

// Projeta o payload cru no contrato normalizado do frontend. Qualquer campo
// fora do esperado (phase fora do enum, epoch inválido, timestamps
// malformados, updatedAt ausente) invalida o state inteiro — nunca inventa
// um valor default para preencher a lacuna.
function normalizeState(raw) {
  if (!raw || typeof raw !== "object") return null;
  if (!STATE_RULES.every(([campo, valido]) => valido(raw[campo]))) return null;

  const { phase, epoch, updatedAt } = raw;
  return {
    phase,
    epoch,
    fenceEffectiveAt: raw.fenceEffectiveAt ?? null,
    noticeStartedAt: raw.noticeStartedAt ?? null,
    scheduledFor: raw.scheduledFor ?? null,
    messagePublic: raw.messagePublic ?? null,
    updatedAt,
  };
}

// Busca o estado público de manutenção. Retorna sempre { ok: true, state }
// ou { ok: false, error } — nenhuma exception escapa daqui, exceto
// AbortError (propagada intacta para o caller identificar/tratar).
export async function fetchMaintenanceState({ signal } = {}) {
  let response;
  try {
    response = await fetch("/api/maintenance", {
      method: "GET",
      cache: "no-store",
      signal,
    });
  } catch (e) {
    if (e?.name === "AbortError") throw e;
    return { ok: false, error: "MAINTENANCE_FETCH_FAILED" };
  }

  if (!response.ok) {
    return { ok: false, error: "MAINTENANCE_FETCH_FAILED" };
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    return { ok: false, error: "MAINTENANCE_INVALID_PAYLOAD" };
  }

  if (!payload || typeof payload !== "object" || payload.ok !== true) {
    return { ok: false, error: "MAINTENANCE_INVALID_PAYLOAD" };
  }

  const state = normalizeState(payload.state);
  if (!state) {
    return { ok: false, error: "MAINTENANCE_INVALID_PAYLOAD" };
  }

  return { ok: true, state };
}

// ════════════════════════════════════════════════════════════
//  Microgate 08-B5-B — Frontend Operation Guard (UX safety).
//
//  Conjunto DISCRETO de fases bloqueantes. Não usar ordem lexical,
//  comparação >, <, localeCompare nem índice semântico de fase.
//  Unknown / ausente / NOTICE / NORMAL / CANCELED = fail-open.
//  Isto NÃO é autoridade de segurança: não faz fetch, poll,
//  Supabase, write nem side effect.
// ════════════════════════════════════════════════════════════

export const MAINTENANCE_FENCE_ACTIVE = "MAINTENANCE_FENCE_ACTIVE";

const WRITE_BLOCKING_PHASES = new Set([
  "FENCING",
  "DRAINING",
  "QUIESCENT",
  "RELEASING",
  "SMOKE",
  "RECOVERING",
  "ABORTING",
  "FAILED",
]);

const MAINTENANCE_FENCE_MESSAGE =
  "Manutenção em andamento. Novas operações estão temporariamente pausadas.";

export function isMaintenanceWriteBlocked(state) {
  if (!state || typeof state !== "object") return false;
  return WRITE_BLOCKING_PHASES.has(state.phase);
}

export function assertMaintenanceWriteAllowed(state) {
  if (!isMaintenanceWriteBlocked(state)) return;
  const error = new Error(MAINTENANCE_FENCE_MESSAGE);
  error.code = MAINTENANCE_FENCE_ACTIVE;
  error.phase = state.phase;
  throw error;
}

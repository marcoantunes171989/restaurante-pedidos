// ════════════════════════════════════════════════════════════
//  PDB-I1B — Contrato estático de admissão canônica de sessão.
//
//  Fonte comum para I1C/I3C: só constantes congeladas e funções puras.
//  Sem rede, sem banco, sem segredo, sem Realtime, sem executor de drain.
// ════════════════════════════════════════════════════════════

import { ACCESS_HEARTBEAT_MS, ACCESS_PRESENCE } from "../src/lib/accessControl/constants.js";
import {
  isSessionSurface,
  SESSION_SURFACES,
  surfaceFromAppTab,
  surfaceFromPathname,
} from "../src/lib/accessControl/sessionSurfaces.js";
import { LOGIN_GATE_STATES } from "./db-release-contract.js";

export {
  SESSION_SURFACES,
  isSessionSurface,
  surfaceFromAppTab,
  surfaceFromPathname,
};

// ── vocabulário ──────────────────────────────────────────────

export const SESSION_STATUSES = Object.freeze(["ACTIVE", "CLOSED", "EXPIRED"]);

export const SESSION_ADMISSION_CODES = Object.freeze([
  "SESSION_ADMISSION_ALLOWED",
  "MAINTENANCE_LOGIN_LOCKED",
  "SESSION_EXPIRED",
  "SESSION_CLOSED",
  "SESSION_NOT_FOUND",
  "SESSION_FORBIDDEN",
]);

/** Fases do release que impedem login funcional (PDB-A2), mesmo que o login_gate derive para OPEN. */
export const LOGIN_INCOMPATIBLE_PHASES = Object.freeze([
  "FENCING",
  "DRAINING",
  "QUIESCENT",
  "RELEASING",
  "BACKING_UP",
  "MIGRATING",
]);

// ── tempos ───────────────────────────────────────────────────

/**
 * Intervalo do heartbeat do cliente (Controle de Acessos): vem de
 * ACCESS_HEARTBEAT_MS (useUserSessionHeartbeat), 45s — não é número novo deste gate.
 */
export const HEARTBEAT_INTERVAL_SECONDS = ACCESS_HEARTBEAT_MS / 1000;

/**
 * Tempo de vida de uma sessão viva, contado no servidor (expires_at = now() + TTL;
 * o relógio do cliente não entra). Referências:
 *  - heartbeat do cliente: 45s
 *  - presença ONLINE (app_listar_sessoes): '2 minutes' = ACCESS_PRESENCE.ONLINE_MS (120_000)
 *  - ACCESS_PRESENCE.INATIVO_MS (600_000) é abandono de tela, não "sessão viva" do PDB
 *  - heartbeat de tab_dispositivos (120s) é independente e não governa o PDB
 *
 * 120s é o limiar ONLINE que o banco já usa; a razão 120/45 ≈ 2,67 aguenta um
 * heartbeat perdido mais o jitter sem expirar por engano.
 */
export const SELECTED_ALIVE_TTL_SECONDS = ACCESS_PRESENCE.ONLINE_MS / 1000;

/** Razão mínima TTL/heartbeat: sobreviver a 1 heartbeat perdido com margem de um intervalo. */
export const MIN_TTL_RATIO = 2;

export const TTL_RATIO = SELECTED_ALIVE_TTL_SECONDS / HEARTBEAT_INTERVAL_SECONDS;

export const TTL_RATIONALE =
  "TTL=120s casa com ACCESS_PRESENCE.ONLINE_MS e com o intervalo '2 minutes' de app_listar_sessoes; heartbeat cliente=45s (ratio 2.67). Presença INATIVO (10min) é observabilidade de UI, não critério PDB de sessão viva.";

// ── nomes no banco ───────────────────────────────────────────

export const CANONICAL_SESSION_TABLE = "app_active_sessions";

export const START_RPC = "app_canonical_session_start";
export const HEARTBEAT_RPC = "app_canonical_session_heartbeat";
export const CLOSE_RPC = "app_canonical_session_close";
export const ZERO_PROOF_RPC = "app_canonical_session_zero_proof";
export const TTL_SECONDS_RPC = "app_canonical_session_ttl_seconds";

export const LOGIN_GATE_SOURCE = "app_maintenance_state.login_gate";

// ── predicados de vocabulário ────────────────────────────────

export const isSessionStatus = (valor) => SESSION_STATUSES.includes(valor);

export const isSessionAdmissionCode = (valor) => SESSION_ADMISSION_CODES.includes(valor);

export const isLoginIncompatiblePhase = (fase) => LOGIN_INCOMPATIBLE_PHASES.includes(fase);

export const isLoginGateOpen = (loginGate) =>
  loginGate === "OPEN" && LOGIN_GATE_STATES.includes(loginGate);

/**
 * Admissão funcional: login_gate OPEN e fase compatível.
 * Fail-closed: gate ou fase ausentes não admitem.
 */
export function isFunctionalLoginAllowed({ loginGate, phase } = {}) {
  const faseInformada = phase != null && phase !== "";
  return isLoginGateOpen(loginGate) && faseInformada && !isLoginIncompatiblePhase(phase);
}

// ── tempo de vida da sessão ──────────────────────────────────

/** Instante (ms) em que a sessão expira; null se a base ou o TTL não forem válidos. (o antigo 3º parâmetro, ignorado, foi removido) */
export function expiresAtFrom(fromMs, ttlSeconds = SELECTED_ALIVE_TTL_SECONDS) {
  const baseMs = Number(fromMs);
  const ttl = Number(ttlSeconds);
  const valido = Number.isFinite(baseMs) && Number.isFinite(ttl) && ttl > 0;
  return valido ? baseMs + ttl * 1000 : null;
}

export function isCanonicalSessionAlive({ status, expiresAtMs, closedAtMs, nowMs }) {
  const semFechamento = closedAtMs == null;
  const prazoValido = expiresAtMs != null && Number.isFinite(expiresAtMs);
  if (status !== "ACTIVE" || !semFechamento || !prazoValido) return false;
  return Number.isFinite(nowMs) && expiresAtMs > nowMs;
}

export function isTtlSafeAgainstHeartbeat(
  ttlSeconds = SELECTED_ALIVE_TTL_SECONDS,
  heartbeatSeconds = HEARTBEAT_INTERVAL_SECONDS,
) {
  const intervalosValidos = heartbeatSeconds > 0 && ttlSeconds > heartbeatSeconds;
  return intervalosValidos && ttlSeconds / heartbeatSeconds >= MIN_TTL_RATIO;
}

/** Prova de zero: nenhuma sessão viva e nenhum heartbeat depois de fechar o gate. */
export function isActiveSessionCountZero({
  aliveSessionCount,
  heartbeatAfterGateCloseCount,
} = {}) {
  return [aliveSessionCount, heartbeatAfterGateCloseCount].every((n) => Number(n) === 0);
}

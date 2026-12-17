import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ACCESS_HEARTBEAT_MS, ACCESS_PRESENCE } from "../../src/lib/accessControl/constants.js";
import {
  CANONICAL_SESSION_TABLE,
  CLOSE_RPC,
  HEARTBEAT_INTERVAL_SECONDS,
  HEARTBEAT_RPC,
  LOGIN_GATE_SOURCE,
  LOGIN_INCOMPATIBLE_PHASES,
  MIN_TTL_RATIO,
  SELECTED_ALIVE_TTL_SECONDS,
  SESSION_ADMISSION_CODES,
  SESSION_STATUSES,
  SESSION_SURFACES,
  START_RPC,
  TTL_RATIO,
  TTL_RATIONALE,
  ZERO_PROOF_RPC,
  expiresAtFrom,
  isActiveSessionCountZero,
  isCanonicalSessionAlive,
  isFunctionalLoginAllowed,
  isLoginGateOpen,
  isLoginIncompatiblePhase,
  isSessionAdmissionCode,
  isSessionStatus,
  isSessionSurface,
  isTtlSafeAgainstHeartbeat,
  surfaceFromAppTab,
  surfaceFromPathname,
} from "../../server/session-admission-contract.js";

const caminhoDoContrato = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../server/session-admission-contract.js",
);
const codigoDoContrato = readFileSync(caminhoDoContrato, "utf8");

describe("session-admission-contract — superfícies e status", () => {
  it("congela a lista de superfícies autenticadas e o reconhecimento de cada uma", () => {
    expect(SESSION_SURFACES).toEqual(["ADMIN", "PDV", "OPERACIONAL", "TABLET", "CARDAPIO_AUTH"]);
    expect(isSessionSurface("ADMIN")).toBe(true);
    expect(isSessionSurface("ANON_CARDAPIO")).toBe(false);
  });

  it.each([
    ["aba admin", surfaceFromAppTab, "admin", "ADMIN"],
    ["aba cashier", surfaceFromAppTab, "cashier", "PDV"],
    ["aba opmobile", surfaceFromAppTab, "opmobile", "OPERACIONAL"],
    ["aba kitchen", surfaceFromAppTab, "kitchen", "OPERACIONAL"],
    ["aba tablet", surfaceFromAppTab, "tablet", "TABLET"],
    ["rota /app/caixa", surfaceFromPathname, "/app/caixa", "PDV"],
    ["rota /cardapio/loja", surfaceFromPathname, "/cardapio/loja", "CARDAPIO_AUTH"],
  ])("deriva a superfície a partir da %s", (_origem, derivar, entrada, esperada) => {
    expect(derivar(entrada)).toBe(esperada);
  });

  it("congela status, códigos tipados e nomes das RPCs/tabela canônicas", () => {
    expect(SESSION_STATUSES).toEqual(["ACTIVE", "CLOSED", "EXPIRED"]);
    expect(isSessionStatus("ACTIVE")).toBe(true);
    for (const codigo of ["SESSION_ADMISSION_ALLOWED", "MAINTENANCE_LOGIN_LOCKED", "SESSION_EXPIRED"]) {
      expect(SESSION_ADMISSION_CODES).toContain(codigo);
    }
    expect(isSessionAdmissionCode("INVALID_CREDENTIALS")).toBe(false);

    expect({
      start: START_RPC,
      heartbeat: HEARTBEAT_RPC,
      close: CLOSE_RPC,
      zeroProof: ZERO_PROOF_RPC,
      tabela: CANONICAL_SESSION_TABLE,
      fonteDoGate: LOGIN_GATE_SOURCE,
    }).toEqual({
      start: "app_canonical_session_start",
      heartbeat: "app_canonical_session_heartbeat",
      close: "app_canonical_session_close",
      zeroProof: "app_canonical_session_zero_proof",
      tabela: "app_active_sessions",
      fonteDoGate: "app_maintenance_state.login_gate",
    });
  });
});

describe("session-admission-contract — TTL baseado no heartbeat real", () => {
  it("parte do heartbeat de 45s do Controle de Acessos, sem número inventado", () => {
    expect(ACCESS_HEARTBEAT_MS).toBe(45_000);
    expect(HEARTBEAT_INTERVAL_SECONDS).toBe(ACCESS_HEARTBEAT_MS / 1000);
    expect(HEARTBEAT_INTERVAL_SECONDS).toBe(45);

    expect(ACCESS_PRESENCE.ONLINE_MS).toBe(120_000);
    expect(SELECTED_ALIVE_TTL_SECONDS).toBe(ACCESS_PRESENCE.ONLINE_MS / 1000);
    expect(SELECTED_ALIVE_TTL_SECONDS).toBe(120);

    expect(TTL_RATIO).toBeCloseTo(120 / 45, 5);
    expect(TTL_RATIONALE).toMatch(/45s/);
    expect(TTL_RATIONALE).toMatch(/120s/);
  });

  it.each([
    ["valores atuais (padrão)", [], true],
    ["TTL 120s com heartbeat 45s", [120, 45], true],
    ["TTL 120s com heartbeat de 90s (cresceu demais)", [120, 90], false],
    ["TTL igual ao heartbeat", [45, 45], false],
  ])("avalia a segurança do TTL: %s", (_cenario, argumentos, seguro) => {
    expect(isTtlSafeAgainstHeartbeat(...argumentos)).toBe(seguro);
  });

  it("exige que o TTL atual respeite a razão mínima sobre o heartbeat", () => {
    expect(MIN_TTL_RATIO).toBe(2);
    expect(TTL_RATIO).toBeGreaterThanOrEqual(MIN_TTL_RATIO);
  });

  describe("expiração com relógio informado (sem relógio implícito do browser)", () => {
    const inicio = Date.UTC(2026, 0, 1, 12, 0, 0);
    const venceEm = inicio + 120_000;

    it("soma o TTL em segundos ao instante de início", () => {
      expect(expiresAtFrom(inicio, 120)).toBe(venceEm);
    });

    it.each([
      ["ativa e antes do vencimento", { status: "ACTIVE", expiresAtMs: venceEm, closedAtMs: null, nowMs: inicio + 119_000 }, true],
      ["ativa exatamente no vencimento", { status: "ACTIVE", expiresAtMs: venceEm, closedAtMs: null, nowMs: venceEm }, false],
      ["encerrada", { status: "CLOSED", expiresAtMs: venceEm, closedAtMs: inicio, nowMs: inicio + 1_000 }, false],
    ])("sessão %s está viva? %s", (_estado, sessao, viva) => {
      expect(isCanonicalSessionAlive(sessao)).toBe(viva);
    });
  });
});

describe("session-admission-contract — porta de login (login gate)", () => {
  it("só abre com o gate OPEN", () => {
    expect(isLoginGateOpen("OPEN")).toBe(true);
    expect(isLoginGateOpen("CLOSED")).toBe(false);
  });

  it.each([
    ["OPEN", "NORMAL", true],
    ["OPEN", "NOTICE", true],
    ["OPEN", "SMOKE", true],
    ["CLOSED", "NORMAL", false],
    ["OPEN", "FENCING", false],
    ["OPEN", "DRAINING", false],
    ["OPEN", "QUIESCENT", false],
    ["OPEN", "BACKING_UP", false],
    ["OPEN", "MIGRATING", false],
  ])("login com gate %s na fase %s admitido? %s", (loginGate, phase, admitido) => {
    expect(isFunctionalLoginAllowed({ loginGate, phase })).toBe(admitido);
  });

  it("sem informação nenhuma o login não é admitido", () => {
    expect(isFunctionalLoginAllowed({})).toBe(false);
  });

  it("classifica as fases incompatíveis com login", () => {
    expect(LOGIN_INCOMPATIBLE_PHASES).toContain("RELEASING");
    expect(isLoginIncompatiblePhase("NORMAL")).toBe(false);
  });

  it.each([
    ["nenhuma sessão viva e nenhum heartbeat após fechar o gate", { aliveSessionCount: 0, heartbeatAfterGateCloseCount: 0 }, true],
    ["ainda há uma sessão viva", { aliveSessionCount: 1, heartbeatAfterGateCloseCount: 0 }, false],
    ["houve heartbeat depois de fechar o gate", { aliveSessionCount: 0, heartbeatAfterGateCloseCount: 1 }, false],
  ])("prova de zero sessões ativas com %s: %s", (_cenario, contagens, zerado) => {
    expect(isActiveSessionCountZero(contagens)).toBe(zerado);
  });
});

describe("session-admission-contract — módulo puro", () => {
  it.each([
    ["chamadas fetch", /\bfetch\s*\(/],
    ["createClient", /\bcreateClient\b/],
    ["referência a supabase", /\bsupabase\b/i],
    ["segredos e tokens", /SERVICE_ROLE|password|access_token|refresh_token/i],
    ["módulos de rede ou banco", /\bnet\b|\bhttp\b|\bpg\b|\bpostgres\b/],
  ])("o código do contrato não contém %s", (_assunto, padrao) => {
    expect(codigoDoContrato).not.toMatch(padrao);
  });
});

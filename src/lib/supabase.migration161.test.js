import { describe, expect, it } from "vitest";
import {
  CANONICAL_SESSION_TABLE,
  CLOSE_RPC,
  HEARTBEAT_RPC,
  LOGIN_INCOMPATIBLE_PHASES,
  SELECTED_ALIVE_TTL_SECONDS,
  SESSION_ADMISSION_CODES,
  SESSION_STATUSES,
  SESSION_SURFACES,
  START_RPC,
  ZERO_PROOF_RPC,
} from "../../server/session-admission-contract.js";
import {
  SEGREDOS_PROIBIDOS,
  arquivosDaMigracao,
  exigir,
  lerMigracao,
  proibir,
  valoresDoIn,
} from "./testeMigracaoSql.js";
import {
  conferirTransacaoUnica,
  corpoDaTabela,
  extrairFuncao,
  posicao,
  semDollarQuote,
  todosOsGrants,
} from "./testeManutencaoSql.js";

// Sentinela estrutural da migration 161 (admissão canônica de sessão): tabela
// app_active_sessions sem acesso direto do browser, RPCs start/heartbeat/close
// com identidade server-side e a prova de zero sessões para o orquestrador.
const { bruto: sql, limpo: sqlLimpo } = lerMigracao("161_canonical_session_admission.sql");
const migration160 = lerMigracao("160_db_release_orchestrator_foundation.sql").bruto;

const sqlDeApply = semDollarQuote(sqlLimpo);
const corpoDe = (nome) => extrairFuncao(sqlLimpo, nome).corpo;

const TABELAS_DE_NEGOCIO = [
  "tab_pedidos",
  "tab_clientes",
  "tab_produtos",
  "tab_lojas",
  "tab_usuarios",
  "tab_comandas",
  "tab_caixas",
  "tab_financeiro",
  "tab_estoque",
  "tab_pagamentos",
];
const SESSOES = `public\\.${CANONICAL_SESSION_TABLE}`;

describe("migration 161 — existência e transação", () => {
  it("existe exatamente uma migration 161, seguida da 162 e da 163 do inventário atual", () => {
    expect(sql.length).toBeGreaterThan(0);
    expect(arquivosDaMigracao(161)).toEqual(["161_canonical_session_admission.sql"]);
    // PDB-I2D1: 162 (runtime hardening) e 163 (app_alternar_loja_usuarios).
    expect(arquivosDaMigracao(162)).toEqual(["162_db_release_runtime_hardening.sql"]);
    expect(arquivosDaMigracao(163)).toEqual(["163_app_alternar_loja_usuarios.sql"]);
  });

  it("é transacional: um BEGIN, um COMMIT e nenhum ROLLBACK", () => {
    exigir(sqlLimpo, [/^\s*begin\s*;/im, /^\s*commit\s*;/im]);
    expect(sqlLimpo.match(/^\s*begin\s*;/gim) || []).toHaveLength(1);
    expect(sqlLimpo.match(/^\s*commit\s*;/gim) || []).toHaveLength(1);
    proibir(sqlLimpo, [/^\s*rollback\s*;/im]);
  });

  it("o COMMIT é o último statement", () => {
    conferirTransacaoUnica(sqlLimpo);
  });
});

describe("migration 161 — tabela canônica", () => {
  it("cria a tabela com identidade, tempo, status e geração, e os CHECKs do contrato", () => {
    const corpo = corpoDaTabela(sqlLimpo, CANONICAL_SESSION_TABLE);
    exigir(
      corpo,
      [
        "id",
        "auth_user_id",
        "company_id",
        "device_id",
        "client_instance_id",
        "surface",
        "started_at",
        "last_heartbeat_at",
        "expires_at",
        "closed_at",
        "status",
        "maintenance_epoch",
        "maintenance_version",
        "created_at",
        "updated_at",
      ].map((coluna) => new RegExp(`\\b${coluna}\\b`, "i")),
    );
    expect(valoresDoIn(corpo, "app_active_sessions_surface_check")).toEqual([...SESSION_SURFACES]);
    expect(valoresDoIn(corpo, "app_active_sessions_status_check")).toEqual([...SESSION_STATUSES]);
  });

  it.each([/\bjwt\b/i, /\baccess_token\b/i, /\brefresh_token\b/i, /\bpassword\b/i, /\bauthorization\b/i])(
    "a tabela não guarda segredo (%s)",
    (padrao) => {
      proibir(corpoDaTabela(sqlLimpo, CANONICAL_SESSION_TABLE), [padrao]);
    },
  );

  it("o arquivo não carrega segredo", () => {
    proibir(sql, SEGREDOS_PROIBIDOS);
  });

  it("habilita RLS, não cria policy e revoga PUBLIC, anon e authenticated", () => {
    exigir(sqlLimpo, [
      new RegExp(`alter table ${SESSOES} enable row level security`, "i"),
      ...["public", "anon", "authenticated"].map(
        (papel) => new RegExp(`revoke all on table ${SESSOES} from ${papel}`, "i"),
      ),
    ]);
    proibir(sqlLimpo, [/create policy/i]);
  });

  it("nenhum GRANT da tabela vai para anon/authenticated nem concede escrita", () => {
    const grantsDaTabela = todosOsGrants(sqlLimpo).filter((grant) =>
      new RegExp(`on table ${SESSOES}`, "i").test(grant),
    );
    for (const grant of grantsDaTabela) {
      proibir(grant, [/\bto\b[^;]*\banon\b/i, /\bto\b[^;]*\bauthenticated\b/i, /\binsert\b|\bupdate\b|\bdelete\b/i]);
    }
  });
});

describe("migration 161 — DML", () => {
  it.each([
    /\binsert\s+into\b/i,
    /\bupdate\s+(?:only\s+)?public\./i,
    /\bdelete\s+from\b/i,
    /\bmerge\s+into\b/i,
    /\btruncate\s+/i,
  ])("o SQL de apply não tem DML de negócio (%s)", (padrao) => {
    proibir(sqlDeApply, [padrao]);
  });

  it("não usa COPY nem backfill", () => {
    proibir(sqlLimpo, [/\bcopy\s+/i]);
    proibir(sql, [/\bbackfill\b/i]);
  });

  it("o DML de lifecycle só atinge app_active_sessions", () => {
    const alvos = [
      ...sqlLimpo.matchAll(/\b(?:insert\s+into|update|delete\s+from)\s+public\.(\w+)/gi),
    ].map((par) => par[1]);
    expect(alvos.length).toBeGreaterThan(0);
    expect(new Set(alvos)).toEqual(new Set(["app_active_sessions"]));
    for (const negocio of [...TABELAS_DE_NEGOCIO, "tab_user_sessions"]) {
      expect(alvos).not.toContain(negocio);
    }
  });
});

describe("migration 161 — RPCs start/heartbeat/close e zero-proof", () => {
  it.each([START_RPC, HEARTBEAT_RPC, CLOSE_RPC, ZERO_PROOF_RPC])("define a RPC %s", (nome) => {
    exigir(sqlLimpo, [new RegExp(`create function public\\.${nome}`, "i")]);
  });

  it("as RPCs são SECURITY DEFINER com search_path = public", () => {
    exigir(sqlLimpo, [/security definer/i, /set search_path = public/i]);
  });

  it("start falha fechado com login_gate != OPEN e usa identidade server-side", () => {
    const start = corpoDe(START_RPC);
    exigir(start, [
      /auth\.uid\s*\(/,
      /app_usuario_id\s*\(/,
      /app_canonical_session_admission_allowed/,
      /MAINTENANCE_LOGIN_LOCKED/,
      /SESSION_ADMISSION_ALLOWED/,
      /tab_usuarios/,
      /loja_id/,
      /now\s*\(\)/,
      /app_canonical_session_ttl_seconds/,
    ]);
    proibir(start, [/\bp_user_id\b/, /\bp_email\b/, /\bp_company_id\b/]);
  });

  it("heartbeat não revive sessão com gate CLOSED nem reabre CLOSED/EXPIRED", () => {
    const heartbeat = corpoDe(HEARTBEAT_RPC);
    exigir(heartbeat, [
      /MAINTENANCE_LOGIN_LOCKED/,
      /SESSION_EXPIRED/,
      /SESSION_CLOSED/,
      /post_gate_close_heartbeat_count = post_gate_close_heartbeat_count \+ 1/,
    ]);
    exigir(sql, [/NÃO estende expires_at nem last_heartbeat_at/]);
    const gate = posicao(heartbeat, /v_gate_closed/, "v_gate_closed");
    const extensao = posicao(heartbeat, /expires_at = v_expires/, "extensão do expires_at");
    expect(extensao).toBeGreaterThan(gate);
  });

  it("close é idempotente", () => {
    exigir(corpoDe(CLOSE_RPC), [/SESSION_CLOSED/, /idempotent/, /status = 'CLOSED'/]);
  });

  it("zero-proof expõe os contadores e a geração, e só o service_role executa", () => {
    exigir(corpoDe(ZERO_PROOF_RPC), [
      /alive_session_count/,
      /stale_session_count/,
      /heartbeat_after_gate_close_count/,
      /oldest_alive_heartbeat/,
      /evaluated_at/,
      /maintenance_generation/,
      /active_session_count_zero/,
      /expires_at > v_now/,
    ]);
    exigir(sqlLimpo, [
      /revoke all on function public\.app_canonical_session_zero_proof\(\) from authenticated/i,
      /grant execute on function public\.app_canonical_session_zero_proof\(\) to service_role/i,
    ]);
    exigir(sql, [...SESSION_ADMISSION_CODES]);
  });

  it("o TTL server-side é de 120 segundos", () => {
    exigir(corpoDe("app_canonical_session_ttl_seconds"), [/\b120\b/]);
    expect(SELECTED_ALIVE_TTL_SECONDS).toBe(120);
    exigir(sql, [/TTL vivo canônico em segundos\. 120/]);
  });
});

describe("migration 161 — login_gate e legado", () => {
  it("usa o login_gate da 160 e as fases incompatíveis do PDB-A2", () => {
    exigir(migration160, [/login_gate text not null default 'OPEN'/i]);
    const permitido = corpoDe("app_canonical_session_admission_allowed");
    exigir(permitido, [/v_gate is distinct from 'OPEN'/]);
    exigir(
      permitido,
      LOGIN_INCOMPATIBLE_PHASES.map((fase) => `'${fase}'`),
    );
  });

  it("tab_user_sessions continua legado: sem cópia de histórico, sem drop, sem trocar app_sessao_iniciar", () => {
    exigir(sql, [/tab_user_sessions permanece legado/i]);
    proibir(sqlDeApply, [
      /insert\s+into\s+public\.tab_user_sessions/i,
      /update\s+public\.tab_user_sessions/i,
      /delete\s+from\s+public\.tab_user_sessions/i,
    ]);
    proibir(sqlLimpo, [
      /drop table(?:\s+if\s+exists)?\s+public\.tab_user_sessions/i,
      /create\s+or\s+replace\s+function\s+public\.app_sessao_iniciar/i,
    ]);
  });

  it.each([
    /alter publication/i,
    /add table public\.app_active_sessions/i,
    /session_drain/i,
    /wait for zero/i,
  ])("não publica Realtime nem cria executor de drain (%s)", (padrao) => {
    proibir(sqlLimpo, [padrao]);
  });

  it.each([/AmbientesAdmin/, /MaintenanceAdmin/, /rwnzggjxhxnfrhstbxkm/, /zzixvyspwszewhxzusot/])(
    "não toca UI admin nem PROD/HML (%s)",
    (padrao) => {
      proibir(sql, [padrao]);
    },
  );
});

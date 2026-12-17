import { describe, expect, it } from "vitest";
import {
  BACKUP_STATUSES,
  CONTROL_PLANE_TABLES,
  DB_ENVIRONMENTS,
  DB_MAINTENANCE_EVENT_TYPES,
  DB_PLAN_STATUSES,
  EXECUTION_STATUSES,
  EXECUTION_STEP_STATUSES,
  EXECUTION_STEP_TYPES,
  LEGACY_MAINTENANCE_EVENT_TYPES,
  LEGACY_MAINTENANCE_PHASES,
  LOGIN_GATE_STATES,
  MAINTENANCE_EVENT_TYPES,
  MAINTENANCE_PHASES,
  PLAN_KINDS,
  REQUIRED_READINESS_GATES,
  SCHEMA_CLASSIFICATIONS,
  SCHEMA_VALIDATION_RESULTS,
} from "../../server/db-release-contract.js";
import {
  SEGREDOS_PROIBIDOS,
  arquivosDaMigracao,
  exigir,
  lerMigracao,
  proibir,
  valoresDoIn,
} from "./testeMigracaoSql.js";
import {
  conferirColunas,
  conferirTransacaoUnica,
  corpoDaTabela,
  extrairFuncao,
  nomesCriados,
  nomesSubstituidos,
  posicao,
  semDollarQuote,
  todosOsGrants,
} from "./testeManutencaoSql.js";

// Sentinela estrutural da migration 160 (fundação do orquestrador de release
// de banco): só DDL, 6 tabelas de control plane sem acesso do browser, fases e
// event types ampliados, e os dois helpers que passam a conhecê-los.
const { bruto: sql, limpo: sqlLimpo } = lerMigracao("160_db_release_orchestrator_foundation.sql");
const migration153 = lerMigracao("153_maintenance_release_orchestration_core.sql").bruto;
const migration159 = lerMigracao("159_maintenance_abort_reopen_orchestration.sql").bruto;

const sqlDeApply = semDollarQuote(sqlLimpo);
const guard = extrairFuncao(sqlLimpo, "app_maintenance_orchestration_binding_guard").corpo;
const writeAssert = extrairFuncao(sqlLimpo, "app_assert_business_write_allowed").corpo;
const tabela = (nome) => corpoDaTabela(sqlLimpo, nome);
const aPartirDe = (texto, marcador) => texto.slice(posicao(texto, marcador, `marcador ${marcador}`));

describe("migration 160 — existência e transação", () => {
  it("existe exatamente uma migration 160", () => {
    expect(sql.length).toBeGreaterThan(0);
    expect(arquivosDaMigracao(160)).toEqual(["160_db_release_orchestrator_foundation.sql"]);
  });

  it("é transacional: um BEGIN, um COMMIT final e nenhum ROLLBACK", () => {
    exigir(sqlLimpo, [/^\s*begin\s*;/im, /^\s*commit\s*;/im]);
    conferirTransacaoUnica(sqlLimpo);
  });
});

describe("migration 160 — só DDL, nenhum DML", () => {
  it.each([
    ["INSERT INTO", /\binsert\s+into\b/i],
    ["UPDATE de tabela pública", /\bupdate\s+(?:only\s+)?public\./i],
    ["DELETE FROM", /\bdelete\s+from\b/i],
    ["MERGE INTO", /\bmerge\s+into\b/i],
    ["TRUNCATE", /\btruncate\s+(?:table\b)?/i],
    ["COPY", /(?:^|;)\s*copy\s+/im],
    ["CREATE TABLE ... AS SELECT", /create\s+table\s+[\s\S]*\bas\s+select\b/i],
    ["SELECT INTO", /\bselect\s+into\b/i],
  ])("o SQL de apply não contém %s", (_rotulo, padrao) => {
    proibir(sqlDeApply, [padrao]);
  });

  it("não usa COPY nem backfill em nenhum lugar", () => {
    proibir(sqlLimpo, [/\bcopy\s+/i]);
    proibir(sql, [/\bbackfill\b/i]);
  });

  it.each([
    /insert\s+into\s+public\.app_db_release_/i,
    /insert\s+into\s+public\.app_backup_runs/i,
    /insert\s+into\s+public\.app_schema_validation_results/i,
    /insert\s+into\s+public\.app_maintenance_/i,
    /update\s+public\.app_maintenance_state/i,
  ])("não semeia plano, execução, backup nem evento (%s)", (padrao) => {
    proibir(sqlDeApply, [padrao]);
  });
});

describe("migration 160 — fases BACKING_UP / MIGRATING / RELEASING", () => {
  it("amplia phase para 13 valores sem perder as 11 legadas", () => {
    const novas = valoresDoIn(
      aPartirDe(sqlLimpo, /add constraint app_maintenance_state_phase_check/i),
      "app_maintenance_state_phase_check",
    );
    expect(novas).toEqual([...MAINTENANCE_PHASES]);
    expect(novas).toHaveLength(13);
    for (const fase of [...LEGACY_MAINTENANCE_PHASES, "BACKING_UP", "MIGRATING", "RELEASING"]) {
      expect(novas, `fase ${fase}`).toContain(fase);
    }
  });

  it("RELEASING continua sendo release de app, sem edge nova para o banco", () => {
    exigir(sql, [/RELEASING continua significando APP RELEASE/i]);
    proibir(sqlLimpo, [
      /create\s+or\s+replace\s+function\s+public\.app_maintenance_orchestration_transition_internal/i,
      /\('QUIESCENT'\s*,\s*'BACKING_UP'\)/,
      /\('BACKING_UP'\s*,\s*'MIGRATING'\)/,
      /\('MIGRATING'\s*,\s*'SMOKE'\)/,
    ]);
  });
});

describe("migration 160 — login gate e tipo de plano", () => {
  it("modela login_gate OPEN/CLOSED com DEFAULT OPEN", () => {
    exigir(sqlLimpo, [/add column login_gate text not null default 'OPEN'/i]);
    expect(valoresDoIn(sqlLimpo, "app_maintenance_state_login_gate_check")).toEqual([...LOGIN_GATE_STATES]);
  });

  it("modela plan_kind APP_RELEASE/DB_MIGRATION como nullable", () => {
    exigir(sqlLimpo, [/add column plan_kind text null/i]);
    expect(valoresDoIn(sqlLimpo, "app_maintenance_state_plan_kind_check")).toEqual([...PLAN_KINDS]);
  });

  it("db_plan_id referencia o plano com ON DELETE SET NULL", () => {
    exigir(sqlLimpo, [
      /add column db_plan_id uuid null\s+references public\.app_db_release_plans\s*\(\s*id\s*\)\s*on delete set null/i,
    ]);
  });

  it("o CHECK de binding preserva o unbound legado e impede APP+DB juntos", () => {
    const achou = sqlLimpo.match(
      /app_maintenance_state_binding_kind_check[\s\S]*?check\s*\(([\s\S]*?)\)\s*;/i,
    );
    expect(achou, "binding_kind_check não encontrado").toBeTruthy();
    exigir(achou[1], [
      /plan_kind is null/i,
      /release_id is null/i,
      /db_plan_id is null/i,
      /plan_kind = 'APP_RELEASE'/i,
      /plan_kind = 'DB_MIGRATION'/i,
      /release_id is not null/i,
      /db_plan_id is not null/i,
    ]);
  });
});

describe("migration 160 — modelo de dados", () => {
  it("o contrato lista as 6 tabelas do control plane", () => {
    expect(CONTROL_PLANE_TABLES).toEqual([
      "app_db_release_plans",
      "app_db_release_plan_migrations",
      "app_db_release_executions",
      "app_db_release_execution_steps",
      "app_backup_runs",
      "app_schema_validation_results",
    ]);
  });

  it.each(CONTROL_PLANE_TABLES)("%s é criada sem IF NOT EXISTS", (nome) => {
    exigir(sqlLimpo, [new RegExp(`create table public\\.${nome}\\s*\\(`, "i")]);
    proibir(sqlLimpo, [new RegExp(`create table if not exists public\\.${nome}`, "i")]);
  });

  it("app_db_release_plans: colunas, status, ambiente e formato dos hashes", () => {
    const corpo = tabela("app_db_release_plans");
    conferirColunas(corpo, [
      "id",
      "environment",
      "target_release_sha",
      "base_sha",
      "plan_hash",
      "status",
      "scheduled_at",
      "created_at",
      "updated_at",
      "created_by",
      "approved_at",
      "approved_by",
      "readiness_generation",
      "migration_count",
    ]);
    expect(valoresDoIn(corpo, "app_db_release_plans_status_check")).toEqual([...DB_PLAN_STATUSES]);
    expect(valoresDoIn(corpo, "app_db_release_plans_environment_check")).toEqual([...DB_ENVIRONMENTS]);
    exigir(corpo, [/target_release_sha ~ '\^\[0-9a-f\]\{40\}\$'/, /plan_hash ~ '\^\[0-9a-f\]\{64\}\$'/]);
  });

  it("app_db_release_plan_migrations: identidade além do filename", () => {
    const corpo = tabela("app_db_release_plan_migrations");
    conferirColunas(corpo, [
      "id",
      "plan_id",
      "migration_order",
      "filename",
      "git_blob",
      "sha256",
      "bytes",
      "classification",
      "created_at",
    ]);
    exigir(corpo, [
      /migration_order > 0/,
      /bytes >= 0/,
      /sha256 ~ '\^\[0-9a-f\]\{64\}\$'/,
      /git_blob is null or git_blob ~ '\^\[0-9a-f\]\{40\}\$'/,
      /unique\s*\(\s*plan_id,\s*migration_order\s*\)/i,
      /unique\s*\(\s*plan_id,\s*filename\s*\)/i,
    ]);
    expect(valoresDoIn(corpo, "app_db_release_plan_migrations_classification_check")).toEqual([
      ...SCHEMA_CLASSIFICATIONS,
    ]);
  });

  it("app_db_release_executions: colunas e status", () => {
    const corpo = tabela("app_db_release_executions");
    conferirColunas(corpo, [
      "id",
      "plan_id",
      "environment",
      "status",
      "correlation_id",
      "executor_id",
      "started_at",
      "completed_at",
      "heartbeat_at",
      "failure_code",
      "failure_message",
      "created_at",
    ]);
    expect(valoresDoIn(corpo, "app_db_release_executions_status_check")).toEqual([...EXECUTION_STATUSES]);
  });

  it("app_db_release_execution_steps: colunas, tipos, status e evidência sem authorization", () => {
    const corpo = tabela("app_db_release_execution_steps");
    conferirColunas(corpo, [
      "id",
      "execution_id",
      "step_order",
      "step_type",
      "status",
      "started_at",
      "completed_at",
      "evidence",
      "error_code",
      "error_message",
      "created_at",
    ]);
    expect(valoresDoIn(corpo, "app_db_release_execution_steps_type_check")).toEqual([
      ...EXECUTION_STEP_TYPES,
    ]);
    expect(valoresDoIn(corpo, "app_db_release_execution_steps_status_check")).toEqual([
      ...EXECUTION_STEP_STATUSES,
    ]);
    exigir(corpo, [/evidence jsonb/i, /not \(evidence \? 'authorization'\)/i]);
  });

  it("app_backup_runs: estados do backup, sem provider real", () => {
    const corpo = tabela("app_backup_runs");
    conferirColunas(corpo, [
      "id",
      "plan_id",
      "execution_id",
      "environment",
      "provider",
      "provider_backup_id",
      "status",
      "started_at",
      "completed_at",
      "verified_at",
      "provider_metadata",
      "integrity_evidence",
      "requested_by",
      "correlation_id",
      "created_at",
      "updated_at",
    ]);
    expect(valoresDoIn(corpo, "app_backup_runs_status_check")).toEqual([...BACKUP_STATUSES]);
    proibir(sqlLimpo, [
      /create(?:\s+or\s+replace)?\s+function[\s\S]*createBackup/i,
      /\bpg_dump\s*\(/i,
      /createBackup\s*\(/i,
    ]);
  });

  it("app_schema_validation_results: classificação e resultado", () => {
    const corpo = tabela("app_schema_validation_results");
    conferirColunas(corpo, [
      "id",
      "plan_id",
      "plan_migration_id",
      "filename",
      "sha256",
      "classification",
      "validator_version",
      "result",
      "findings",
      "validated_at",
      "created_at",
    ]);
    expect(valoresDoIn(corpo, "app_schema_validation_results_classification_check")).toEqual([
      ...SCHEMA_CLASSIFICATIONS,
    ]);
    expect(valoresDoIn(corpo, "app_schema_validation_results_result_check")).toEqual([
      ...SCHEMA_VALIDATION_RESULTS,
    ]);
  });

  it.each([
    /create table public\.app_user_sessions/i,
    /create table public\.app_canonical_sessions/i,
    /\btab_user_sessions\b/i,
    /\bheartbeat\b/i,
  ])("não cria session registry nem toca tab_user_sessions (%s)", (padrao) => {
    proibir(sqlLimpo, [padrao]);
  });
});

describe("migration 160 — event types", () => {
  it("amplia event_type de 18 para 42 sem remover valores antigos", () => {
    const achou = sqlLimpo.match(
      /add constraint app_maintenance_events_event_type_check\s+check \(event_type in \(([\s\S]*?)\)\)/i,
    );
    expect(achou, "novo CHECK de event_type não encontrado").toBeTruthy();
    const valores = [...achou[1].matchAll(/'([A-Z_]+)'/g)].map((par) => par[1]);
    expect(valores).toEqual([...MAINTENANCE_EVENT_TYPES]);
    expect(valores).toHaveLength(42);
    for (const tipo of [...LEGACY_MAINTENANCE_EVENT_TYPES, ...DB_MAINTENANCE_EVENT_TYPES]) {
      expect(valores, `evento ${tipo}`).toContain(tipo);
    }
  });

  it.each([
    /insert\s+into\s+public\.app_maintenance_events/i,
    /insert\s+into\s+public\.app_release_events/i,
  ])("não cria eventos neste gate (%s)", (padrao) => {
    proibir(sqlDeApply, [padrao]);
  });
});

describe("migration 160 — RLS e mutação pelo browser", () => {
  it.each(CONTROL_PLANE_TABLES)("%s habilita RLS", (nome) => {
    exigir(sqlLimpo, [new RegExp(`alter table public\\.${nome} enable row level security`, "i")]);
  });

  it("não cria nenhuma policy", () => {
    proibir(sqlLimpo, [/create policy/i]);
  });

  it.each(CONTROL_PLANE_TABLES)("%s revoga PUBLIC, anon e authenticated", (nome) => {
    exigir(
      sqlLimpo,
      ["public", "anon", "authenticated"].map(
        (papel) => new RegExp(`revoke all on table public\\.${nome} from ${papel}`, "i"),
      ),
    );
  });

  it("nenhum GRANT vai para anon, authenticated ou public", () => {
    for (const grant of todosOsGrants(sqlLimpo)) {
      proibir(
        grant,
        ["anon", "authenticated", "public"].map((papel) => new RegExp(`\\bto\\b[^;]*\\b${papel}\\b`, "i")),
      );
    }
  });

  it("não expõe service role key nem token", () => {
    proibir(sql, SEGREDOS_PROIBIDOS);
  });
});

describe("migration 160 — helpers que precisam conhecer os novos valores", () => {
  it("substitui só binding_guard e write_assert, sem criar RPC nova", () => {
    expect([...nomesSubstituidos(sqlLimpo)].sort()).toEqual([
      "app_assert_business_write_allowed",
      "app_maintenance_orchestration_binding_guard",
    ]);
    expect(nomesCriados(sqlLimpo)).toEqual([]);
    proibir(sqlLimpo, [
      /create(?:\s+or\s+replace)?\s+function\s+public\.app_maintenance_orchestration_(backup|migrate|db_start)/i,
    ]);
  });

  it("binding_guard preserva o bind APP e o reopen clear, e acrescenta o bind DB", () => {
    exigir(sql, [/FUTURE B17 REOPEN CLEAR/]);
    exigir(guard, [
      /APP_RELEASE/,
      /DB_MIGRATION/,
      /Binding APP e DB não podem coexistir/,
      /SMOKE/,
      /NORMAL/,
    ]);
  });

  it("write_assert trata BACKING_UP/MIGRATING como fence e preserva RELEASING", () => {
    exigir(writeAssert, [/'BACKING_UP'/, /'MIGRATING'/, /'RELEASING'/, /'NORMAL'/, /MAINTENANCE_FENCE_ACTIVE/]);
  });

  it("não altera o transition_internal nem as edges APP", () => {
    proibir(sqlLimpo, [
      /create\s+or\s+replace\s+function\s+public\.app_maintenance_orchestration_transition_internal/i,
    ]);
    exigir(migration153, [/'QUIESCENT'\s*,\s*'RELEASING'/]);
    exigir(migration159, [/MAINTENANCE_REOPENED/]);
  });
});

describe("migration 160 — o contrato server-side casa com a migration", () => {
  it("as constantes do módulo batem com as constraints", () => {
    expect(REQUIRED_READINESS_GATES).toHaveLength(17);
    expect(PLAN_KINDS).toEqual(["APP_RELEASE", "DB_MIGRATION"]);
    expect(LOGIN_GATE_STATES).toEqual(["OPEN", "CLOSED"]);
    expect(MAINTENANCE_PHASES).toHaveLength(13);
    expect(MAINTENANCE_EVENT_TYPES).toHaveLength(42);
  });

  it.each([
    /\/readiness/i,
    /apply_migration/i,
    /AmbientesAdmin/i,
    /MaintenanceAdmin/i,
    /LoginPage/i,
  ])("não toca UI, API de readiness nem apply_migration (%s)", (padrao) => {
    proibir(sqlLimpo, [padrao]);
  });

  it.each(["rwnzggjxhxnfrhstbxkm", "zzixvyspwszewhxzusot"])(
    "não cita o projeto Supabase %s",
    (projeto) => {
      proibir(sql, [projeto]);
    },
  );

  it("o precheck e o postcheck 160 existem, o postcheck antes do COMMIT", () => {
    exigir(sql, [/precheck 160/i, /postcheck 160/i]);
    const postcheck = posicao(sql, /postcheck 160/i, "postcheck 160");
    const commit = posicao(sql, /^\s*commit\s*;/im, "commit");
    expect(commit).toBeGreaterThan(postcheck);
  });
});

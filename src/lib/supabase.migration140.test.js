import { describe, expect, it } from "vitest";
import {
  SEGREDOS_PROIBIDOS,
  arquivosDaMigracao,
  comandosSql,
  conferirTransacao,
  exigir,
  lerMigracao,
  proibir,
  valoresDoIn,
} from "./testeMigracaoSql.js";

// Sentinela estrutural da migration 140 (estado de manutenção): tabelas
// app_maintenance_state/events, view pública segura, ACLs mínimas e postchecks.
const { bruto: sql, limpo: sqlLimpo } = lerMigracao("140_maintenance_state.sql");
const migration138 = lerMigracao("138_release_control_plane.sql").bruto;
const migration139 = lerMigracao("139_release_events_timeline.sql").bruto;

const ESTADO = "public\\.app_maintenance_state";
const EVENTOS = "public\\.app_maintenance_events";
const VISAO = "public\\.vw_app_maintenance_public";

const FASES = [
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
];

const TIPOS_DE_EVENTO = [
  "NOTICE_STARTED",
  "NOTICE_TICK",
  "FENCE_STARTED",
  "DRAIN_STARTED",
  "OPERATION_BEGUN",
  "OPERATION_DRAINED",
  "OPERATION_EXPIRED",
  "QUIESCENCE_REACHED",
  "QUIESCENCE_PROBE_PASSED",
  "RELEASE_STARTED",
  "SMOKE_STARTED",
  "RECOVERY_STARTED",
  "MAINTENANCE_COMPLETED",
  "MAINTENANCE_ABORTED",
  "MAINTENANCE_FAILED",
  "MAINTENANCE_CANCELED",
];

const ORIGENS = ["api", "ticker", "executor", "probe"];

const COLUNAS_DA_VISAO = [
  "phase",
  "epoch",
  "fence_effective_at",
  "notice_started_at",
  "scheduled_for",
  "message_public",
  "updated_at",
];

const CAMPOS_INTERNOS = [
  "reason",
  "release_id",
  "target_sha",
  "timeout_at",
  "abort_reason",
  "result_code",
  "message_operator",
  "created_by_email",
  "updated_by_email",
  "actor_email",
];

// Todo GRANT que cita o objeto, para checar o que NÃO foi concedido.
const grantsSobre = (objeto) =>
  comandosSql(sqlLimpo, "grant").filter((grant) => new RegExp(`${objeto}\\b`, "i").test(grant));

const revokeAll = (tabela, papel) =>
  new RegExp(`revoke all on table ${tabela} from ${papel}`, "i");

// Quem nunca pode receber GRANT neste arquivo.
function conferirSemGrantParaClientes(grants) {
  for (const grant of grants) {
    for (const papel of ["anon", "authenticated", "public"]) {
      proibir(grant, [new RegExp(`\\bto\\b[^;]*\\b${papel}\\b`, "i")]);
    }
  }
}

// Seleção da view: texto entre `select` e `from app_maintenance_state`.
function projecaoDaVisao() {
  const achou = sqlLimpo.match(
    /create view public\.vw_app_maintenance_public[\s\S]*?select\s+([\s\S]*?)\s+from public\.app_maintenance_state/i,
  );
  expect(achou).toBeTruthy();
  return achou[1];
}

describe("migration 140 — existência e transação", () => {
  it("arquivo existe, é legível e é a única 140", () => {
    expect(sql.length).toBeGreaterThan(0);
    expect(arquivosDaMigracao(140)).toEqual(["140_maintenance_state.sql"]);
  });

  it("é transacional e o COMMIT é o último statement", () => {
    conferirTransacao(sql, sqlLimpo);
  });
});

describe("migration 140 — 138/139 intactas", () => {
  it.each([
    ["138", migration138, /create table public\.app_release_runs/i],
    ["139", migration139, /create table public\.app_release_events/i],
  ])("o arquivo da migration %s não conhece a manutenção", (_numero, texto, criacao) => {
    exigir(texto, [criacao]);
    proibir(texto, [/app_maintenance_/i, /vw_app_maintenance_public/i]);
  });

  it("não altera app_release_runs nem app_release_events", () => {
    proibir(sqlLimpo, [
      /alter table public\.app_release_runs/i,
      /alter table public\.app_release_events/i,
      /create table public\.app_release_/i,
    ]);
  });
});

describe("migration 140 — app_maintenance_state", () => {
  it("cria a tabela sem IF NOT EXISTS", () => {
    exigir(sqlLimpo, [new RegExp(`create table ${ESTADO}\\s*\\(`, "i")]);
    proibir(sqlLimpo, [new RegExp(`create table if not exists ${ESTADO}`, "i")]);
  });

  it("insere o singleton global NORMAL epoch=0 version=1", () => {
    exigir(sqlLimpo, [
      new RegExp(`insert into ${ESTADO}\\s*\\(\\s*scope,\\s*phase,\\s*epoch,\\s*version\\s*\\)`, "i"),
      /values\s*\(\s*'global'\s*,\s*'NORMAL'\s*,\s*0\s*,\s*1\s*\)/i,
    ]);
  });

  it("restringe scope a global", () => {
    exigir(sqlLimpo, [/app_maintenance_state_scope_check/i, /scope = 'global'/i]);
  });

  it("restringe phase exatamente às 11 fases discretas", () => {
    expect(FASES).toHaveLength(11);
    exigir(sqlLimpo, [/app_maintenance_state_phase_check/i]);
    expect(valoresDoIn(sqlLimpo, "app_maintenance_state_phase_check")).toEqual(FASES);
  });

  it("exige epoch >= 0 e version >= 1", () => {
    exigir(sqlLimpo, [
      /app_maintenance_state_epoch_check/i,
      /epoch >= 0/i,
      /app_maintenance_state_version_check/i,
      /version >= 1/i,
    ]);
  });

  it("aceita target_sha NULL ou SHA-1 hexadecimal de 40 caracteres", () => {
    exigir(sqlLimpo, [
      /app_maintenance_state_target_sha_check/i,
      /target_sha is null or target_sha ~ '\^\[0-9a-f\]\{40\}\$'/,
    ]);
  });

  it("referencia app_release_runs com ON DELETE SET NULL", () => {
    exigir(sqlLimpo, [
      /references public\.app_release_runs\s*\(\s*id\s*\)\s*on delete set null/i,
    ]);
  });

  it("habilita RLS e não cria policies de cliente", () => {
    exigir(sqlLimpo, [new RegExp(`alter table ${ESTADO} enable row level security`, "i")]);
    proibir(sqlLimpo, [/create policy/i]);
  });
});

describe("migration 140 — ACL do state", () => {
  it.each(["public", "anon", "authenticated", "service_role"])(
    "faz REVOKE ALL de %s",
    (papel) => {
      exigir(sqlLimpo, [revokeAll(ESTADO, papel)]);
    },
  );

  it("concede só SELECT, UPDATE a service_role (sem INSERT/DELETE)", () => {
    exigir(sqlLimpo, [new RegExp(`grant select, update on table ${ESTADO} to service_role`, "i")]);
    const grants = grantsSobre("app_maintenance_state");
    expect(grants.length).toBeGreaterThan(0);
    for (const grant of grants) {
      proibir(grant, [/\binsert\b/i, /\bdelete\b/i, /\btruncate\b/i]);
    }
    conferirSemGrantParaClientes(grants);
  });
});

describe("migration 140 — view pública", () => {
  it("cria vw_app_maintenance_public com security_barrier", () => {
    exigir(sqlLimpo, [/create view public\.vw_app_maintenance_public/i, /security_barrier\s*=\s*true/i]);
  });

  it("projeta exatamente as 7 colunas públicas seguras", () => {
    expect(COLUNAS_DA_VISAO).toHaveLength(7);
    const colunas = projecaoDaVisao()
      .split(",")
      .map((coluna) => coluna.trim())
      .filter(Boolean);
    expect(colunas).toEqual(COLUNAS_DA_VISAO);
  });

  it("não expõe campos internos na view", () => {
    proibir(projecaoDaVisao().toLowerCase(), CAMPOS_INTERNOS);
  });

  it("concede SELECT a anon, authenticated e service_role, sem escrita", () => {
    exigir(sqlLimpo, [
      revokeAll(VISAO, "public"),
      new RegExp(
        `grant select on table ${VISAO} to anon,\\s*authenticated,\\s*service_role`,
        "i",
      ),
    ]);
    const grants = grantsSobre("vw_app_maintenance_public");
    expect(grants).toHaveLength(1);
    proibir(grants[0], [/\binsert\b/i, /\bupdate\b/i, /\bdelete\b/i]);
  });
});

describe("migration 140 — app_maintenance_events", () => {
  it("cria a tabela sem IF NOT EXISTS", () => {
    exigir(sqlLimpo, [new RegExp(`create table ${EVENTOS}\\s*\\(`, "i")]);
    proibir(sqlLimpo, [new RegExp(`create table if not exists ${EVENTOS}`, "i")]);
  });

  it("restringe event_type exatamente aos 16 tipos", () => {
    expect(TIPOS_DE_EVENTO).toHaveLength(16);
    exigir(sqlLimpo, [/app_maintenance_events_event_type_check/i]);
    expect(valoresDoIn(sqlLimpo, "app_maintenance_events_event_type_check")).toEqual(
      TIPOS_DE_EVENTO,
    );
  });

  it("restringe source exatamente às 4 origens", () => {
    expect(ORIGENS).toHaveLength(4);
    exigir(sqlLimpo, [/app_maintenance_events_source_check/i]);
    expect(valoresDoIn(sqlLimpo, "app_maintenance_events_source_check")).toEqual(ORIGENS);
  });

  it("é append-only: RLS, zero policies, SELECT+INSERT só em service_role", () => {
    exigir(sqlLimpo, [
      new RegExp(`alter table ${EVENTOS} enable row level security`, "i"),
      ...["public", "anon", "authenticated", "service_role"].map((papel) =>
        revokeAll(EVENTOS, papel),
      ),
      new RegExp(`grant select, insert on table ${EVENTOS} to service_role`, "i"),
    ]);
    const grants = grantsSobre("app_maintenance_events");
    expect(grants.length).toBeGreaterThan(0);
    for (const grant of grants) {
      proibir(grant, [/\bupdate\b/i, /\bdelete\b/i]);
    }
    conferirSemGrantParaClientes(grants);
  });

  it("cria os índices obrigatórios e o índice por epoch", () => {
    const indice = (nome, colunas) =>
      new RegExp(`create index ${nome}\\s+on ${EVENTOS}\\s*\\(\\s*${colunas}\\s*\\)`, "i");
    exigir(sqlLimpo, [
      indice("app_maintenance_events_created_at_idx", "created_at desc"),
      indice("app_maintenance_events_event_type_created_at_idx", "event_type,\\s*created_at desc"),
      indice("app_maintenance_events_epoch_created_at_idx", "maintenance_epoch,\\s*created_at desc"),
    ]);
  });
});

describe("migration 140 — postchecks fail-closed", () => {
  it("possui precheck e postchecks 140 antes do COMMIT", () => {
    exigir(sql, [/precheck 140/i, /postcheck 140/i]);
    const posPostcheck = sql.search(/postcheck 140/i);
    const posCommit = sql.search(/^\s*commit\s*;/im);
    expect(posPostcheck).toBeGreaterThan(-1);
    expect(posCommit).toBeGreaterThan(posPostcheck);
  });

  it("precheck bloqueia se 138 ausente ou se objetos novos já existem", () => {
    exigir(sqlLimpo, [
      /app_release_runs.*não existe|não existe.*app_release_runs/i,
      /app_maintenance_state já existe/i,
      /app_maintenance_events já existe/i,
      /vw_app_maintenance_public já existe/i,
    ]);
  });

  it("valida RLS, policy_count=0, grants, singleton e view", () => {
    exigir(sql, [
      "has_table_privilege(",
      "aclexplode(",
      "relrowsecurity",
      /policy_count=0/i,
      /singleton/i,
      /phase=%, epoch=%, version=%/i,
      "security_barrier=true",
    ]);
  });
});

describe("migration 140 — proibições de escopo", () => {
  it("não cria operation registry, guard, ticker, RPC nem trigger", () => {
    proibir(sqlLimpo, [
      /create\s+(or\s+replace\s+)?function/i,
      /create\s+trigger/i,
      /app_maintenance_operations/i,
      /maintenance_assert/i,
      /pg_cron/i,
      /create\s+table public\.(?!app_maintenance_state\b)(?!app_maintenance_events\b)/i,
      /create\s+view public\.(?!vw_app_maintenance_public\b)/i,
    ]);
  });

  it("não altera tabelas de negócio nem default privileges", () => {
    proibir(sqlLimpo, [
      /alter table public\.(?!app_maintenance_state\b)(?!app_maintenance_events\b)/i,
      "tab_impressoras",
      "tab_impressoes",
    ]);
    proibir(sqlLimpo.toLowerCase(), [/alter\s+default\s+privileges/]);
  });

  it("não contém token ou segredo hardcoded", () => {
    proibir(sql, SEGREDOS_PROIBIDOS);
  });
});

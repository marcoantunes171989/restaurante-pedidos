import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  SEGREDOS_PROIBIDOS,
  arquivosDaMigracao,
  comandosSql,
  conferirTransacao,
  exigir,
  lerMigracao,
  proibir,
} from "./testeMigracaoSql.js";

// Sentinela estrutural da migration 138 (plano de controle de releases):
// confere, no SQL real, a tabela app_release_runs, a ACL só service_role,
// os checks da máquina de estados e os postchecks fail-closed.
const { bruto: sql, limpo: sqlLimpo } = lerMigracao("138_release_control_plane.sql");
const migration137 = readFileSync("supabase/migrations/137_hardening_tab_impressoras.sql", "utf8");

const TABELA = "public\\.app_release_runs";
const ESTADOS_ATIVOS = ["REQUESTED", "SCHEDULED", "WAITING", "VALIDATING", "DISPATCHED", "RUNNING"];
const ESTADOS_FINAIS = ["SUCCEEDED", "FAILED", "BLOCKED", "CANCELED"];
const SHA_HEX_40 = (coluna) => new RegExp(`${coluna} ~ '\\^\\[0-9a-f\\]\\{40\\}\\$'`);

describe("migration 138 — existência e transação", () => {
  it("arquivo existe, é legível e é a única 138", () => {
    expect(sql.length).toBeGreaterThan(0);
    expect(arquivosDaMigracao(138)).toEqual(["138_release_control_plane.sql"]);
  });

  it("é transacional e o COMMIT é o último statement", () => {
    conferirTransacao(sql, sqlLimpo);
  });
});

describe("migration 138 — tabela app_release_runs", () => {
  it("cria a tabela e habilita RLS", () => {
    exigir(sqlLimpo, [
      new RegExp(`create table ${TABELA}\\s*\\(`, "i"),
      new RegExp(`alter table ${TABELA} enable row level security`, "i"),
    ]);
  });

  it("não cria policies para anon/authenticated", () => {
    proibir(sqlLimpo, [/create policy/i]);
  });
});

describe("migration 138 — ACL service_role only", () => {
  it.each(["public", "anon", "authenticated"])("faz REVOKE ALL de %s", (papel) => {
    exigir(sqlLimpo, [new RegExp(`revoke all on table ${TABELA} from ${papel}`, "i")]);
  });

  it("concede SELECT, INSERT, UPDATE, DELETE somente a service_role", () => {
    exigir(sqlLimpo, [
      new RegExp(`grant select, insert, update, delete on table ${TABELA} to service_role`, "i"),
    ]);
  });

  it("nenhum GRANT vai para anon/authenticated/PUBLIC", () => {
    const grants = comandosSql(sqlLimpo, "grant");
    expect(grants.length).toBeGreaterThan(0);
    for (const grant of grants) {
      for (const papel of ["anon", "authenticated", "public"]) {
        proibir(grant, [new RegExp(`\\bto\\b[^;]*\\b${papel}\\b`, "i")]);
      }
    }
  });
});

describe("migration 138 — checks de mode, status e SHA", () => {
  it("restringe mode a immediate/scheduled", () => {
    exigir(sqlLimpo, [/app_release_runs_mode_check/i, /mode in \('immediate',\s*'scheduled'\)/i]);
  });

  it("restringe status à máquina de estados completa", () => {
    exigir(sqlLimpo, [/app_release_runs_status_check/i]);
    exigir(
      sqlLimpo,
      [...ESTADOS_ATIVOS, ...ESTADOS_FINAIS].map((estado) => `'${estado}'`),
    );
  });

  it("exige SHA hexadecimal lowercase de 40 caracteres e base diferente de target", () => {
    exigir(sqlLimpo, [SHA_HEX_40("base_sha"), SHA_HEX_40("target_sha"), /base_sha <> target_sha/]);
  });
});

describe("migration 138 — índices", () => {
  it("cria o índice UNIQUE parcial single-active sobre os estados ativos", () => {
    exigir(sqlLimpo, [
      /create unique index app_release_runs_single_active_uidx/i,
      new RegExp(`on ${TABELA} \\(\\(true\\)\\)`, "i"),
    ]);
    exigir(
      sqlLimpo,
      ESTADOS_ATIVOS.map((estado) => `'${estado}'`),
    );
  });

  it("indexa created_at DESC, status e ids de run quando não nulos", () => {
    exigir(sqlLimpo, [
      /\(created_at desc\)/i,
      /app_release_runs_status_idx/i,
      /workflow_run_id is not null/i,
      /github_run_id is not null/i,
    ]);
  });
});

describe("migration 138 — postchecks fail-closed", () => {
  it("possui precheck e postcheck 138", () => {
    exigir(sql, [/precheck 138/i, /postcheck 138/i]);
  });

  it("valida tabela, RLS, ACL e índice single-active antes do COMMIT", () => {
    const posPostcheck = sql.search(/postcheck 138/i);
    const posCommit = sql.search(/^\s*commit\s*;/im);
    expect(posPostcheck).toBeGreaterThan(-1);
    expect(posCommit).toBeGreaterThan(posPostcheck);
    exigir(sql, ["has_table_privilege(", "aclexplode(", "app_release_runs_single_active_uidx"]);
  });
});

describe("migration 138 — proibições de escopo", () => {
  it("não contém token ou segredo hardcoded", () => {
    proibir(sql, SEGREDOS_PROIBIDOS);
  });

  it("não cria nem altera outras tabelas", () => {
    proibir(sqlLimpo, [
      /alter table public\.(?!app_release_runs\b)/i,
      /create table public\.(?!app_release_runs\b)/i,
      "tab_impressoras",
    ]);
  });

  it("não altera default privileges", () => {
    proibir(sqlLimpo.toLowerCase(), [/alter\s+default\s+privileges/]);
  });

  it("não toca a migration 137", () => {
    exigir(migration137, ["tab_impressoras"]);
    proibir(sql, ["tab_impressoras_all", "137_hardening_tab_impressoras"]);
  });
});

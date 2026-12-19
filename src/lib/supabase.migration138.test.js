import { readFileSync } from "node:fs";
import { it, expect, describe } from "vitest";
import {
  SEGREDOS_PROIBIDOS,
  arquivosDaMigracao,
  comandosSql,
  conferirTransacao,
  exigir,
  lerMigracao,
  proibir,
} from "./testeMigracaoSql.js";

/*
 * Migration 138 — plano de controle de releases (tabela app_release_runs).
 *
 * Sentinela estrutural: confere no SQL real a tabela, a ACL restrita a
 * service_role, os checks da máquina de estados, os índices e os postchecks
 * com falha fechada.
 */
const { bruto: sqlBruto, limpo: sqlSemComentarios } = lerMigracao("138_release_control_plane.sql");
const textoMigration137 = readFileSync("supabase/migrations/137_hardening_tab_impressoras.sql", "utf8");

const TABELA_RUNS = "public\\.app_release_runs";
const ESTADOS_EM_ANDAMENTO = ["REQUESTED", "SCHEDULED", "WAITING", "VALIDATING", "DISPATCHED", "RUNNING"];
const ESTADOS_ENCERRADOS = ["SUCCEEDED", "FAILED", "BLOCKED", "CANCELED"];
// Regex do check "<coluna> ~ '^[0-9a-f]{40}$'" (SHA de commit em hexadecimal minúsculo).
const checkSha40 = (coluna) => new RegExp(`${coluna} ~ '\\^\\[0-9a-f\\]\\{40\\}\\$'`);

describe("138 · arquivo e transação", () => {
  it("o arquivo existe, tem conteúdo e é a única migration 138", () => {
    expect(sqlBruto.length).toBeGreaterThan(0);
    expect(arquivosDaMigracao(138)).toEqual(["138_release_control_plane.sql"]);
  });

  it("roda em transação e o COMMIT é o último comando", () => {
    conferirTransacao(sqlBruto, sqlSemComentarios);
  });
});

describe("138 · tabela app_release_runs", () => {
  it("cria a tabela e liga o RLS", () => {
    exigir(sqlSemComentarios, [
      new RegExp(`create table ${TABELA_RUNS}\\s*\\(`, "i"),
      new RegExp(`alter table ${TABELA_RUNS} enable row level security`, "i"),
    ]);
  });

  it("não cria policy alguma para anon/authenticated", () => {
    proibir(sqlSemComentarios, [/create policy/i]);
  });
});

describe("138 · ACL só para service_role", () => {
  it.each(["public", "anon", "authenticated"])("revoga tudo de %s", (papel) => {
    exigir(sqlSemComentarios, [new RegExp(`revoke all on table ${TABELA_RUNS} from ${papel}`, "i")]);
  });

  it("concede SELECT, INSERT, UPDATE e DELETE apenas a service_role", () => {
    exigir(sqlSemComentarios, [
      new RegExp(`grant select, insert, update, delete on table ${TABELA_RUNS} to service_role`, "i"),
    ]);
  });

  it("nenhum GRANT chega a anon, authenticated ou PUBLIC", () => {
    const concessoes = comandosSql(sqlSemComentarios, "grant");
    expect(concessoes.length).toBeGreaterThan(0);
    for (const concessao of concessoes) {
      for (const papel of ["anon", "authenticated", "public"]) {
        proibir(concessao, [new RegExp(`\\bto\\b[^;]*\\b${papel}\\b`, "i")]);
      }
    }
  });
});

describe("138 · checks de mode, status e SHA", () => {
  it("mode só aceita immediate ou scheduled", () => {
    exigir(sqlSemComentarios, [/app_release_runs_mode_check/i, /mode in \('immediate',\s*'scheduled'\)/i]);
  });

  it("status cobre a máquina de estados inteira", () => {
    exigir(sqlSemComentarios, [/app_release_runs_status_check/i]);
    exigir(
      sqlSemComentarios,
      [...ESTADOS_EM_ANDAMENTO, ...ESTADOS_ENCERRADOS].map((estado) => `'${estado}'`),
    );
  });

  it("SHA em hexadecimal minúsculo de 40 caracteres e base diferente do alvo", () => {
    exigir(sqlSemComentarios, [checkSha40("base_sha"), checkSha40("target_sha"), /base_sha <> target_sha/]);
  });
});

describe("138 · índices", () => {
  it("índice UNIQUE parcial 'single-active' sobre os estados em andamento", () => {
    exigir(sqlSemComentarios, [
      /create unique index app_release_runs_single_active_uidx/i,
      new RegExp(`on ${TABELA_RUNS} \\(\\(true\\)\\)`, "i"),
    ]);
    exigir(
      sqlSemComentarios,
      ESTADOS_EM_ANDAMENTO.map((estado) => `'${estado}'`),
    );
  });

  it("indexa created_at DESC, status e os ids de execução quando preenchidos", () => {
    exigir(sqlSemComentarios, [
      /\(created_at desc\)/i,
      /app_release_runs_status_idx/i,
      /workflow_run_id is not null/i,
      /github_run_id is not null/i,
    ]);
  });
});

describe("138 · postchecks com falha fechada", () => {
  it("tem precheck e postcheck 138", () => {
    exigir(sqlBruto, [/precheck 138/i, /postcheck 138/i]);
  });

  it("o postcheck (tabela, RLS, ACL e índice single-active) roda antes do COMMIT", () => {
    const posPostcheck = sqlBruto.search(/postcheck 138/i);
    const posCommit = sqlBruto.search(/^\s*commit\s*;/im);
    expect(posPostcheck).toBeGreaterThan(-1);
    expect(posCommit).toBeGreaterThan(posPostcheck);
    exigir(sqlBruto, ["has_table_privilege(", "aclexplode(", "app_release_runs_single_active_uidx"]);
  });
});

describe("138 · limites de escopo", () => {
  it("sem token nem segredo escrito no arquivo", () => {
    proibir(sqlBruto, SEGREDOS_PROIBIDOS);
  });

  it("não cria nem altera outras tabelas", () => {
    proibir(sqlSemComentarios, [
      /alter table public\.(?!app_release_runs\b)/i,
      /create table public\.(?!app_release_runs\b)/i,
      "tab_impressoras",
    ]);
  });

  it("não mexe em default privileges", () => {
    proibir(sqlSemComentarios.toLowerCase(), [/alter\s+default\s+privileges/]);
  });

  it("não toca a migration 137", () => {
    exigir(textoMigration137, ["tab_impressoras"]);
    proibir(sqlBruto, ["tab_impressoras_all", "137_hardening_tab_impressoras"]);
  });
});

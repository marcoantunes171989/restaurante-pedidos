import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  SCHEMA_SAFETY_PARSER_VERSION,
  SCHEMA_SAFETY_VALIDATOR_VERSION,
  analyzeMigrationSet,
  analyzeMigrationSql,
  applyServerMigrationClassifications,
  bindSafetyEvidence,
  isSafetyEvidenceBound,
} from "../../server/db-migration-safety.js";
import { significantTokens, splitStatements, tokenizeSql, utf8ByteLength } from "../../server/db-sql-structure.js";
import { createDbReleasePlan, validateDbReleasePlan } from "../../server/db-release-plan.js";
import { RAIZ, lerFonte, sha1De, sha256De } from "./helpers/pdbLiberacao.js";

const fonteAnalisador = lerFonte("server/db-migration-safety.js");
const fonteEstrutura = lerFonte("server/db-sql-structure.js");
const fonteLoja = lerFonte("server/db-migration-safety-store.js");

const BLOB_160 = "7f2784b5720aece674d953b32da351db21085421";
const BLOB_161 = "a83bf385eae5fc088019ad455556fbe4f37e4a9d";

const blobGit = (sha) => execFileSync("git", ["cat-file", "blob", sha], { cwd: RAIZ });
const sha256Do = (conteudo) => createHash("sha256").update(conteudo).digest("hex");

function analisar(sql, { filename = "x.sql", identity } = {}) {
  return analyzeMigrationSql({ filename, sql, identity });
}

const codigosDe = (resultado) => resultado.findings.map((achado) => achado.code);
const classeDe = (sql) => analisar(sql).classification;

// Função plpgsql com o corpo informado, usada em vários cenários.
const funcaoComCorpo = (corpo) => `
  create function public.f() returns void language plpgsql as $$
  begin
    ${corpo}
  end;
  $$;
`;

describe("segurança de migration — contrato", () => {
  it("expõe versão determinística e parser estrutural", () => {
    expect(SCHEMA_SAFETY_VALIDATOR_VERSION).toBe("pdb-schema-safety-v1");
    expect(SCHEMA_SAFETY_PARSER_VERSION).toBe("pdb-sql-structure-v1");
    expect(fonteEstrutura).toContain("tokenizeSql");
    expect(fonteEstrutura).toContain("dollar_string");
    for (const fonte of [fonteAnalisador, fonteLoja]) {
      expect(fonte).not.toMatch(/\bfetch\s*\(/);
      expect(fonte).not.toMatch(/\beval\s*\(/);
      expect(fonte).not.toMatch(/(?:^|\n)\s*process\.env/);
    }
    expect(fonteAnalisador).not.toMatch(/new Function/);
  });

  it("não classifica por regex de substring no SQL cru", () => {
    expect(fonteAnalisador).not.toMatch(/sql\.(?:match|search)\(\s*\/(?:insert|update|delete)/i);
  });
});

describe("segurança de migration — análise léxica", () => {
  it("não dispara DML em comentário, string ou definição entre dollar-quotes", () => {
    const resultado = analisar(`
      -- UPDATE produtos SET preco = 1;
      comment on column x.y is 'UPDATE produtos SET preco = 1';
      ${funcaoComCorpo("UPDATE produtos SET preco = 1;")}
    `);
    expect(resultado.classification).toBe("REVIEW_REQUIRED");
    expect(resultado.dmlCount).toBe(0);
    expect(codigosDe(resultado)).not.toContain("TOP_LEVEL_DML");
    expect(codigosDe(resultado)).toContain("FUNCTION_BODY_DML");
  });

  it("não interpreta -- DROP TABLE como DROP ativo", () => {
    const resultado = analisar(`
      -- DROP TABLE public.clientes;
      comment on table public.x is 'DROP TABLE';
    `);
    expect(resultado.classification).toBe("SAFE_AUTO");
    expect(codigosDe(resultado)).not.toContain("DROP_TABLE");
  });

  it("ponto-e-vírgula dentro de dollar-quote não parte o statement", () => {
    const sql = `
      create function public.f() returns void language plpgsql as $$
      begin
        perform 1;
        perform 2;
      end;
      $$;
      comment on function public.f() is 'ok';
    `;
    const partido = splitStatements(sql);
    expect(partido.ok).toBe(true);
    expect(partido.statements).toHaveLength(2);

    const resultado = analisar(sql);
    expect(resultado.statementCount).toBe(2);
    expect(resultado.classification).toBe("REVIEW_REQUIRED");
  });

  it("aceita dollar-quote com tag", () => {
    const resultado = analisar(`
      create function public.f() returns integer language plpgsql as $function$
      begin
        return 1;
      end;
      $function$;
    `);
    expect(resultado.classification).toBe("REVIEW_REQUIRED");
    expect(codigosDe(resultado)).toContain("CREATE_FUNCTION");
  });

  it("identificador entre aspas não vira palavra-chave", () => {
    const resultado = analisar(`create table public."UPDATE" ("DELETE" text);`);
    expect(resultado.classification).toBe("SAFE_AUTO");
    expect(codigosDe(resultado)).not.toContain("TOP_LEVEL_DML");
  });

  it("comentário no meio de palavra-chave não a concatena (como no PostgreSQL)", () => {
    const sql = "UP/*x*/DATE t SET x = 1;";
    const valores = significantTokens(tokenizeSql(sql).tokens).map((token) => token.value);
    expect(valores).toEqual(["UP", "DATE", "t", "SET", "x", "=", "1", ";"]);

    const resultado = analisar(sql);
    expect(resultado.classification).toBe("PROHIBITED");
    expect(codigosDe(resultado)).toContain("SQL_UNPARSEABLE_OR_UNCERTAIN");
    expect(codigosDe(resultado)).not.toContain("TOP_LEVEL_DML");
  });

  it("UPDATE/*x*/ com a palavra completa continua sendo DML", () => {
    const resultado = analisar("UPDATE/*x*/ public.t SET x = 1;");
    expect(resultado.classification).toBe("PROHIBITED");
    expect(codigosDe(resultado)).toContain("TOP_LEVEL_DML");
  });
});

describe("segurança de migration — DML e DDL", () => {
  it.each([
    "INSERT INTO t VALUES (1);",
    "update t set x = 1;",
    "DELETE FROM t;",
    "MERGE INTO t USING s ON t.id = s.id WHEN MATCHED THEN UPDATE SET x = 1;",
    "TRUNCATE t;",
    "COPY t FROM stdin;",
  ])("%s é PROHIBITED", (sql) => {
    const resultado = analisar(sql);
    expect(resultado.classification).toBe("PROHIBITED");
    expect(resultado.dmlCount).toBeGreaterThan(0);
    expect(codigosDe(resultado)).toContain("TOP_LEVEL_DML");
  });

  it("CREATE TABLE AS SELECT e SELECT INTO são proibidos", () => {
    const criaTabelaPorSelect = analisar("create table t as select 1 as id;");
    expect(criaTabelaPorSelect.classification).toBe("PROHIBITED");
    expect(codigosDe(criaTabelaPorSelect)).toContain("CREATE_TABLE_AS");

    const selectInto = analisar("select * into t from s;");
    expect(selectInto.classification).toBe("PROHIBITED");
    expect(codigosDe(selectInto)).toContain("SELECT_INTO");
  });

  it("DROP TABLE, DROP COLUMN, ALTER TYPE e CASCADE são proibidos", () => {
    expect(classeDe("drop table public.t;")).toBe("PROHIBITED");
    expect(classeDe("alter table public.t drop column x;")).toBe("PROHIBITED");
    expect(classeDe("alter table public.t alter column x type int;")).toBe("PROHIBITED");
    expect(classeDe("drop table public.t cascade;")).toBe("PROHIBITED");
    expect(classeDe("alter type public.mood add value 'x';")).toBe("PROHIBITED");

    const soConstraint = codigosDe(analisar("alter table public.t drop constraint t_chk;"));
    expect(soConstraint).toContain("DROP_CONSTRAINT");
    expect(soConstraint).not.toContain("DROP_COLUMN");
  });

  it("ADD COLUMN anulável é SAFE_AUTO; com default exige revisão", () => {
    expect(classeDe("alter table public.t add column x text;")).toBe("SAFE_AUTO");

    const comDefault = analisar("alter table public.t add column x text default 'a';");
    expect(comDefault.classification).toBe("REVIEW_REQUIRED");
    expect(codigosDe(comDefault)).toContain("ADD_COLUMN_DEFAULT");
  });

  it.each([
    "create index t_idx on public.t (x);",
    "create index concurrently t_idx on public.t (x);",
    "alter table public.t add constraint t_pk primary key (id);",
    "alter table public.t enable row level security;",
    "grant select on public.t to service_role;",
  ])("%s exige revisão", (sql) => {
    expect(classeDe(sql)).toBe("REVIEW_REQUIRED");
  });

  it("CREATE TABLE simples e COMMENT ON são SAFE_AUTO", () => {
    expect(classeDe("create table public.t (id uuid primary key, nome text);")).toBe("SAFE_AUTO");
    expect(classeDe("comment on table public.t is 'hello UPDATE';")).toBe("SAFE_AUTO");
  });
});

describe("segurança de migration — código procedural", () => {
  it("DO com UPDATE é PROHIBITED; função com UPDATE exige revisão", () => {
    const bloco = analisar("do $$ begin update public.t set x = 1; end; $$;");
    expect(bloco.classification).toBe("PROHIBITED");
    expect(codigosDe(bloco)).toContain("DO_DML");

    const funcao = analisar(funcaoComCorpo("update public.t set x = 1;"));
    expect(funcao.classification).toBe("REVIEW_REQUIRED");
    expect(codigosDe(funcao)).toContain("FUNCTION_BODY_DML");
    expect(codigosDe(funcao)).not.toContain("TOP_LEVEL_DML");
  });

  it("DO com EXECUTE dinâmico é PROHIBITED; função com SQL dinâmico exige revisão", () => {
    const bloco = analisar("do $$ begin execute 'update t set x = 1'; end; $$;");
    expect(bloco.classification).toBe("PROHIBITED");
    expect(codigosDe(bloco)).toContain("DO_DYNAMIC_SQL");

    const funcao = analisar(funcaoComCorpo("execute 'update t set x = 1';"));
    expect(funcao.classification).toBe("REVIEW_REQUIRED");
    expect(codigosDe(funcao)).toContain("FUNCTION_BODY_DYNAMIC_SQL");
  });

  it("CALL e SELECT de função customizada são PROHIBITED", () => {
    const chamada = analisar("call public.custom_proc();");
    expect(chamada.classification).toBe("PROHIBITED");
    expect(codigosDe(chamada)).toContain("PROCEDURE_INVOCATION");

    const selecao = analisar("select public.custom_function();");
    expect(selecao.classification).toBe("PROHIBITED");
    expect(codigosDe(selecao)).toContain("FUNCTION_INVOCATION");
  });
});

describe("segurança de migration — vários statements e identidade", () => {
  it("um statement PROHIBITED domina o arquivo", () => {
    const resultado = analisar(`
      comment on table public.t is 'ok';
      insert into public.t values (1);
    `);
    expect(resultado).toMatchObject({
      classification: "PROHIBITED",
      statementCount: 2,
      safeAutoCount: 1,
      prohibitedCount: 1,
    });
  });

  it("BEGIN/COMMIT não são DML", () => {
    const resultado = analisar(`
      begin;
      comment on table public.t is 'x';
      commit;
    `);
    expect(resultado.classification).toBe("REVIEW_REQUIRED");
    expect(resultado.dmlCount).toBe(0);
    expect(codigosDe(resultado)).toContain("TRANSACTION_CONTROL");
  });

  it("SQL malformado é PROHIBITED", () => {
    const resultado = analisar("select 'unterminated");
    expect(resultado.classification).toBe("PROHIBITED");
    expect(codigosDe(resultado)).toContain("SQL_UNPARSEABLE_OR_UNCERTAIN");
    expect(resultado.passed).toBe(false);
  });

  it("o resultado amarra sha256 e versão do validador", () => {
    const sql = "comment on table public.t is 'x';";
    const sha = sha256Do(Buffer.from(sql, "utf8"));
    const resultado = analisar(sql, {
      identity: { sha256: sha, bytes: utf8ByteLength(sql), gitBlob: sha1De("a") },
    });
    expect(resultado.contentSha256).toBe(sha);
    expect(resultado.validatorVersion).toBe("pdb-schema-safety-v1");
    expect(resultado.identity.matched).toBe(true);

    const defasado = analisar(sql, { identity: { sha256: sha256De("b"), bytes: 1 } });
    expect(defasado.classification).toBe("PROHIBITED");
    expect(codigosDe(defasado)).toContain("IDENTITY_MISMATCH");
  });

  it("analyzeMigrationSet agrega por precedência", () => {
    const comRevisao = analyzeMigrationSet([
      { filename: "a.sql", sql: "comment on table public.t is 'x';", order: 1 },
      { filename: "b.sql", sql: "create index t_idx on public.t (id);", order: 2 },
    ]);
    expect(comRevisao).toMatchObject({
      overallClassification: "REVIEW_REQUIRED",
      allSafe: false,
      requiresReview: true,
      hasProhibited: false,
      migrationCount: 2,
    });

    const comProibida = analyzeMigrationSet([
      { filename: "a.sql", sql: "comment on table public.t is 'x';" },
      { filename: "b.sql", sql: "delete from public.t;" },
    ]);
    expect(comProibida.overallClassification).toBe("PROHIBITED");
    expect(comProibida.hasProhibited).toBe(true);
  });
});

describe("segurança de migration — autoridade sobre a classificação do plano", () => {
  const SQL_INSERT = "insert into t values (1);";

  it("o SQL do inventário sobrescreve o SAFE_AUTO declarado", () => {
    const classificadas = applyServerMigrationClassifications([{
      order: 1,
      filename: "x.sql",
      gitBlob: sha1De("c"),
      sha256: sha256De("d"),
      bytes: 12,
      classification: "SAFE_AUTO",
      sql: SQL_INSERT,
    }]);
    expect(classificadas.ok).toBe(true);
    expect(classificadas.source).toBe("server_analyzer");
    expect(classificadas.migrations[0].classification).toBe("PROHIBITED");
  });

  it("validar o plano usa a classificação do analisador quando há SQL", async () => {
    const planos = new Map();
    const migracoes = new Map();
    const loja = {
      async readCanonicalMigrationInventory() {
        return {
          ok: true,
          migrations: [{
            order: 1,
            filename: "160.sql",
            gitBlob: sha1De("c"),
            sha256: sha256Do(Buffer.from(SQL_INSERT, "utf8")),
            bytes: utf8ByteLength(SQL_INSERT),
            classification: "SAFE_AUTO",
            sql: SQL_INSERT,
          }],
        };
      },
      async createPlanRow(linha) {
        planos.set(linha.id, { ...linha });
        return { ok: true, row: { ...linha } };
      },
      async getPlanRow(id) {
        return planos.has(id)
          ? { ok: true, row: { ...planos.get(id) } }
          : { ok: false, error: "PLAN_NOT_FOUND" };
      },
      async listPlanMigrationRows(id) {
        return { ok: true, rows: [...(migracoes.get(id) ?? [])] };
      },
      async insertPlanMigrationRows(id, linhas) {
        migracoes.set(id, linhas.map((linha) => ({ ...linha })));
        return { ok: true };
      },
      async transitionPlanRow({ id, patch }) {
        Object.assign(planos.get(id), patch);
        return { ok: true, row: { ...planos.get(id) } };
      },
      async appendPlanEvent() {
        return { ok: true };
      },
    };

    const criado = await createDbReleasePlan({
      environment: "HML",
      targetReleaseSha: sha1De("a"),
      baseSha: sha1De("b"),
    }, { store: loja, nowMs: Date.UTC(2026, 8, 18) });
    const validado = await validateDbReleasePlan(
      { id: criado.plan.id },
      { store: loja, nowMs: Date.UTC(2026, 8, 18, 1) },
    );

    expect(validado.ok).toBe(true);
    expect(validado.plan.migrations[0].classification).toBe("PROHIBITED");
  });
});

describe("segurança de migration — migrations 160 e 161 canônicas", () => {
  function identidadeDoBlob(blob, filename, order) {
    const conteudo = blobGit(blob);
    return { filename, gitBlob: blob, sha256: sha256Do(conteudo), bytes: conteudo.length, order };
  }

  const migracoes = [
    ["160", BLOB_160, "160_db_release_orchestrator_foundation.sql", 1],
    ["161", BLOB_161, "161_canonical_session_admission.sql", 2],
  ];

  it.each(migracoes)("analisa o blob Git de %s sem modificar o arquivo", (_numero, blob, filename, order) => {
    const identity = identidadeDoBlob(blob, filename, order);
    const resultado = analyzeMigrationSql({ filename, sql: blobGit(blob).toString("utf8"), identity });

    expect(resultado.identity.matched).toBe(true);
    expect(["SAFE_AUTO", "REVIEW_REQUIRED", "PROHIBITED"]).toContain(resultado.classification);
    expect(resultado.statementCount).toBeGreaterThan(0);
    expect(resultado.validatorVersion).toBe("pdb-schema-safety-v1");
    expect(resultado.findings.length).toBeGreaterThan(0);
  });
});

describe("segurança de migration — vínculo da evidência", () => {
  it("versão divergente do validador invalida a evidência", () => {
    const analise = analyzeMigrationSet([{ filename: "a.sql", sql: "comment on table t is 'x';" }]);
    const planHash = sha256De("a");
    const evidencia = bindSafetyEvidence({ analysis: analise, planHash });

    expect(isSafetyEvidenceBound(evidencia, { planHash }).bound).toBe(true);
    expect(isSafetyEvidenceBound({ ...evidencia, validatorVersion: "old" }, { planHash }).bound).toBe(false);
    expect(isSafetyEvidenceBound(evidencia, { planHash: sha256De("b") }).reasonCode)
      .toBe("SCHEMA_SAFETY_PLAN_HASH_STALE");
  });
});

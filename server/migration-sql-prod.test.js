// Leitura do SQL das migrations para o executor do PROD (incidente da 285, 07/12/2026).
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  cabecaDoComando, comandosDoSql, ehComandoDeTransacao, problemasParaExecutorProd, sqlSemComandosDeTransacao,
} from "./migration-sql-prod.js";
import { escopoDaMigration, parseRollbackSql, prepararSqlParaAutomacao } from "./release-prod-migrate.js";

describe("comandosDoSql — separa comandos respeitando comentários, textos e corpos $$", () => {
  it("não corta dentro de corpo $$, $tag$, texto ou comentário", () => {
    const sql = [
      "create function f() returns int language plpgsql as $$ begin perform 1; return 1; end; $$;",
      "do $x$ begin raise notice 'a;b'; end $x$;",
      "select 'it''s; ok';",
      "-- comentário; com ponto e vírgula",
      "/* bloco; /* aninhado; */ ainda; */ select 2;",
    ].join("\n");
    expect(comandosDoSql(sql).map((c) => cabecaDoComando(c.texto).split(" ")[0])).toEqual(["create", "do", "select", "select"]);
  });

  it("$1 de parâmetro não é confundido com corpo $$", () => {
    expect(comandosDoSql("prepare p as select $1; select 2;")).toHaveLength(2);
  });
});

describe("ehComandoDeTransacao", () => {
  it.each(["begin;", "BEGIN TRANSACTION;", "start transaction isolation level serializable;", "commit;", "commit work;", "end;", "rollback;", "abort;", "savepoint s1;", "release savepoint s1;"])("%s", (c) => {
    expect(ehComandoDeTransacao(c)).toBe(true);
  });
  it.each(["do $$ begin null; end $$;", "select 'commit';", "-- commit;\nselect 1;", "create table begin_x (id int);"])("não: %s", (c) => {
    expect(ehComandoDeTransacao(c)).toBe(false);
  });
});

describe("sqlSemComandosDeTransacao — tira begin/commit em qualquer posição", () => {
  it("caso da 285: commit seguido de notify e de uma conferência", () => {
    const sql = "-- cabeçalho\nbegin;\n\ncreate or replace function f() returns int language sql as $$ select 1 $$;\n\ncommit;\n\nnotify pgrst, 'reload schema';\n\n-- Conferência\nselect 1 as ok;\n";
    const pronto = sqlSemComandosDeTransacao(sql);
    expect(pronto).not.toMatch(/^\s*(begin|commit)\s*;/im);
    expect(pronto).toContain("notify pgrst, 'reload schema';");
    expect(pronto).toContain("select 1 as ok;");
    expect(pronto).toContain("-- cabeçalho");
    expect(problemasParaExecutorProd(pronto)).toEqual([]);
  });

  it("não mexe em begin/end/commit dentro de corpos e textos", () => {
    const sql = "do $$\nbegin\n  perform 1;\nend\n$$;\nselect 'begin; commit;';";
    expect(sqlSemComandosDeTransacao(sql)).toBe(sql);
  });

  it("vários blocos begin/commit no mesmo arquivo", () => {
    const sql = "begin;\nselect 1;\ncommit;\nbegin;\nselect 2;\ncommit;";
    expect(comandosDoSql(sqlSemComandosDeTransacao(sql)).map((c) => cabecaDoComando(c.texto))).toEqual(["select 1", "select 2"]);
  });
});

describe("problemasParaExecutorProd — o que o executor do PROD não consegue rodar", () => {
  it.each([
    ["create index concurrently i on t (a);", /CONCURRENTLY/],
    ["vacuum analyze t;", /VACUUM/],
    ["alter system set work_mem = '1MB';", /ALTER SYSTEM/],
    ["create database x;", /banco/],
    ["\\i outro.sql", /psql/],
    ["copy t from stdin;", /COPY/],
    ["begin;", /transação solto/],
  ])("%s", (sql, motivo) => {
    expect(problemasParaExecutorProd(sql).join(" ")).toMatch(motivo);
  });

  it("palavra proibida só dentro de corpo/texto não conta", () => {
    expect(problemasParaExecutorProd("create function f() returns text language sql as $$ select 'vacuum concurrently' $$;")).toEqual([]);
  });

  it("SQL vazio (só comentário) é problema", () => {
    expect(problemasParaExecutorProd("-- nada")).toEqual(["não tem nenhum comando SQL"]);
  });
});

// Varredura de TODAS as migrations que vão ao PROD (desde a 245, quando o executor passou
// a exigir rollback): o SQL e o rollback, já preparados como o executor envia, não podem ter
// comando que ele não roda. Teria pego a 285 antes da publicação.
describe("todas as migrations de PROD passam no executor automático", () => {
  const DIR = path.resolve(__dirname, "../supabase/migrations");
  const arquivos = readdirSync(DIR).filter((f) => /^\d{3,4}_.*\.sql$/.test(f) && Number(f.slice(0, 3)) >= 245);
  for (const f of arquivos) {
    const sql = readFileSync(path.join(DIR, f), "utf8");
    if (escopoDaMigration(sql, f) === "hml") continue;
    it(f, () => {
      const rollback = parseRollbackSql(sql) || "";
      const problemas = [
        ...problemasParaExecutorProd(prepararSqlParaAutomacao(sql)),
        ...(rollback ? problemasParaExecutorProd(prepararSqlParaAutomacao(rollback)).map((p) => `rollback: ${p}`) : []),
      ];
      expect(problemas, f).toEqual([]);
    });
  }
});

// Incidente do 316: o rollback abria o corpo da função com um "$" só. A checagem de comandos não via,
// e a publicação só parava no ensaio dentro do PROD.
describe("corpo de função nos rollbacks", () => {
  const dir = new URL("../supabase/migrations/", import.meta.url);
  const comUmCifrao = readdirSync(dir).filter((f) => /^\d+.*\.sql$/.test(f)).filter((f) => {
    const rollback = parseRollbackSql(readFileSync(new URL(f, dir), "utf8")) || "";
    return /\bas\s+\$(?=\s|;|$)/im.test(rollback) || /^\s*\$\s*(;|language\b)/im.test(rollback);
  });
  it("nenhum usa um cifrão só para abrir ou fechar o corpo", () => {
    expect(comUmCifrao).toEqual([]);
  });
});

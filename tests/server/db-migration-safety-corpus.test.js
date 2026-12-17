import { describe, expect, it } from "vitest";
import { analyzeMigrationSql } from "../../server/db-migration-safety.js";
import { significantTokens, tokenizeSql } from "../../server/db-sql-structure.js";

const analisar = (sql) => analyzeMigrationSql({ filename: "corpus.sql", sql });
const codigosDe = (resultado) => resultado.findings.map((achado) => achado.code);

const SEGURO = "SAFE_AUTO";
const REVISAR = "REVIEW_REQUIRED";
const PROIBIDO = "PROHIBITED";

// Cada caso: [nome, sql, classificação, códigos exigidos, códigos que não podem aparecer].
const caso = (nome, sql, classificacao, exige = [], proibe = []) => ({
  nome,
  sql,
  classificacao,
  exige,
  proibe,
});

const funcao = (corpo, delimitador = "$$") =>
  `create function public.f() returns void language plpgsql as ${delimitador} ${corpo} ${delimitador};`;

const CASOS = [
  // texto que parece comando, mas é comentário, string ou identificador
  caso("comentário com UPDATE", "-- UPDATE produtos SET x = 1;\ncomment on table public.t is 'n';", SEGURO, [], ["TOP_LEVEL_DML"]),
  caso("string com DELETE", "comment on column public.t.c is 'DELETE FROM clientes';", SEGURO, [], ["TOP_LEVEL_DML"]),
  caso("COMMENT ON contendo UPDATE", "comment on column public.t.x is 'UPDATE ...';", SEGURO, [], ["TOP_LEVEL_DML"]),
  caso("comentário SQL com DROP TABLE", "-- DROP TABLE public.t;\ncreate table public.n (id int);", SEGURO, [], ["DROP_TABLE"]),
  caso("identificadores entre aspas", `create table public."Order" ("Update" text);`, SEGURO, [], ["TOP_LEVEL_DML"]),

  // ADD CONSTRAINT não é coluna comum: exige revisão (lock e validação)
  caso("ADD CONSTRAINT CHECK", "alter table public.t add constraint c check (x > 0);", REVISAR, ["ADD_CONSTRAINT"], ["ADD_NULLABLE_COLUMN"]),
  caso("ADD PRIMARY KEY", "alter table public.t add primary key (id);", REVISAR, ["ADD_CONSTRAINT"], ["ADD_NULLABLE_COLUMN"]),
  caso("ADD UNIQUE", "alter table public.t add unique (a);", REVISAR, ["ADD_CONSTRAINT"], ["ADD_NULLABLE_COLUMN"]),
  caso("ADD FOREIGN KEY", "alter table public.t add foreign key (a) references public.u (id);", REVISAR, ["ADD_CONSTRAINT"], ["ADD_NULLABLE_COLUMN"]),
  caso("ADD CHECK sem nome", "alter table public.t add check (a > 0);", REVISAR, ["ADD_CONSTRAINT"], ["ADD_NULLABLE_COLUMN"]),
  caso("ADD COLUMN anulável continua seguro", "alter table public.t add column a int;", SEGURO, ["ADD_NULLABLE_COLUMN"], ["ADD_CONSTRAINT"]),
  caso("ADD de coluna sem a palavra COLUMN continua seguro", "alter table public.t add a int;", SEGURO, ["ADD_NULLABLE_COLUMN"], ["ADD_CONSTRAINT"]),

  // DML no nível do arquivo
  caso("INSERT", "insert into public.t (id) values (1);", PROIBIDO, ["TOP_LEVEL_DML"]),
  caso("UPDATE", "update public.t set id = 1;", PROIBIDO, ["TOP_LEVEL_DML"]),
  caso("DELETE", "delete from public.t where id = 1;", PROIBIDO, ["TOP_LEVEL_DML"]),
  caso("MERGE", "merge into public.t using public.s on t.id = s.id when matched then update set x = s.x;", PROIBIDO, ["TOP_LEVEL_DML"]),
  caso("TRUNCATE", "truncate public.t;", PROIBIDO, ["TOP_LEVEL_DML"]),
  caso("COPY", "copy public.t from 'x.csv';", PROIBIDO, ["TOP_LEVEL_DML"]),
  caso("DELETE em caixa mista", "DeLeTe from public.t;", PROIBIDO, ["TOP_LEVEL_DML"]),
  caso("UPDATE em várias linhas", "update\npublic.t\nset x = 1;", PROIBIDO, ["TOP_LEVEL_DML"]),
  caso("comentário de bloco entre tokens", "delete /**/ from public.t;", PROIBIDO, ["TOP_LEVEL_DML"]),
  caso("CREATE TABLE AS SELECT", "create table public.t as select * from public.s;", PROIBIDO, ["CREATE_TABLE_AS"]),
  caso("SELECT INTO", "select * into public.t from public.s;", PROIBIDO, ["SELECT_INTO"]),

  // DDL destrutivo
  caso("DROP TABLE", "drop table if exists public.t;", PROIBIDO, ["DROP_TABLE"]),
  caso("DROP COLUMN", "alter table public.t drop column if exists nome;", PROIBIDO, ["DROP_COLUMN"]),
  caso("ALTER TYPE", "alter type public.mood rename to mood2;", PROIBIDO, ["ALTER_TYPE"]),
  caso("CASCADE destrutivo", "drop table public.t cascade;", PROIBIDO, ["DROP_TABLE"]),
  caso("DROP CONSTRAINT x DROP COLUMN", "alter table public.t drop constraint t_chk;", PROIBIDO, ["DROP_CONSTRAINT"], ["DROP_COLUMN"]),
  caso("DROP FUNCTION pede revisão", "drop function if exists public.f();", REVISAR, ["DROP_OBJECT"]),
  caso("DROP VIEW pede revisão", "drop view if exists public.v;", REVISAR, ["DROP_OBJECT"]),

  // DDL aditivo
  caso("ADD coluna anulável", "alter table public.t add column nick text;", SEGURO),
  caso("ADD coluna com default", "alter table public.t add column nick text default 'x';", REVISAR, ["ADD_COLUMN_DEFAULT"]),
  caso("CREATE INDEX", "create index concurrently t_nick_idx on public.t (nick);", REVISAR, ["CREATE_INDEX"]),
  caso("parênteses aninhados", "create table public.t (id numeric(10, 2), chk boolean check (id > (1 + (2 * 3))));", SEGURO),
  caso("CREATE TABLE com check por regex", "create table public.t (id text check (id ~ '^[0-9]+$'));", SEGURO, [], ["SQL_UNPARSEABLE_OR_UNCERTAIN"]),
  caso("vários statements", "comment on table public.t is 'a'; create index t_i on public.t (id);", REVISAR),

  // código procedural
  caso("função com DML no corpo", funcao("begin update t set x = 1; end;"), REVISAR, ["FUNCTION_BODY_DML"], ["TOP_LEVEL_DML"]),
  caso("função com EXECUTE dinâmico", funcao("begin execute 'select 1'; end;"), REVISAR, ["FUNCTION_BODY_DYNAMIC_SQL"]),
  caso("DO com UPDATE", "do $$ begin update public.t set x = 1; end; $$;", PROIBIDO, ["DO_DML"]),
  caso("DO com SQL dinâmico", "do $$ begin execute 'delete from t'; end; $$;", PROIBIDO, ["DO_DYNAMIC_SQL"]),
  caso("CALL de procedimento próprio", "call custom_proc();", PROIBIDO, ["PROCEDURE_INVOCATION"]),
  caso("SELECT de função própria", "select custom_function();", PROIBIDO, ["FUNCTION_INVOCATION"]),
  caso("ponto-e-vírgula em dollar-quote", funcao("begin perform 1; perform 2; end;"), REVISAR),
  caso("dollar-quote com tag", funcao("begin perform 1; end;", "$BODY$"), REVISAR),

  // SQL quebrado
  caso("SQL malformado", "create table public.t (id int", PROIBIDO, ["SQL_UNPARSEABLE_OR_UNCERTAIN"]),
];

describe("segurança de migration — corpus adversarial", () => {
  it.each(CASOS)("$nome", ({ sql, classificacao, exige, proibe }) => {
    const resultado = analisar(sql);
    const codigos = codigosDe(resultado);

    expect(resultado.classification).toBe(classificacao);
    exige.forEach((codigo) => expect(codigos).toContain(codigo));
    proibe.forEach((codigo) => expect(codigos).not.toContain(codigo));
  });

  it("UP/*x*/DATE não é UPDATE por concatenação", () => {
    const sql = "UP/*x*/DATE t SET x = 1;";
    const [primeiro, segundo] = significantTokens(tokenizeSql(sql).tokens);
    expect(primeiro.value).toBe("UP");
    expect(segundo.value).toBe("DATE");

    const resultado = analisar(sql);
    expect(resultado.classification).toBe(PROIBIDO);
    expect(codigosDe(resultado)).not.toContain("TOP_LEVEL_DML");
  });

  it("DE/**/LETE não é DELETE por concatenação", () => {
    const resultado = analisar("DE/**/LETE from public.t;");
    expect(resultado.classification).toBe(PROIBIDO);
    expect(codigosDe(resultado)).not.toContain("TOP_LEVEL_DML");
  });

  it("comentário aninhado patológico falha fechado", () => {
    const aninhado = `${"/*".repeat(40)}x${"*/".repeat(40)}`;
    expect(analisar(aninhado).classification).toBe(PROIBIDO);
  });
});

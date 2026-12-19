// Regra de publicação: toda migration nova carrega um bloco "-- Rollback:" que o
// fluxo "Atualizar Produção" sabe ler e rodar. Sem ele a publicação em PROD é
// barrada (MIGRATION_SEM_ROLLBACK) ou, pior, o desfazer quebra no meio da falha.
import path from "node:path";
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import {
  verificarRollbackMigration,
  numeroDaMigration,
  PRIMEIRA_MIGRATION_COM_ROLLBACK_OBRIGATORIO as PRIMEIRO_NUMERO_EXIGIDO,
} from "../../server/migration-rollback-check.js";

const PASTA_MIGRATIONS = path.resolve(__dirname, "../../supabase/migrations");

/** Migrations reais do repositório sujeitas à regra do rollback obrigatório. */
function migrationsExigidas() {
  return fs
    .readdirSync(PASTA_MIGRATIONS)
    .filter((nome) => nome.endsWith(".sql"))
    .filter((nome) => (numeroDaMigration(nome) ?? 0) >= PRIMEIRO_NUMERO_EXIGIDO);
}

const MIGRATIONS_EXIGIDAS = migrationsExigidas();
const NOME_FICTICIO = "999_x.sql";
const CABECALHO_FICTICIO = "-- ════════════\n--  999 — teste\n-- ════════════\n\n";

/** Monta o texto de uma migration fictícia: cabeçalho + o corpo informado. */
const migrationFicticia = (corpo) => `${CABECALHO_FICTICIO}${corpo}`;
const verificarFicticia = (sql) => verificarRollbackMigration(sql, NOME_FICTICIO);

describe("migrations reais: cada uma traz um bloco -- Rollback: válido", () => {
  it("existe ao menos uma migration sujeita à regra", () => {
    expect(MIGRATIONS_EXIGIDAS.length).toBeGreaterThan(0);
  });

  for (const nome of MIGRATIONS_EXIGIDAS) {
    it(`rollback válido em ${nome}`, () => {
      const resultado = verificarRollbackMigration(fs.readFileSync(path.join(PASTA_MIGRATIONS, nome), "utf8"), nome);
      expect(resultado.ok ? "ok" : `${nome}: ${resultado.motivo}`).toBe("ok");
    });
  }
});

describe("verificarRollbackMigration com textos fictícios", () => {
  it("recusa migration sem o bloco de rollback", () => {
    expect(verificarFicticia(migrationFicticia("alter table x add column y int;")).ok).toBe(false);
  });

  it("dispensa o rollback quando o escopo é só homologação", () => {
    expect(verificarFicticia(`-- Escopo-release: hml\n${migrationFicticia("select 1;")}`).ok).toBe(true);
  });

  it("aceita o bloco bem formado e devolve o SQL do rollback", () => {
    const corpo = "-- Rollback:\n-- alter table x drop column if exists y;\n\nalter table x add column y int;";
    const resultado = verificarFicticia(migrationFicticia(corpo));
    expect(resultado.ok).toBe(true);
    expect(resultado.rollback).toBe("alter table x drop column if exists y;");
  });

  it("recusa quando comentário de rodapé vaza para dentro do rollback (caso da 245)", () => {
    const linhasDoSql = [
      "--  Rollback:",
      "--    drop function if exists f();",
      "--",
      "--  Rode primeiro no HOMOLOGAÇÃO; depois no PRODUÇÃO.",
      "-- ════════════",
      "select 1;",
    ];
    const sql = linhasDoSql.join("\n");
    const resultado = verificarFicticia(sql);
    expect(resultado.ok).toBe(false);
    expect(resultado.motivo).toContain("não é SQL");
  });

  it("recusa rollback cujo comando não termina com ponto e vírgula", () => {
    expect(verificarFicticia(migrationFicticia("-- Rollback:\n-- drop table x\n\nselect 1;")).ok).toBe(false);
  });
});

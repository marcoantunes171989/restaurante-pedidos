// Migration 364: encerra sessões abandonadas (tab_user_sessions e app_active_sessions) e corrige "sessões hoje".
// Testa o TEXTO do arquivo (não há banco aqui): só fecha o que já está morto, com horários coerentes,
// não cria função nova e traz rollback que o executor de PROD sabe ler.
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { parseRollbackSql, escopoDaMigration } from "../../server/release-prod-migrate.js";
import { verificarRollbackMigration } from "../../server/migration-rollback-check.js";

const ARQUIVO = "364_encerrar_sessoes_abandonadas.sql";
const sql = fs.readFileSync(path.resolve(__dirname, "../../supabase/migrations", ARQUIVO), "utf8");
const semComentarios = sql.replace(/--.*$/gm, "");
const corpoDoRollback = parseRollbackSql(sql);

/** Todas as instruções "update ... where ..." do arquivo (limpeza única + comando do cron). */
const updates = [...semComentarios.matchAll(/update\s+public\.(\w+)\s+set\s+([\s\S]*?)\s+where\s+([\s\S]*?);/gi)]
  .map(([, tabela, set, onde]) => ({ tabela, set: set.replace(/\s+/g, " "), onde: onde.replace(/\s+/g, " ") }));

describe("364: formato exigido pela publicação", () => {
  it("tem rollback válido e escopo hml (PROD ainda não tem app_active_sessions)", () => {
    expect(verificarRollbackMigration(sql, ARQUIVO).ok).toBe(true);
    expect(escopoDaMigration(sql)).toBe("hml");
  });

  it("o rollback desliga a rotina e restaura a versão anterior de app_sessoes_metricas", () => {
    expect(corpoDoRollback).toContain("cron.unschedule");
    expect(corpoDoRollback).toContain("pp-sessoes-abandonadas");
    expect(corpoDoRollback).toContain("app_sessoes_metricas");
    expect(corpoDoRollback).not.toContain("login_method = 'password'");
    expect(corpoDoRollback.trim().endsWith(";")).toBe(true);
  });

  it("não é para ser aplicada sem autorização: o cabeçalho avisa", () => {
    expect(sql).toMatch(/PROPOSTA, NÃO EXECUTADA/);
  });
});

describe("364: só fecha sessão já morta", () => {
  it("atualiza apenas as duas tabelas de sessão (limpeza única + rotina = 4 comandos)", () => {
    expect(updates.map((u) => u.tabela).sort()).toEqual(["app_active_sessions", "app_active_sessions", "tab_user_sessions", "tab_user_sessions"]);
  });

  const legado = updates.filter((u) => u.tabela === "tab_user_sessions");
  const canonicas = updates.filter((u) => u.tabela === "app_active_sessions");

  it.each(legado)("legado: só 'active' sem logout e parado há mais de 2 horas; logout_at = última atividade", (u) => {
    expect(u.set).toContain("status = 'closed'");
    expect(u.set).toContain("logout_at = last_activity_at");
    expect(u.onde).toContain("status = 'active'");
    expect(u.onde).toContain("logout_at is null");
    expect(u.onde).toMatch(/last_activity_at < now\(\) - interval '2 hours'/);
  });

  it.each(canonicas)("canônica: só 'ACTIVE' com prazo vencido; closed_at = expires_at (regra do heartbeat)", (u) => {
    expect(u.set).toContain("status = 'EXPIRED'");
    expect(u.set).toContain("closed_at = expires_at");
    expect(u.onde).toContain("status = 'ACTIVE'");
    expect(u.onde).toContain("closed_at is null");
    expect(u.onde).toMatch(/expires_at <= now\(\)/);
  });

  it("nenhum update mexe em sessão recente nem em sessão canônica ainda válida", () => {
    for (const u of updates) expect(u.onde).not.toMatch(/last_activity_at\s*>=|expires_at\s*>/);
  });
});

describe("364: rotina e função", () => {
  it("agenda a rotina só com pg_cron, remove a anterior antes e roda a cada 10 minutos", () => {
    expect(semComentarios).toMatch(/if exists \(select 1 from pg_extension where extname = 'pg_cron'\)/);
    expect(semComentarios.indexOf("cron.unschedule")).toBeLessThan(semComentarios.indexOf("cron.schedule"));
    expect(semComentarios).toContain("'*/10 * * * *'");
  });

  it("não cria função nova: só reaplica app_sessoes_metricas (fora do inventário do write fence)", () => {
    const funcoes = [...semComentarios.matchAll(/create\s+or\s+replace\s+function\s+public\.(\w+)/gi)].map((m) => m[1]);
    expect(funcoes).toEqual(["app_sessoes_metricas"]);
  });

  it("sessões hoje ignora a linha de senha fechada em menos de 5 segundos; online segue exigindo atividade em 2 min", () => {
    const f = semComentarios.slice(semComentarios.indexOf("create or replace function public.app_sessoes_metricas"));
    expect(f).toMatch(/login_method = 'password' and s\.status = 'closed' and s\.logout_at is not null\s+and s\.logout_at - s\.login_at < interval '5 seconds'/);
    expect(f).toMatch(/s\.last_activity_at >= now\(\) - interval '2 minutes'/);
    expect(f).toContain("app_pode_controle_acessos()");
  });
});

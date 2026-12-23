// Migration 365: aviso de saída da sessão com prazo de graça. Testa o TEXTO do arquivo (não há banco aqui).
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { parseRollbackSql, escopoDaMigration } from "../../server/release-prod-migrate.js";
import { verificarRollbackMigration } from "../../server/migration-rollback-check.js";

const ARQUIVO = "365_aviso_saida_sessao.sql";
const sql = fs.readFileSync(path.resolve(__dirname, "../../supabase/migrations", ARQUIVO), "utf8");
const semComentarios = sql.replace(/--.*$/gm, "");
const rotina = /\$cmd\$([\s\S]*?)\$cmd\$/.exec(semComentarios)[1].replace(/\s+/g, " ");

describe("365: formato da publicação", () => {
  it("só HML (PROD não tem app_active_sessions) e rollback válido", () => {
    expect(escopoDaMigration(sql)).toBe("hml");
    expect(verificarRollbackMigration(sql, ARQUIVO).ok).toBe(true);
  });
  it("o rollback restaura a rotina da 364 (a cada 10 min), apaga a função e a coluna", () => {
    const r = parseRollbackSql(sql);
    expect(r).toContain("'*/10 * * * *'");
    // a rotina restaurada é a da 364: não usa o aviso de saída (só o "drop column" final cita a coluna)
    expect(r.slice(0, r.indexOf("drop function"))).not.toContain("saida_avisada_em");
    expect(r).toContain("drop function if exists public.app_sessao_avisar_saida(uuid)");
    expect(r).toContain("drop column if exists saida_avisada_em");
  });
  it("não é para aplicar sem autorização: o cabeçalho avisa", () => {
    expect(sql).toMatch(/PROPOSTA, NÃO EXECUTADA/);
  });
});

describe("365: função app_sessao_avisar_saida", () => {
  const funcao = /create or replace function public\.app_sessao_avisar_saida[\s\S]*?\$function\$;/.exec(semComentarios)[0];
  it("só mexe na sessão do próprio usuário logado e só nas ativas", () => {
    expect(funcao).toContain("public.app_usuario_id()");
    expect(funcao).toMatch(/session_token = p_session_token\s+and user_id = v_uid\s+and status = 'active'/);
    expect(funcao).toMatch(/auth_user_id is not distinct from v_auth/);
    expect(funcao).toMatch(/app_user_id is not distinct from v_uid/);
  });
  it("não encerra nada na hora: só grava o aviso e ENCURTA a validade canônica (nunca estende)", () => {
    expect(funcao).toMatch(/set saida_avisada_em = v_agora/);
    expect(funcao).toMatch(/expires_at = least\(expires_at, v_agora \+ interval '5 minutes'\)/);
    expect(funcao).not.toMatch(/status = 'closed'|status = 'EXPIRED'|logout_at/);
  });
  it("sem token ou sem identidade devolve falso; execução só para usuário logado", () => {
    expect(funcao).toMatch(/p_session_token is null or \(v_uid is null and v_auth is null\)/);
    expect(semComentarios).toContain("revoke all on function public.app_sessao_avisar_saida(uuid) from public, anon");
    expect(semComentarios).toContain("grant execute on function public.app_sessao_avisar_saida(uuid) to authenticated");
  });
});

describe("365: rotina pp-sessoes-abandonadas", () => {
  it("roda a cada 5 minutos, só com pg_cron, e remove a versão anterior antes", () => {
    expect(semComentarios).toContain("'*/5 * * * *'");
    expect(semComentarios).toMatch(/if exists \(select 1 from pg_extension where extname = 'pg_cron'\)/);
    expect(semComentarios.indexOf("cron.unschedule")).toBeLessThan(semComentarios.indexOf("cron.schedule"));
  });
  it("mantém os dois passos da 364 e acrescenta o do aviso de saída", () => {
    expect(rotina).toContain("last_activity_at < now() - interval '2 hours'");
    expect(rotina).toContain("set status = 'EXPIRED', closed_at = expires_at");
  });
  it("aviso de saída: fecha só se passaram 5 min, sem sinal depois do aviso, com logout_at = momento do aviso", () => {
    expect(rotina).toContain("set status = 'closed', logout_at = saida_avisada_em");
    expect(rotina).toContain("saida_avisada_em is not null");
    expect(rotina).toContain("saida_avisada_em < now() - interval '5 minutes'");
    expect(rotina).toContain("last_activity_at <= saida_avisada_em");
  });
  it("não cria nenhuma outra função nem mexe em tabelas de negócio", () => {
    expect([...semComentarios.matchAll(/create or replace function public\.(\w+)/g)].map((m) => m[1])).toEqual(["app_sessao_avisar_saida"]);
    expect(semComentarios).not.toMatch(/update public\.tab_(pedidos|caixas|produtos)/);
  });
});

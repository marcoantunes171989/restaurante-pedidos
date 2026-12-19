import { readFileSync } from "node:fs";
import { it, expect, describe } from "vitest";

// Guarda estrutural da migration 125 (sessão e ownership de dispositivo).
// Lê o SQL como texto e confirma que as duas defesas da auditoria de segurança
// seguem escritas no arquivo: (1) o device_id pertence à sessão de quem chama;
// (2) uma mesa não é ocupada por dois aparelhos ao mesmo tempo.
// A migration também se valida em runtime (bloco `do $$` final); este teste é a
// segunda camada e roda sem Postgres, falhando se alguém apagar a checagem.
const CAMINHO_MIGRATION = "supabase/migrations/125_dispositivos_sessao_seguros.sql";
const sql = readFileSync(CAMINHO_MIGRATION, "utf8");

/** Afirma que o SQL contém o trecho literal. */
const exigeTrecho = (trecho) => expect(sql).toContain(trecho);
/** Afirma que o SQL casa com a expressão regular. */
const exigePadrao = (padrao) => expect(sql).toMatch(padrao);
/** Afirma que o SQL NÃO casa com a expressão regular. */
const proibePadrao = (padrao) => expect(sql).not.toMatch(padrao);

describe("migration 125: o device_id pertence à sessão de quem chama", () => {
  it("o registro de dispositivo recebe o token da sessão como parâmetro", () => {
    exigePadrao(/p_session_token\s+uuid/);
  });

  it("a sessão é conferida em tab_user_sessions por token, usuário, dispositivo e status ativo", () => {
    exigeTrecho("from public.tab_user_sessions s");
    const condicoesDaSessao = [
      /s\.session_token\s*=\s*p_session_token/,
      /s\.user_id\s*=\s*v_caller\.id/,
      /s\.device_id\s*=\s*v_dev/,
      /s\.status\s*=\s*'active'/,
    ];
    condicoesDaSessao.forEach(exigePadrao);
  });

  it("sessão que não confere é recusada com device_session_mismatch", () => {
    exigeTrecho("raise exception 'device_session_mismatch'");
  });
});

describe("migration 125: uma mesa por aparelho, de forma atômica", () => {
  it("trava com advisory lock calculado a partir de loja e mesa", () => {
    exigeTrecho("pg_advisory_xact_lock(");
    exigeTrecho("hashtextextended(");
    exigePadrao(/'pedido-prime:tablet-mesa:'\s*\|\|\s*v_loja::text\s*\|\|\s*':'\s*\|\|\s*v_mesa/);
  });

  it("detecta conflito pela mesma loja e mesa com outro device_id dentro de 5 minutos", () => {
    exigeTrecho("from public.tab_dispositivos d");
    const condicoesDoConflito = [
      /d\.loja_id\s*=\s*v_loja/,
      /d\.mesa\s*=\s*v_mesa/,
      /d\.device_id\s*<>\s*v_dev/,
    ];
    condicoesDoConflito.forEach(exigePadrao);
    exigeTrecho("interval '5 minutes'");
  });

  it("conflito é recusado com mesa_em_uso_outro_dispositivo", () => {
    exigeTrecho("raise exception 'mesa_em_uso_outro_dispositivo'");
  });

  it("não existe unique físico em (loja_id, mesa): o critério é o prazo, não unicidade eterna", () => {
    proibePadrao(/unique\s*\(\s*loja_id\s*,\s*mesa\s*\)/i);
  });
});

describe("migration 125: autovalidação embutida no próprio arquivo", () => {
  it("o bloco final aborta se a checagem de ownership ou o advisory lock sumirem", () => {
    exigeTrecho("perdeu a verificação de ownership");
    exigeTrecho("perdeu o advisory lock/checagem de exclusividade de mesa");
    exigePadrao(/pg_get_functiondef\('public\.app_dispositivo_registrar\([^)]*uuid\)'::regprocedure\)/);
  });
});

describe("migration 125: tabela segue fechada para o cliente (regressão)", () => {
  it("não há GRANT de tabela em tab_dispositivos", () => {
    proibePadrao(/grant\s+(select|insert|update|delete|all)\s+on\s+(table\s+)?public\.tab_dispositivos/i);
  });

  it("revoke all e política deny-all continuam presentes", () => {
    exigeTrecho("revoke all on table public.tab_dispositivos from public, anon, authenticated");
    exigeTrecho("tab_dispositivos_deny_client");
  });
});

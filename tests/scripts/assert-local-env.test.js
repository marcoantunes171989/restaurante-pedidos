import { afterEach, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// ════════════════════════════════════════════════════════════
// R23-B6M1M — scripts/assert-local-env.mjs.
// Roda o script real em diretórios temporários com .env.local fictício
// (nunca lê o .env.local real do projeto). Cobre HTTP local permitido,
// bloqueios de host/porta/URL malformada, credenciais embutidas,
// variáveis de processo conflitantes e arquivos de ambiente conflitantes.
// ════════════════════════════════════════════════════════════

const SCRIPT_PATH = join(process.cwd(), "scripts", "assert-local-env.mjs");
const FICTICIA_ANON = "ficticia-anon-key-para-teste-nao-real";

const dirsCriados = [];

function criarDirTemp() {
  const dir = mkdtempSync(join(tmpdir(), "pp-assert-local-env-"));
  dirsCriados.push(dir);
  return dir;
}

function escreverEnvLocal(dir, { url, anon = FICTICIA_ANON, extra = "" } = {}) {
  const linhas = [];
  if (url !== undefined) linhas.push(`VITE_SUPABASE_URL=${url}`);
  if (anon !== undefined) linhas.push(`VITE_SUPABASE_ANON_KEY=${anon}`);
  if (extra) linhas.push(extra);
  writeFileSync(join(dir, ".env.local"), linhas.join("\n") + "\n", "utf8");
}

function rodarGuard(dir, envExtra = {}) {
  const env = { ...process.env, ...envExtra };
  // Garante que overrides de teste anteriores não vazem entre execuções.
  delete env.VITE_SUPABASE_URL;
  delete env.VITE_SUPABASE_ANON_KEY;
  Object.assign(env, envExtra);
  return spawnSync(process.execPath, [SCRIPT_PATH], { cwd: dir, env, encoding: "utf8" });
}

afterEach(() => {
  while (dirsCriados.length) {
    const dir = dirsCriados.pop();
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("assert-local-env.mjs", () => {
  it("1. HTTP local 127.0.0.1:54421 permitido", () => {
    const dir = criarDirTemp();
    escreverEnvLocal(dir, { url: "http://127.0.0.1:54421" });
    const r = rodarGuard(dir);
    expect(r.stdout).toContain("LOCAL_ENV_GUARD = PASS");
    expect(r.stdout).toContain("SUPABASE_TARGET = LOCAL_HTTP");
    expect(r.status).toBe(0);
  });

  it("2. HTTP local localhost:54421 permitido", () => {
    const dir = criarDirTemp();
    escreverEnvLocal(dir, { url: "http://localhost:54421" });
    const r = rodarGuard(dir);
    expect(r.stdout).toContain("LOCAL_ENV_GUARD = PASS");
    expect(r.status).toBe(0);
  });

  it("3. HTTP remoto bloqueado", () => {
    const dir = criarDirTemp();
    escreverEnvLocal(dir, { url: "http://exemplo-remoto.com:54421" });
    const r = rodarGuard(dir);
    expect(r.stdout).toContain("LOCAL_ENV_GUARD = BLOCKED");
    expect(r.status).toBe(1);
  });

  it("4. Host diferente bloqueado", () => {
    const dir = criarDirTemp();
    escreverEnvLocal(dir, { url: "http://127.0.0.2:54421" });
    const r = rodarGuard(dir);
    expect(r.stdout).toContain("LOCAL_ENV_GUARD = BLOCKED");
    expect(r.stdout).toContain("SUPABASE_TARGET_NON_LOCAL_HOST");
  });

  it("5. Porta diferente bloqueada", () => {
    const dir = criarDirTemp();
    escreverEnvLocal(dir, { url: "http://127.0.0.1:54322" });
    const r = rodarGuard(dir);
    expect(r.stdout).toContain("LOCAL_ENV_GUARD = BLOCKED");
    expect(r.stdout).toContain("SUPABASE_URL_PORT_MISMATCH");
  });

  it("5b. Stack antiga (54321) bloqueada: porta não é mais aceita", () => {
    const dir = criarDirTemp();
    escreverEnvLocal(dir, { url: "http://127.0.0.1:54321" });
    const r = rodarGuard(dir);
    expect(r.stdout).toContain("LOCAL_ENV_GUARD = BLOCKED");
    expect(r.stdout).toContain("SUPABASE_URL_PORT_MISMATCH");
    expect(r.status).toBe(1);
  });

  it("5c. Stack antiga (localhost:54321) bloqueada: porta não é mais aceita", () => {
    const dir = criarDirTemp();
    escreverEnvLocal(dir, { url: "http://localhost:54321" });
    const r = rodarGuard(dir);
    expect(r.stdout).toContain("LOCAL_ENV_GUARD = BLOCKED");
    expect(r.stdout).toContain("SUPABASE_URL_PORT_MISMATCH");
    expect(r.status).toBe(1);
  });

  it("6. URL malformada bloqueada", () => {
    const dir = criarDirTemp();
    escreverEnvLocal(dir, { url: "nao-e-uma-url" });
    const r = rodarGuard(dir);
    expect(r.stdout).toContain("LOCAL_ENV_GUARD = BLOCKED");
    expect(r.stdout).toContain("VITE_SUPABASE_URL_INVALID");
  });

  it("7. Tentativa de simular localhost bloqueada", () => {
    const dir = criarDirTemp();
    escreverEnvLocal(dir, { url: "http://localhost.evil.com:54321" });
    const r = rodarGuard(dir);
    expect(r.stdout).toContain("LOCAL_ENV_GUARD = BLOCKED");
    expect(r.stdout).toContain("SUPABASE_TARGET_NON_LOCAL_HOST");
  });

  it("7b. Credenciais embutidas na URL bloqueadas mesmo em host local", () => {
    const dir = criarDirTemp();
    escreverEnvLocal(dir, { url: "http://usuario:senha@127.0.0.1:54321" });
    const r = rodarGuard(dir);
    expect(r.stdout).toContain("LOCAL_ENV_GUARD = BLOCKED");
    expect(r.stdout).toContain("SUPABASE_URL_HAS_EMBEDDED_CREDENTIALS");
  });

  it("8. Variável de processo conflitante bloqueada", () => {
    const dir = criarDirTemp();
    escreverEnvLocal(dir, { url: "http://127.0.0.1:54321" });
    const r = rodarGuard(dir, { VITE_SUPABASE_URL: "https://rwnzggjxhxnfrhstbxkm.supabase.co" });
    expect(r.stdout).toContain("LOCAL_ENV_GUARD = BLOCKED");
    expect(r.stdout).toContain("PROCESS_ENV_OVERRIDE_DETECTED");
  });

  it("9. Arquivo .env.development conflitante bloqueado", () => {
    const dir = criarDirTemp();
    escreverEnvLocal(dir, { url: "http://127.0.0.1:54321" });
    writeFileSync(join(dir, ".env.development"), "VITE_SUPABASE_URL=https://outra-coisa.supabase.co\n", "utf8");
    const r = rodarGuard(dir);
    expect(r.stdout).toContain("LOCAL_ENV_GUARD = BLOCKED");
    expect(r.stdout).toContain("ENV_OVERRIDE_FILE_DEFINES_SUPABASE_VARS");
  });

  it("9b. Arquivo .env.development.local conflitante bloqueado", () => {
    const dir = criarDirTemp();
    escreverEnvLocal(dir, { url: "http://127.0.0.1:54321" });
    writeFileSync(join(dir, ".env.development.local"), "VITE_SUPABASE_ANON_KEY=outra-chave\n", "utf8");
    const r = rodarGuard(dir);
    expect(r.stdout).toContain("LOCAL_ENV_GUARD = BLOCKED");
    expect(r.stdout).toContain("ENV_OVERRIDE_FILE_DEFINES_SUPABASE_VARS");
  });

  it("9c. Arquivo .env conflitante bloqueado", () => {
    const dir = criarDirTemp();
    escreverEnvLocal(dir, { url: "http://127.0.0.1:54321" });
    writeFileSync(join(dir, ".env"), "VITE_SUPABASE_URL=https://outra-coisa.supabase.co\n", "utf8");
    const r = rodarGuard(dir);
    expect(r.stdout).toContain("LOCAL_ENV_GUARD = BLOCKED");
    expect(r.stdout).toContain("ENV_OVERRIDE_FILE_DEFINES_SUPABASE_VARS");
  });

  it("10. HTTPS legítimo local preservado", () => {
    const dir = criarDirTemp();
    escreverEnvLocal(dir, { url: "https://127.0.0.1:54421" });
    const r = rodarGuard(dir);
    expect(r.stdout).toContain("LOCAL_ENV_GUARD = PASS");
    expect(r.stdout).toContain("SUPABASE_TARGET = LOCAL_HTTPS");
  });

  it("12. Correções anteriores preservadas: referência HML/PROD continua bloqueada", () => {
    const dir = criarDirTemp();
    escreverEnvLocal(dir, { url: "https://zzixvyspwszewhxzusot.supabase.co" });
    const r = rodarGuard(dir);
    expect(r.stdout).toContain("LOCAL_ENV_GUARD = BLOCKED");
    expect(r.stdout).toContain("SUPABASE_TARGET_HML_REF");
  });

  it("13. URL local com path extra bloqueada (SUPABASE_URL_HAS_EXTRA_COMPONENTS)", () => {
    const dir = criarDirTemp();
    escreverEnvLocal(dir, { url: "http://127.0.0.1:54421/rest" });
    const r = rodarGuard(dir);
    expect(r.stdout).toContain("LOCAL_ENV_GUARD = BLOCKED");
    expect(r.stdout).toContain("SUPABASE_URL_HAS_EXTRA_COMPONENTS");
    expect(r.status).toBe(1);
  });

  it("13b. URL local com query string bloqueada (SUPABASE_URL_HAS_EXTRA_COMPONENTS)", () => {
    const dir = criarDirTemp();
    escreverEnvLocal(dir, { url: "http://localhost:54421?x=1" });
    const r = rodarGuard(dir);
    expect(r.stdout).toContain("LOCAL_ENV_GUARD = BLOCKED");
    expect(r.stdout).toContain("SUPABASE_URL_HAS_EXTRA_COMPONENTS");
    expect(r.status).toBe(1);
  });

  it("13c. URL local com fragment/hash bloqueada (SUPABASE_URL_HAS_EXTRA_COMPONENTS)", () => {
    const dir = criarDirTemp();
    escreverEnvLocal(dir, { url: "http://localhost:54421/#fragment" });
    const r = rodarGuard(dir);
    expect(r.stdout).toContain("LOCAL_ENV_GUARD = BLOCKED");
    expect(r.stdout).toContain("SUPABASE_URL_HAS_EXTRA_COMPONENTS");
    expect(r.status).toBe(1);
  });

  it("12b. Correções anteriores preservadas: chaves remotas proibidas em .env.local continuam bloqueadas", () => {
    const dir = criarDirTemp();
    escreverEnvLocal(dir, {
      url: "http://127.0.0.1:54321",
      extra: "SUPABASE_SERVICE_ROLE_KEY=algo",
    });
    const r = rodarGuard(dir);
    expect(r.stdout).toContain("LOCAL_ENV_GUARD = BLOCKED");
    expect(r.stdout).toContain("REMOTE_CREDENTIAL_KEYS_DEFINED");
  });
});

import { describe, it, expect, afterEach } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { collectEnvSnapshot } from "../../scripts/env-guard/collect.mjs";
import { evaluateEnvSnapshot } from "../../scripts/env-guard/evaluate.mjs";

// ════════════════════════════════════════════════════════════
// R7-C6 Fase A — cobertura de regressão para R5 (GAP_CONFIRMED em R7-C2):
// chave remota proibida em .env/.env.development/.env.development.local
// deve ser detectada como REMOTE_CREDENTIAL_KEYS_DEFINED com o `source`
// correto, nunca um PASS indevido. Chama collectEnvSnapshot/evaluateEnvSnapshot
// diretamente (Camadas A e B), sem CLI, sem rede, sem Vite.
// Dados 100% sintéticos; nenhuma credencial real é usada ou lida.
// ════════════════════════════════════════════════════════════

const URL_LOCAL_VALIDA = "http://127.0.0.1:54421";
const ANON_LOCAL_VALIDA = "ficticia-anon-key-r5-sintetica";

const dirsCriados = [];

function criarDirTemp() {
  const dir = mkdtempSync(join(tmpdir(), "pp-env-guard-r5-"));
  dirsCriados.push(dir);
  return dir;
}

function escreverArquivoEnv(dir, nome, linhas) {
  writeFileSync(join(dir, nome), linhas.join("\n") + "\n", "utf8");
}

function escreverEnvLocalValido(dir, { anon = ANON_LOCAL_VALIDA } = {}) {
  escreverArquivoEnv(dir, ".env.local", [
    `VITE_SUPABASE_URL=${URL_LOCAL_VALIDA}`,
    `VITE_SUPABASE_ANON_KEY=${anon}`,
  ]);
}

function avaliarDir(dir) {
  const snapshot = collectEnvSnapshot({ rootDir: dir, processEnv: {}, mode: "development" });
  return { snapshot, resultado: evaluateEnvSnapshot(snapshot) };
}

afterEach(() => {
  while (dirsCriados.length) {
    const dir = dirsCriados.pop();
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("env-guard R5 — collectEnvSnapshot + evaluateEnvSnapshot", () => {
  it("T01 — chave proibida única em .env → REMOTE_CREDENTIAL_KEYS_DEFINED com source=.env", () => {
    const dir = criarDirTemp();
    escreverEnvLocalValido(dir);
    escreverArquivoEnv(dir, ".env", ["SUPABASE_SERVICE_ROLE_KEY=valor-sintetico-r5-t01"]);
    const { resultado } = avaliarDir(dir);
    expect(resultado.ok).toBe(false);
    expect(resultado.reasonCode).toBe("REMOTE_CREDENTIAL_KEYS_DEFINED");
    expect(resultado.details.source).toBe(".env");
    expect(resultado.details.keys).toEqual(["SUPABASE_SERVICE_ROLE_KEY"]);
  });

  it("T02 — chave proibida única em .env.development → REMOTE_CREDENTIAL_KEYS_DEFINED com source=.env.development", () => {
    const dir = criarDirTemp();
    escreverEnvLocalValido(dir);
    escreverArquivoEnv(dir, ".env.development", ["VERCEL_TOKEN=valor-sintetico-r5-t02"]);
    const { resultado } = avaliarDir(dir);
    expect(resultado.ok).toBe(false);
    expect(resultado.reasonCode).toBe("REMOTE_CREDENTIAL_KEYS_DEFINED");
    expect(resultado.details.source).toBe(".env.development");
  });

  it("T03 — chave proibida única em .env.development.local → REMOTE_CREDENTIAL_KEYS_DEFINED com source=.env.development.local", () => {
    const dir = criarDirTemp();
    escreverEnvLocalValido(dir);
    escreverArquivoEnv(dir, ".env.development.local", ["GITHUB_RELEASE_TOKEN=valor-sintetico-r5-t03"]);
    const { resultado } = avaliarDir(dir);
    expect(resultado.ok).toBe(false);
    expect(resultado.reasonCode).toBe("REMOTE_CREDENTIAL_KEYS_DEFINED");
    expect(resultado.details.source).toBe(".env.development.local");
  });

  it("T04 — apenas .env.local válido → PASS", () => {
    const dir = criarDirTemp();
    escreverEnvLocalValido(dir);
    const { resultado } = avaliarDir(dir);
    expect(resultado.ok).toBe(true);
    expect(resultado.reasonCode).toBe("PASS");
  });

  it("T05 — chave crítica duplicada em .env.development → CRITICAL_KEY_DUPLICATED", () => {
    const dir = criarDirTemp();
    escreverEnvLocalValido(dir);
    escreverArquivoEnv(dir, ".env.development", [
      "VITE_SUPABASE_URL=http://127.0.0.1:54321",
      "VITE_SUPABASE_URL=http://127.0.0.1:54321",
    ]);
    const { resultado } = avaliarDir(dir);
    expect(resultado.ok).toBe(false);
    expect(resultado.reasonCode).toBe("CRITICAL_KEY_DUPLICATED");
    expect(resultado.details.source).toBe(".env.development");
    expect(resultado.details.keys).toContain("VITE_SUPABASE_URL");
  });

  it("T06 — chave proibida única em .env.local → REMOTE_CREDENTIAL_KEYS_DEFINED (sem source)", () => {
    const dir = criarDirTemp();
    escreverArquivoEnv(dir, ".env.local", [
      `VITE_SUPABASE_URL=${URL_LOCAL_VALIDA}`,
      `VITE_SUPABASE_ANON_KEY=${ANON_LOCAL_VALIDA}`,
      "SUPABASE_PROD_ANON_KEY=valor-sintetico-r5-t06",
    ]);
    const { resultado } = avaliarDir(dir);
    expect(resultado.ok).toBe(false);
    expect(resultado.reasonCode).toBe("REMOTE_CREDENTIAL_KEYS_DEFINED");
    expect(resultado.details.keys).toEqual(["SUPABASE_PROD_ANON_KEY"]);
    expect(resultado.details.source).toBeUndefined();
  });

  it("T07 — .env.development redefine VITE_SUPABASE_URL → ENV_OVERRIDE_FILE_DEFINES_SUPABASE_VARS (details.file, não details.source)", () => {
    const dir = criarDirTemp();
    escreverEnvLocalValido(dir);
    escreverArquivoEnv(dir, ".env.development", ["VITE_SUPABASE_URL=http://localhost:54321"]);
    const { resultado } = avaliarDir(dir);
    expect(resultado.ok).toBe(false);
    expect(resultado.reasonCode).toBe("ENV_OVERRIDE_FILE_DEFINES_SUPABASE_VARS");
    expect(resultado.details.file).toBe(".env.development");
    expect(resultado.details.keys).toEqual(["VITE_SUPABASE_URL"]);
    expect(resultado.details.source).toBeUndefined();
  });

  it("T08 — resultado do evaluator não carrega valores sintéticos de credenciais (apenas o snapshot interno carrega)", () => {
    const dir = criarDirTemp();
    const anonSentinela = "SENTINELA-R5-NAO-DEVE-APARECER-NO-RESULTADO";
    escreverEnvLocalValido(dir, { anon: anonSentinela });
    const { snapshot, resultado } = avaliarDir(dir);

    // O snapshot interno (Camada A) legitimamente carrega o valor lido.
    expect(snapshot.envLocal.values.VITE_SUPABASE_ANON_KEY).toBe(anonSentinela);

    // O resultado de diagnóstico (Camada B) nunca deve expor o valor —
    // apenas nomes de chave/arquivo/metadados.
    expect(resultado.ok).toBe(true);
    expect(resultado.reasonCode).toBe("PASS");
    expect(JSON.stringify(resultado)).not.toContain(anonSentinela);
  });

  describe("T09 — evaluator não expõe valores sintéticos de credenciais em resultados BLOCK", () => {
    const casosChaveProibidaEmArquivo = [
      { arquivo: ".env", chave: "SUPABASE_URL", sentinela: "SENTINELA-T09-ENV-01" },
      { arquivo: ".env.development", chave: "SUPABASE_HML_ANON_KEY", sentinela: "SENTINELA-T09-ENV-02" },
      { arquivo: ".env.development.local", chave: "VERCEL_READ_TOKEN", sentinela: "SENTINELA-T09-ENV-03" },
    ];

    it.each(casosChaveProibidaEmArquivo)(
      "chave proibida ($chave) única em $arquivo → REMOTE_CREDENTIAL_KEYS_DEFINED com source=$arquivo, sem vazar sentinela",
      ({ arquivo, chave, sentinela }) => {
        const dir = criarDirTemp();
        escreverEnvLocalValido(dir);
        escreverArquivoEnv(dir, arquivo, [`${chave}=${sentinela}`]);
        const { resultado } = avaliarDir(dir);
        expect(resultado.ok).toBe(false);
        expect(resultado.reasonCode).toBe("REMOTE_CREDENTIAL_KEYS_DEFINED");
        expect(resultado.details.source).toBe(arquivo);
        expect(resultado.details.keys).toEqual([chave]);
        const serializado = JSON.stringify(resultado);
        expect(serializado).not.toContain(sentinela);
        expect(serializado).not.toContain(ANON_LOCAL_VALIDA);
      }
    );

    it("chave proibida única em .env.local → REMOTE_CREDENTIAL_KEYS_DEFINED sem details.source, sem vazar sentinela", () => {
      const dir = criarDirTemp();
      const sentinela = "SENTINELA-T09-ENV-04";
      escreverArquivoEnv(dir, ".env.local", [
        `VITE_SUPABASE_URL=${URL_LOCAL_VALIDA}`,
        `VITE_SUPABASE_ANON_KEY=${ANON_LOCAL_VALIDA}`,
        `SUPABASE_PROD_ANON_KEY=${sentinela}`,
      ]);
      const { resultado } = avaliarDir(dir);
      expect(resultado.ok).toBe(false);
      expect(resultado.reasonCode).toBe("REMOTE_CREDENTIAL_KEYS_DEFINED");
      expect(resultado.details.keys).toEqual(["SUPABASE_PROD_ANON_KEY"]);
      expect(resultado.details.source).toBeUndefined();
      const serializado = JSON.stringify(resultado);
      expect(serializado).not.toContain(sentinela);
      expect(serializado).not.toContain(ANON_LOCAL_VALIDA);
    });

    it("chave crítica (VITE_SUPABASE_URL) duplicada em .env.development → CRITICAL_KEY_DUPLICATED, sem vazar sentinela", () => {
      const dir = criarDirTemp();
      escreverEnvLocalValido(dir);
      const sentinela = "SENTINELA-T09-ENV-05";
      escreverArquivoEnv(dir, ".env.development", [
        `VITE_SUPABASE_URL=${sentinela}`,
        `VITE_SUPABASE_URL=${sentinela}`,
      ]);
      const { resultado } = avaliarDir(dir);
      expect(resultado.ok).toBe(false);
      expect(resultado.reasonCode).toBe("CRITICAL_KEY_DUPLICATED");
      expect(resultado.details.source).toBe(".env.development");
      expect(resultado.details.keys).toEqual(["VITE_SUPABASE_URL"]);
      const serializado = JSON.stringify(resultado);
      expect(serializado).not.toContain(sentinela);
      expect(serializado).not.toContain(ANON_LOCAL_VALIDA);
    });

    it("VITE_SUPABASE_URL redefinida em .env.development → ENV_OVERRIDE_FILE_DEFINES_SUPABASE_VARS, sem vazar sentinela", () => {
      const dir = criarDirTemp();
      escreverEnvLocalValido(dir);
      const sentinela = "SENTINELA-T09-ENV-06";
      escreverArquivoEnv(dir, ".env.development", [`VITE_SUPABASE_URL=${sentinela}`]);
      const { resultado } = avaliarDir(dir);
      expect(resultado.ok).toBe(false);
      expect(resultado.reasonCode).toBe("ENV_OVERRIDE_FILE_DEFINES_SUPABASE_VARS");
      expect(resultado.details.file).toBe(".env.development");
      expect(resultado.details.keys).toEqual(["VITE_SUPABASE_URL"]);
      expect(resultado.details.source).toBeUndefined();
      const serializado = JSON.stringify(resultado);
      expect(serializado).not.toContain(sentinela);
      expect(serializado).not.toContain(ANON_LOCAL_VALIDA);
    });
  });
});

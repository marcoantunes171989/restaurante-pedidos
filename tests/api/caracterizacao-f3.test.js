// Caracterização das rotas de login/acessos (auth-health, access-event, login-banco,
// gerenciar-usuario-auth): cada cenário roda com fetch/banco simulados e o resultado
// (status, cabeçalhos, corpo, chamadas de rede, logs e estado final) é comparado com o
// registro gravado a partir do código ORIGINAL em tests/api/__golden__/f3.json.
//
// Regerar o registro (só com o código de referência no lugar):  F3_GERAR=1 npx vitest run <este arquivo>
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import forge from "node-forge";
import { describe, expect, it } from "vitest";
import { executar } from "./helpers/executorApi.js";
import { CHAVE, URL_BASE, criarMundo } from "./helpers/mundoSupabase.js";
import {
  cenariosAccessEvent, cenariosAuthHealth, cenariosGerenciar, cenariosLoginBanco,
} from "./helpers/cenariosF3.js";

const ENV_QZ = { SUPABASE_URL: URL_BASE, SUPABASE_SERVICE_ROLE_KEY: CHAVE };
const GERAR = !!process.env.F3_GERAR;
const DUMP = process.env.F3_DUMP || "";
const ARQUIVO = new URL("./__golden__/f3.json", import.meta.url);

const modulos = {
  ah: (await import("../../api/auth-health.js")).default,
  ae: (await import("../../api/access-event.js")).default,
  lb: (await import("../../api/login-banco.js")).default,
  gu: (await import("../../api/gerenciar-usuario-auth.js")).default,
};

const grupos = {
  ah: cenariosAuthHealth(),
  ae: cenariosAccessEvent(),
  lb: cenariosLoginBanco(),
  gu: cenariosGerenciar(),
};

async function rodar(chave, cenario) {
  const mundo = cenario.mundo();
  const req = structuredClone(cenario.req);
  const saida = await executar(modulos[chave], req, { env: cenario.env, mundo });
  // O estado final do banco simulado também faz parte do comportamento.
  saida.mundo = { auth: mundo.auth, tab: mundo.tab, senhas: mundo.senhas };
  return saida;
}

const sha = (v) => createHash("sha1").update(JSON.stringify(v)).digest("hex").slice(0, 16);
const golden = !GERAR && existsSync(ARQUIVO) ? JSON.parse(readFileSync(ARQUIVO, "utf8")) : {};
const novo = {};
const dump = {};

for (const [chave, lista] of Object.entries(grupos)) {
  describe(`caracterização f3 — ${chave}`, () => {
    it(`${lista.length} cenários`, async () => {
      const divergentes = [];
      for (const c of lista) {
        const saida = await rodar(chave, c);
        const h = sha(saida);
        novo[c.nome] = h;
        if (DUMP) dump[c.nome] = saida;
        if (!GERAR && golden[c.nome] !== h) divergentes.push(c.nome);
      }
      if (GERAR) return;
      expect(divergentes).toEqual([]);
    }, 120000);
  });
}

describe("caracterização f3 — assinatura QZ (chave gerada na hora)", () => {
  const hex = "ab".repeat(32);
  const chavePar = forge.pki.rsa.generateKeyPair({ bits: 1024 });
  const pem = forge.pki.privateKeyToPem(chavePar.privateKey);
  const esperada = () => {
    const md = forge.md.sha512.create();
    md.update(hex, "utf8");
    return forge.util.encode64(chavePar.privateKey.sign(md));
};
  const cenario = (pemEnv) => ({
    req: { method: "POST", headers: { authorization: "Bearer tok" }, body: { toSign: hex }, query: { scope: "qz-sign" } },
    env: { ...ENV_QZ, QZ_PRIVATE_KEY_PEM: pemEnv },
    mundo: () => criarMundo({ tokens: { tok: "u@x.com" }, tab: [{ id: 1, email: "u@x.com", ativo: true }] }),
  });

  it("assina o SHA-256 recebido com SHA-512 + RSA da chave do ambiente", async () => {
    const saida = await rodar("ae", cenario(pem));
    expect(saida.status).toBe(200);
    expect(JSON.parse(saida.corpo)).toEqual({ signature: esperada() });
  });

  it("aceita a chave com \\n escapado em linha única", async () => {
    const saida = await rodar("ae", cenario(pem.replace(/\r?\n/g, "\\n")));
    expect(saida.status).toBe(200);
    expect(JSON.parse(saida.corpo)).toEqual({ signature: esperada() });
  });
});

describe("caracterização f3 — registro", () => {
  it("grava o registro quando F3_GERAR=1 e confere que não faltam cenários", async () => {
    // Roda depois dos grupos acima (mesmo arquivo, execução em ordem).
    if (GERAR) {
      mkdirSync(new URL("./__golden__/", import.meta.url), { recursive: true });
      writeFileSync(ARQUIVO, `${JSON.stringify(novo, null, 0)}\n`);
    } else {
      expect(Object.keys(golden).sort()).toEqual(Object.keys(novo).sort());
    }
    if (DUMP) writeFileSync(DUMP, JSON.stringify(dump));
  });
});

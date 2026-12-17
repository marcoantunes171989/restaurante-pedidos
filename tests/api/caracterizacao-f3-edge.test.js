// Caracterização da Edge Function gerenciar-usuario-auth (Deno): o index.ts real é carregado com o
// Deno e o cliente Supabase simulados; o resultado de cada cenário é comparado com o registro
// tirado do código ORIGINAL em tests/api/__golden__/f3-edge.json.
// Regerar o registro (só com o código de referência no lugar): F3_GERAR=1.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { criarClienteEdge } from "./helpers/clienteEdge.js";
import { CHAVE, URL_BASE } from "./helpers/mundoSupabase.js";
import { OP, corposGerenciar, mundoGerenciar } from "./helpers/cenariosF3.js";

const estado = vi.hoisted(() => ({ mundo: null, log: [] }));

vi.mock("npm:@supabase/supabase-js@2.45.4", () => ({
  createClient: () => estado.cliente(),
}));

const GERAR = !!process.env.F3_GERAR;
const ARQUIVO = new URL("./__golden__/f3-edge.json", import.meta.url);
let atender;

beforeAll(async () => {
  estado.cliente = () => criarClienteEdge(() => estado.mundo, estado.log);
  const env = { SUPABASE_URL: URL_BASE, SUPABASE_SERVICE_ROLE_KEY: CHAVE };
  vi.stubGlobal("Deno", { env: { get: (k) => env[k] }, serve: (fn) => { atender = fn; } });
  await import("../../supabase/functions/gerenciar-usuario-auth/index.ts");
});

const falhaEdge = (op, extra = {}) => ({ op, ...extra });

function cenarios() {
  const out = [];
  const bodies = corposGerenciar();
  const comAuth = (op) => ({ authorization: `Bearer ${OP[op].token}` });
  for (const op of Object.keys(OP)) {
    for (const [nb, body] of Object.entries(bodies)) out.push({ nome: `edge/${op}/${nb}`, metodo: "POST", headers: comAuth(op), corpo: JSON.stringify(body), mundo: () => mundoGerenciar() });
  }
  const ok = JSON.stringify(bodies["criar ok loja9"]);
  for (const [nh, h] of Object.entries({
    sem: {}, basic: { authorization: "Basic x" }, invalido: { authorization: "Bearer zzz" }, minusc: { authorization: "bearer t-gestor" },
    espacos: { authorization: "Bearer   t-gestor" }, vazio: { authorization: "" }, soBearer: { authorization: "Bearer " },
  })) out.push({ nome: `edge/header ${nh}`, metodo: "POST", headers: h, corpo: ok, mundo: () => mundoGerenciar() });
  for (const [nc, c] of Object.entries({ vazio: "", ruim: "{x", nulo: "null", numero: "3", lista: "[1]", string: "\"abc\"" })) {
    out.push({ nome: `edge/corpo ${nc}`, metodo: "POST", headers: comAuth("gestor"), corpo: c, mundo: () => mundoGerenciar() });
  }
  for (const m of ["GET", "PUT", "DELETE", "OPTIONS", "PATCH"]) out.push({ nome: `edge/metodo ${m}`, metodo: m, headers: comAuth("gestor"), corpo: undefined, mundo: () => mundoGerenciar() });

  const falhas = {
    getUserErro: [falhaEdge("getUser", { erro: { message: "x" } })],
    getUserSemEmail: [falhaEdge("getUser", { data: { user: { id: 1 } } })],
    getUserLanca: [falhaEdge("getUser", { lanca: "rede" })],
    ilikeErro: [falhaEdge("ilike", { erro: { message: "banco fora" } })],
    ilikeErroAlvo: [falhaEdge("ilike", { quando: ([, v]) => String(v).includes("alvo"), erro: { message: "lista" } })],
    ilikeLanca: [falhaEdge("ilike", { quando: ([, v]) => String(v).includes("alvo"), lanca: "rede" })],
    listErro: [falhaEdge("listUsers", { erro: { message: "list" } })],
    listLanca: [falhaEdge("listUsers", { lanca: "rede" })],
    listVazio: [falhaEdge("listUsers", { data: { users: [] } })],
    listNulo: [falhaEdge("listUsers", { data: null })],
    updateErro: [falhaEdge("updateUserById", { erro: { message: "put" } })],
    createErro: [falhaEdge("createUser", { erro: { message: "post" } })],
    createSemUser: [falhaEdge("createUser", { data: { user: null } })],
    deleteAuthErro: [falhaEdge("deleteUser", { erro: { message: "del" } })],
    upsertErro: [falhaEdge("upsert", { erro: { message: "upsert" } })],
    upsertVazio: [falhaEdge("upsert", { data: null })],
    updateTabErro: [falhaEdge("update", { erro: { message: "patch" } })],
    deleteTabErro: [falhaEdge("delete", { erro: { message: "delete" } })],
    rpcErro: [falhaEdge("rpc", { erro: { message: "rpc" } })],
    rpcOkFalso: [falhaEdge("rpc", { data: { ok: false, code: "SENHA_FRACA" } })],
    rpcOkFalsoSemCodigo: [falhaEdge("rpc", { data: { ok: false } })],
    rpcLanca: [falhaEdge("rpc", { lanca: "rede" })],
    erroNaoErro: [falhaEdge("updateUserById", { erro: "texto" })],
  };
  const sel = [
    "criar ok loja9", "criar completo", "criar email existente mesma loja", "criar email existente tab sem auth", "criar persistir false", "criar email so auth",
    "atualizar ok", "atualizar senha", "atualizar email novo", "atualizar so auth com senha", "atualizar tab sem auth com senha", "atualizar inexistente com senha", "atualizar completo",
    "atualizar tab sem auth sem senha", "excluir ok", "excluir so auth", "excluir so tab", "excluir persistir false", "excluir outra loja",
  ];
  for (const op of ["gestor", "super"]) {
    for (const [nf, f] of Object.entries(falhas)) {
      for (const nb of sel) {
        out.push({ nome: `edge/falha ${op}/${nf}/${nb}`, metodo: "POST", headers: comAuth(op), corpo: JSON.stringify(bodies[nb]), mundo: () => Object.assign(mundoGerenciar(), { falhasEdge: f }) });
      }
    }
  }
  const muitos = Array.from({ length: 430 }, (_, i) => ({ id: `m${i}`, email: i === 420 ? "alvo9@x.com" : `m${i}@x.com`, user_metadata: {} }));
  for (const nb of ["atualizar senha", "excluir ok", "criar email existente mesma loja", "criar email so auth"]) {
    out.push({ nome: `edge/paginacao ${nb}`, metodo: "POST", headers: comAuth("gestor"), corpo: JSON.stringify(bodies[nb]), mundo: () => mundoGerenciar({ auth: muitos }) });
  }
  const demais = Array.from({ length: 12000 }, (_, i) => ({ id: `m${i}`, email: `m${i}@x.com`, user_metadata: {} }));
  out.push({ nome: "edge/paginacao limite 50", metodo: "POST", headers: comAuth("super"), corpo: JSON.stringify(bodies["atualizar so auth com senha"]), mundo: () => mundoGerenciar({ auth: demais }) });
  return out;
}

async function rodar(c) {
  estado.mundo = c.mundo();
  estado.log = [];
  const logs = [];
  const orig = { error: console.error, warn: console.warn };
  const ser = (a) => (a instanceof Error ? `Error(${a.message})` : typeof a === "object" ? JSON.stringify(a) : String(a));
  console.error = (...a) => logs.push(["error", ...a.map(ser)]);
  console.warn = (...a) => logs.push(["warn", ...a.map(ser)]);
  let resp;
  let lancou = null;
  try {
    const init = { method: c.metodo, headers: c.headers };
    if (c.corpo !== undefined && c.metodo !== "GET") init.body = c.corpo;
    resp = await atender(new Request("https://mundo.supabase.co/functions/v1/gerenciar-usuario-auth", init));
  } catch (e) {
    lancou = String(e?.message);
  } finally {
    Object.assign(console, orig);
  }
  return {
    status: resp?.status,
    cabecalhos: resp ? [...resp.headers.entries()].sort() : null,
    corpo: resp ? await resp.text() : null,
    lancou,
    chamadas: estado.log,
    logs,
    mundo: { auth: estado.mundo.auth, tab: estado.mundo.tab, senhas: estado.mundo.senhas },
  };
}

const sha = (v) => createHash("sha1").update(JSON.stringify(v)).digest("hex").slice(0, 16);

describe("caracterização f3 — Edge Function gerenciar-usuario-auth", () => {
  it("todos os cenários coincidem com o registro do código original", async () => {
    const golden = !GERAR && existsSync(ARQUIVO) ? JSON.parse(readFileSync(ARQUIVO, "utf8")) : {};
    const novo = {};
    const dump = {};
    const divergentes = [];
    for (const c of cenarios()) {
      const saida = await rodar(c);
      novo[c.nome] = sha(saida);
      if (process.env.F3_DUMP) dump[c.nome] = saida;
      if (!GERAR && golden[c.nome] !== novo[c.nome]) divergentes.push(c.nome);
    }
    if (process.env.F3_DUMP) writeFileSync(process.env.F3_DUMP, JSON.stringify(dump));
    if (GERAR) { writeFileSync(ARQUIVO, `${JSON.stringify(novo)}\n`); return; }
    expect(divergentes).toEqual([]);
    expect(Object.keys(golden).length).toBe(Object.keys(novo).length);
  }, 120000);
});

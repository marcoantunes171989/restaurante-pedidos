// A conta do Pipedrive é a da plataforma: só o super admin pode usar a função (gerente de loja não).
// Carrega o index.ts real, com o Deno e o cliente Supabase simulados.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const banco = vi.hoisted(() => ({ superAdmin: false, erroRpc: null, rpcs: [], tabelas: [] }));

vi.mock("npm:@supabase/supabase-js@2.45.4", () => {
  // Consulta encadeável que termina vazia (select/eq/is/... → { count: 0, data: [] }).
  const consulta = () => {
    const q = new Proxy(function () {}, {
      get: (_, p) => (p === "then" ? (ok) => ok({ data: [], count: 0, error: null }) : () => q),
    });
    return q;
  };
  return {
    createClient: () => ({
      auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
      rpc: async (nome) => {
        banco.rpcs.push(nome);
        // Gerente comum: é gestor da loja, mas não é super admin.
        if (nome === "app_pp_gestor_da_loja") return { data: true, error: null };
        return { data: banco.erroRpc ? null : banco.superAdmin, error: banco.erroRpc };
      },
      from: (tabela) => { banco.tabelas.push(tabela); return consulta(); },
    }),
  };
});

let atender;
const pipedrive = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ success: true, data: [] }) }));

beforeAll(async () => {
  const segredos = { SUPABASE_URL: "https://teste.invalid", PIPEDRIVE_API_TOKEN: "token-de-teste", PIPEDRIVE_WEBHOOK_SECRET: "segredo-de-teste" };
  vi.stubGlobal("Deno", { env: { get: (k) => segredos[k] }, serve: (fn) => { atender = fn; } });
  vi.stubGlobal("fetch", pipedrive);
  await import("../../supabase/functions/pipedrive-sync/index.ts");
});
afterAll(() => vi.unstubAllGlobals());
beforeEach(() => { banco.superAdmin = false; banco.erroRpc = null; banco.rpcs = []; banco.tabelas = []; pipedrive.mockClear(); });

const chamar = (acao) => atender(new Request("https://teste.invalid/functions/v1/pipedrive-sync", {
  method: "POST", headers: { authorization: "Bearer jwt-de-teste" }, body: JSON.stringify({ acao, loja_id: 1 }),
}));
const ACOES = ["status", "sincronizar", "registrar_webhook"];

describe("pipedrive-sync: permissão", () => {
  it.each(ACOES)("gerente de loja é recusado em '%s', sem ler o banco nem chamar o Pipedrive", async (acao) => {
    const r = await chamar(acao);
    expect(r.status).toBe(403);
    expect(banco.rpcs).toEqual(["app_is_super"]);
    expect(banco.tabelas).toEqual([]);
    expect(pipedrive).not.toHaveBeenCalled();
  });

  it("falha ao conferir a permissão também recusa", async () => {
    banco.superAdmin = true;
    banco.erroRpc = { message: "fora do ar" };
    expect((await chamar("status")).status).toBe(403);
    expect(banco.tabelas).toEqual([]);
  });

  it.each(ACOES)("super admin continua usando '%s'", async (acao) => {
    banco.superAdmin = true;
    expect((await chamar(acao)).status).toBe(200);
  });
});

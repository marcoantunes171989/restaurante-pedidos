import { expect, it, vi } from "vitest";

const banco = vi.hoisted(() => ({ rpc: vi.fn(async () => ({ data: 1, error: null })) }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ rpc: banco.rpc, auth: { onAuthStateChange: () => {}, getSession: async () => ({ data: {} }) }, channel: () => ({}) }) }));
vi.stubEnv("VITE_SUPABASE_URL", "https://teste.invalid"); vi.stubEnv("VITE_SUPABASE_ANON_KEY", "k");
const { inserirPromocao } = await import("./supabase.js");

it.each([["1.500", 1500], ["1.234,56", 1234.56], ["10.50", 10.5], ["10,5", 10.5], [49.99, 49.99], ["", null]])("promoção: valor fixo %j grava %j", async (digitado, gravado) => {
  await inserirPromocao({ lojaId: 1, nome: "x", tipo: "valor", descontoValor: digitado }).catch(() => {});
  expect(banco.rpc.mock.calls.at(-1)[1].p_desconto_valor).toBe(gravado);
});

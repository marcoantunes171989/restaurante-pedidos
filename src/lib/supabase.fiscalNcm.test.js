// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

const filtros = [];
let aoAssinatura;
const consulta = () => {
  const q = {
    select: () => q, order: () => q, eq: () => q,
    in: (coluna, ids) => { filtros.push([coluna, ids]); return q; },
    range: vi.fn(async () => ({ data: [], error: null })),
  };
  return q;
};
const canal = { on: () => canal, subscribe: (f) => { aoAssinatura = f; return canal; } };
const from = vi.fn(consulta);

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ from, channel: () => canal, removeChannel: vi.fn(), auth: { onAuthStateChange: () => ({}) } }),
}));
vi.stubEnv("VITE_SUPABASE_URL", "https://exemplo.invalid");
vi.stubEnv("VITE_SUPABASE_ANON_KEY", "chave-de-teste");

const { fetchFiscalNcm, escutarFiscalNcm } = await import("./supabase.js");

describe("leitura de NCM", () => {
  it("pede só os NCMs informados e não consulta quando não há nenhum", async () => {
    await fetchFiscalNcm(8, { ids: [] });
    expect(from).not.toHaveBeenCalled();
    await fetchFiscalNcm(8, { ids: [3, 20] });
    expect(filtros).toEqual([["id", [3, 20]]]);
  });

  it("não relê na primeira conexão do canal, só nas reconexões", async () => {
    from.mockClear();
    escutarFiscalNcm(() => {}, 8);
    aoAssinatura("SUBSCRIBED");
    expect(from).not.toHaveBeenCalled();
    aoAssinatura("SUBSCRIBED");
    await vi.waitFor(() => expect(from).toHaveBeenCalled());
  });
});

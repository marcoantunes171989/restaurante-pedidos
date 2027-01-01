// fetchPesquisas junta cardápio e WhatsApp; a falha de uma origem não esconde a outra.
import { beforeEach, describe, expect, it, vi } from "vitest";

const respostas = {};
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: (tabela) => {
      const q = { range: async () => respostas[tabela] };
      for (const m of ["select", "eq", "order"]) q[m] = () => q;
      return q;
    },
    auth: { onAuthStateChange: () => ({ data: { subscription: {} } }), getSession: async () => ({ data: {} }) },
  }),
}));

describe("fetchPesquisas", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://exemplo.supabase.co");
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", "chave-de-teste");
    respostas.tab_pesquisa_satisfacao = { data: [{ id: 1, loja_id: 9, pedido_id: "A", origem: "mesa", exp_geral: 5, criado_em: "2026-12-01T12:00:00Z" }], error: null };
    respostas.tab_whatsapp_pesquisa = { data: [{ id: 1, loja_id: 9, pedido_id: "B", telefone: "18991112233", nota: 3, comentario: "Frio", enviada_em: "2026-12-02T12:00:00Z", respondida_em: "2026-12-02T13:00:00Z" }], error: null };
  });
  it("traz as duas origens, sem repetir id", async () => {
    const { fetchPesquisas } = await import("./supabase.js");
    const lista = await fetchPesquisas();
    expect(lista.map((q) => [q.id, q.origem, q.notas.exp_geral, q.criadoEmISO])).toEqual([[1, "mesa", 5, "2026-12-01T12:00:00Z"], ["whatsapp-1", "whatsapp", 3, "2026-12-02T13:00:00Z"]]);
  });
  it("sem a tabela do WhatsApp, as do cardápio continuam", async () => {
    respostas.tab_whatsapp_pesquisa = { data: null, error: { message: "sem tabela" } };
    const { fetchPesquisas } = await import("./supabase.js");
    expect(await fetchPesquisas()).toHaveLength(1);
  });
});

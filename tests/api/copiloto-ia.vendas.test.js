// Números de venda do Copiloto: estorno, mais de 1.000 linhas e dia da semana (revisão de 25/12/2026).
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import rota from "../../api/copiloto-ia.js";

const URL_BANCO = "https://hml-x.supabase.co";
beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", URL_BANCO); vi.stubEnv("SUPABASE_ANON_KEY", "anon"); vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "svc"); vi.stubEnv("ANTHROPIC_API_KEY", "k");
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

/** Faz a IA simulada pedir `ferramenta` e devolve o que a rota respondeu a ela. O banco corta em 1.000 linhas. */
async function usar(ferramenta, tabelas, entrada = { periodo: "30_dias" }) {
  let resultado = null;
  vi.stubGlobal("fetch", vi.fn(async (endereco, opcoes) => {
    const ok = (corpo) => ({ ok: true, status: 200, json: async () => corpo, text: async () => JSON.stringify(corpo) });
    const url = new URL(String(endereco));
    if (url.pathname === "/auth/v1/user") return ok({ id: "u1", email: "g@t.com" });
    if (url.host === "api.anthropic.com") {
      const corpo = JSON.parse(opcoes.body);
      const retorno = corpo.messages.flatMap((m) => (Array.isArray(m.content) ? m.content : [])).find((b) => b.type === "tool_result");
      if (!retorno) return ok({ model: "m", stop_reason: "tool_use", content: [{ type: "tool_use", id: "t1", name: ferramenta, input: entrada }] });
      resultado = JSON.parse(retorno.content);
      return ok({ model: "m", stop_reason: "tool_use", content: [{ type: "tool_use", id: "t2", name: "responder_gestor", input: { summary: "ok", evidence: [], diagnosis: "", recommendations: [], impact: "", confidence: "alta", limitations: [] } }] });
    }
    const tabela = url.pathname.split("/").pop();
    if (tabela === "tab_usuarios") return ok([{ id: 1, loja_id: 9, perfil: "Gestor", nome: "G", super_admin: false, ativo: true }]);
    if (!(tabela in tabelas)) return ok([]);
    const de = Number(url.searchParams.get("offset")) || 0;
    return ok(tabelas[tabela].slice(de, de + Math.min(Number(url.searchParams.get("limit")) || 1000, 1000)));
  }));
  const res = { status() { return this; }, setHeader() {}, json(c) { this.corpo = c; return this; }, end() {} };
  await rota({ method: "POST", headers: { authorization: "Bearer j" }, body: { pergunta: "Vendas?", resumoDados: "" } }, res);
  return resultado;
}
const pagamento = (id, total, criado_em = "2026-12-20T15:00:00Z") => ({ id, total, criado_em, detalhes: [{ forma: "Pix", valor: total }] });

it("venda estornada não entra no total nem nas formas de pagamento", async () => {
  const r = await usar("vendas_resumo", { tab_pagamentos: [pagamento(1, 100), pagamento(2, 300)], tab_venda_estorno: [{ id: 1, pagamento_id: 2 }] });
  expect(r).toMatchObject({ total: 100, pedidos: 1, por_forma_pagamento: { Pix: 100 } });
});

it("soma todas as páginas quando o período passa de 1.000 vendas", async () => {
  const r = await usar("vendas_resumo", { tab_pagamentos: Array.from({ length: 1500 }, (_, i) => pagamento(i + 1, 50)) });
  expect(r).toMatchObject({ total: 75000, pedidos: 1500 });
});

it("venda de sábado às 21h30 conta no sábado, às 21h", async () => {
  const r = await usar("vendas_por_hora", { tab_pagamentos: [pagamento(1, 80, "2026-12-20T00:30:00Z")] });
  expect(r.horario_pico).toBe("21:00");
  expect(r.vendas_por_dia_semana.filter((d) => d.total > 0)).toEqual([{ dia: "Sábado", total: 80 }]);
});

it("caixa: o estorno sai do saldo", async () => {
  const r = await usar("caixa_resumo", {
    tab_caixas: [{ id: 5, aberto_em: "2026-12-25T10:00:00+00:00", valor_abertura: 100 }],
    tab_caixa_mov: [{ tipo: "venda", valor: 300 }, { tipo: "estorno", valor: 300 }, { tipo: "sangria", valor: 20 }],
  });
  expect(r).toMatchObject({ vendas: 300, estornos: 300, saldo_estimado: 80 });
});

it("forma de pagamento sem o troco: conta de 50 paga com 100 conta 50 em dinheiro", async () => {
  const venda = { id: 1, total: 50, troco: 50, criado_em: "2026-12-20T15:00:00Z", detalhes: [{ forma: "Dinheiro", valor: 100 }] };
  expect(await usar("vendas_resumo", { tab_pagamentos: [venda] })).toMatchObject({ total: 50, por_forma_pagamento: { Dinheiro: 50 } });
});

it("troco sai também de outra forma que permite troco", async () => {
  const venda = { id: 1, total: 50, troco: 50, criado_em: "2026-12-20T15:00:00Z", detalhes: [{ forma: "Moeda", valor: 100 }] };
  const r = await usar("vendas_resumo", { tab_pagamentos: [venda], tab_formas_pagamento: [{ nome: "Moeda", permite_troco: true }] });
  expect(r.por_forma_pagamento).toEqual({ Moeda: 50 });
});

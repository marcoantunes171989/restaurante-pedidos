// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import IfoodNoFluxo from "./IfoodNoFluxo.jsx";
import { pedidosDoFluxo } from "../../lib/ifood";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root;
let el;
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = null; vi.unstubAllGlobals(); });

const pedido = (status, extra = {}) => ({
  id: status.length, status, numero_ifood: "4821", cliente: "Ana", tipo: "TAKEOUT", pagamento_tipo: "online",
  total: 30, pedido_id: status === "novo" ? null : "PED-1", itens: [{ name: "X-Salada", quantity: 2 }], criado_em: "2026-12-15T12:00:00Z", ...extra,
});

async function montar(pedidos, props = {}, resposta = {}) {
  const fetchFn = vi.fn(async () => ({ json: async () => ({ ok: true, pedidos, config: { ativo: false }, podeReceber: true, ...resposta }) }));
  vi.stubGlobal("fetch", fetchFn);
  const supabase = { auth: { getSession: async () => ({ data: { session: { access_token: "t" } } }) } };
  el = document.body.appendChild(document.createElement("div"));
  await act(async () => { root = createRoot(el); root.render(<IfoodNoFluxo supabase={supabase} lojaId={9} {...props} />); });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  return fetchFn;
}
const botao = (texto) => [...el.querySelectorAll("button")].find((b) => b.textContent === texto);

describe("pedidos do iFood nas telas do dia a dia", () => {
  const todos = ["novo", "preparando", "pronto", "despachado", "cancelado"].map((s) => pedido(s));

  it("o Caixa acompanha os abertos; a Central de Pedidos só os que faltam aceitar", () => {
    expect(pedidosDoFluxo(todos, "caixa").map((p) => p.status)).toEqual(["novo", "preparando", "pronto"]);
    expect(pedidosDoFluxo(todos, "pedidos").map((p) => p.status)).toEqual(["novo"]);
    expect(pedidosDoFluxo(todos, "caixa", "#4821")).toHaveLength(3);
    expect(pedidosDoFluxo(todos, "caixa", "maria")).toHaveLength(0);
    expect(pedidosDoFluxo([pedido("cancelado", { estorno_pendente: true })], "caixa")).toHaveLength(1);
  });

  it("aceita o pedido novo direto do bloco", async () => {
    const fetchFn = await montar([pedido("novo")], { modo: "pedidos" });
    await act(async () => { botao("Aceitar").click(); });
    expect(fetchFn.mock.calls.map((c) => JSON.parse(c[1].body).acao)).toContain("aceitar");
  });

  it("conta o prazo de aceite pelo relógio do servidor, mesmo com o aparelho atrasado", async () => {
    const servidor = Date.now() + 5 * 60000;
    await montar([pedido("novo", { confirmar_ate: new Date(servidor + 8 * 60000).toISOString() })], {}, { agora: new Date(servidor).toISOString() });
    expect(el.textContent).toMatch(/aceitar em (8:00|7:5\d)/);
  });

  it("sem permissão de cozinha não oferece 'Marcar pronto'", async () => {
    await montar([pedido("preparando")]);
    expect(el.textContent).toContain("Aguardando a cozinha.");
    expect(botao("Marcar pronto")).toBeUndefined();
  });

  it("fica fora da tela quando o filtro não é de delivery", async () => {
    await montar([pedido("novo")], { oculto: true });
    expect(el.querySelector("[data-testid='ifood-fluxo']")).toBeNull();
  });
});

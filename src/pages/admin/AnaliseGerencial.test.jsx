// @vitest-environment jsdom
// O "Sobrou (estimado)" da Análise Gerencial é o mesmo "Sobrou" do Dashboard: Insumos já estão no custo dos produtos.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const HOJE = new Date();
const dia = (n) => new Date(HOJE.getFullYear(), HOJE.getMonth(), HOJE.getDate() - n, 12);
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const despesa = (n, categoria, valor) => ({ id: `${n}-${categoria}`, tipo: "despesa", status: "pago", data: iso(dia(n)), categoria, valor });
const lancamentos = [
  despesa(1, "Insumos", 40), despesa(1, "Aluguel", 20), despesa(1, "Impostos", 5),
  despesa(8, "Insumos", 30), despesa(8, "Aluguel", 10),
];

vi.mock("../../lib/supabase.js", async (original) => ({ ...(await original()), completarSeries: vi.fn(async () => "ok"), fetchLancamentosCompletos: vi.fn(async () => lancamentos) }));
vi.mock("../../lib/fiscal/vendaCaixa.js", async (original) => ({ ...(await original()), listarVendasCaixa: vi.fn(async () => ({ ok: true, vendas: [] })) }));
vi.mock("../../lib/fiscal/notasFiscais.js", async (original) => ({ ...(await original()), listarDocumentosFiscais: vi.fn(async () => []) }));

import AnaliseGerencial from "./AnaliseGerencial.jsx";
import { montarDadosDoDashboard } from "./dashboard/dadosDoDashboard.js";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root;
afterEach(() => { act(() => root?.unmount()); document.body.innerHTML = ""; });

const venda = (id, n, quantity, cobrado) => ({
  id, createdAtISO: dia(n).toISOString(), status: "delivered", paymentStatus: "paid", table: "Mesa 01",
  items: [{ name: "Prato", price: 100, quantity }], cobrado,
});
const products = [{ name: "Prato", price: 100, cost: 40 }];
const orders = [
  venda(1, 1, 2, { total: 190, taxa: 20 }), // 200 + serviço 20 − desconto 30
  venda(2, 8, 1, { total: 110, taxa: 10 }),
  venda(3, 20, 1, { total: 100, taxa: 0 }), // loja já vendia antes do período comparado
];

describe("Sobrou da Análise Gerencial", () => {
  it("deixa Insumos fora e bate com o resultado do Dashboard nos dois períodos", async () => {
    const { indicadores } = montarDadosDoDashboard({ orders, products, periodo: "7", financeiro: { situacao: "ok", lancamentos } });
    // 190 − custo 80 − aluguel 20 − impostos 5 = 85; antes: 110 − 40 − 10 = 60.
    expect(indicadores.resultado).toEqual([85, 60]);

    root = createRoot(document.body.appendChild(document.createElement("div")));
    await act(async () => root.render(<AnaliseGerencial orders={orders} products={products} supabase={{}} lojaId={1} />));
    const cartao = [...document.querySelectorAll("article")].find((a) => a.textContent.startsWith("Sobrou (estimado)")).textContent.replace(/\u00a0/g, " ");
    expect(cartao).toContain("R$ 85,00");
    expect(cartao).toContain("Antes: R$ 60,00");
  });
});

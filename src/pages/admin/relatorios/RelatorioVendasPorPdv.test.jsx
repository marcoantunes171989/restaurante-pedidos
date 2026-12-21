// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import RelatorioVendasPorPdv from "./RelatorioVendasPorPdv.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = window.matchMedia || ((q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
globalThis.ResizeObserver = globalThis.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} };

let root, el;
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; });
const montar = async (props) => {
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(<RelatorioVendasPorPdv periodo="7" rotuloPeriodo="Últimos 7 dias" lojaInfo={{ nome: "Burger Station" }} {...props} />));
};

const pago = (id, pdvId, preco, forma) => ({ id, pdvId, status: "delivered", paymentStatus: "paid", table: "Balcão", items: [{ price: preco, quantity: 1 }], cobrado: { total: preco, taxa: 0 }, pagamentoForma: forma });
const PDVS = [{ id: 1, codigo: "01", nome: "Caixa", ativo: true }, { id: 2, codigo: "02", nome: "Balcão", ativo: true }];

describe("Relatório Vendas por PDV", () => {
  it("mostra o detalhe por PDV, as formas de pagamento e o total", async () => {
    await montar({ filtrados: [pago("a", 1, 100, "Pix"), pago("b", 1, 50, "Dinheiro"), pago("c", 2, 50, "Pix")], pdvs: PDVS });
    const linha1 = el.querySelector('[data-testid="linha-pdv-1"]').textContent;
    expect(linha1).toContain("01 · Caixa");
    expect(linha1).toContain("Pix");
    expect(linha1).toContain("Dinheiro");
    expect(el.querySelector('[data-testid="linha-pdv-2"]').textContent).toContain("02 · Balcão");
    expect(el.textContent).toContain("Total");
  });
  it("sem venda no período mostra o aviso e desabilita a exportação", async () => {
    await montar({ filtrados: [], pdvs: PDVS });
    expect(el.textContent).toContain("Nenhuma venda no período.");
    const botoes = [...el.querySelectorAll("button")].filter((b) => /Exportar/.test(b.textContent));
    expect(botoes.length).toBe(2);
    expect(botoes.every((b) => b.disabled)).toBe(true);
  });
  it("pedido sem PDV aparece como 'Sem PDV' com a explicação", async () => {
    await montar({ filtrados: [pago("a", null, 40, "Pix")], pdvs: PDVS });
    expect(el.querySelector('[data-testid="linha-pdv-sem-pdv"]').textContent).toContain("Sem PDV");
    expect(el.textContent).toContain("anteriores ao controle por PDV");
  });
});

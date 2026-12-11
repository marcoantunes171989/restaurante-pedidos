// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import PedidoRapido from "./PedidoRapido";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, container;
afterEach(() => { if (root) act(() => root.unmount()); container?.remove(); root = container = null; });

const PEDIDO = {
  id: "PED-405673192", numero: 3, numeroDia: "2026-12-11", table: "Externo · Retirada", command: "EXT-992216", customer: "Ana", clienteTelefone: "18996992216",
  status: "preparing", paymentStatus: "open", pagamentoForma: "PIX", pagamentoMomento: "na retirada", createdAtISO: "2026-12-11T04:40:00Z", createdAt: "01:40",
  items: [{ name: "Smash Duplo", quantity: 2, price: 32.9, observation: "sem cebola" }],
};

function montar(pedido, onFechar = vi.fn()) {
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
  act(() => root.render(<PedidoRapido pedido={pedido} onFechar={onFechar} />));
  return onFechar;
}

describe("Resumo rápido do pedido (Ctrl K)", () => {
  it("mostra número, tipo, situação, cliente, telefone mascarado, pagamento, itens e total — sem a chave EXT-", () => {
    montar(PEDIDO);
    const t = container.textContent;
    expect(t).toContain("Pedido Nº 3 · 11/12");
    expect(t).toContain("Externo / Delivery");
    expect(t).toContain("Em aberto");
    expect(t).toContain("Ana");
    expect(t).toContain("Tel. ****-2216");
    expect(t).toContain("PIX · na retirada");
    expect(t).toContain("2x");
    expect(t).toContain("Smash Duplo");
    expect(t).toContain("sem cebola");
    expect(t).not.toContain("EXT-");
    expect(t).not.toContain("99699");
  });
  it("mostra a entrega em rota com o entregador", () => {
    montar({ ...PEDIDO, entregadorNome: "Carlos", saiuEntregaEmISO: "2026-12-11T05:00:00Z" });
    expect(container.textContent).toContain("Em rota com Carlos");
  });
  it("Esc e o botão fechar chamam onFechar; sem pedido não renderiza", () => {
    const onFechar = montar(PEDIDO);
    act(() => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    expect(onFechar).toHaveBeenCalledTimes(1);
    act(() => container.querySelector('button[aria-label="Fechar"]').dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(onFechar).toHaveBeenCalledTimes(2);
    act(() => root.unmount()); container.remove();
    montar(null);
    expect(container.textContent).toBe("");
  });
});

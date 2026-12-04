// @vitest-environment jsdom
// Quadro de 4 colunas do delivery (seção 3.3 da V3: Novos/Em preparo/Pronto/Em rota).
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import PdvDeliveryStrip from "./PdvDeliveryStrip";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el;
const AGORA = new Date("2026-12-03T12:00:00Z");
const montar = async (props) => { el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el); await act(async () => root.render(<PdvDeliveryStrip agora={AGORA} {...props} />)); };
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; });
const qAll = (id) => el.querySelectorAll(`[data-testid="${id}"]`);
const texto = () => el.textContent.split(String.fromCharCode(160)).join(" ");

const PEDIDOS = [
  { id: "P1", command: "D-001", status: "received", customer: "Ana", table: "Externo · Entrega", total: 40, createdAtISO: "2026-12-03T11:50:00Z" },
  { id: "P2", command: "D-002", status: "preparing", customer: "Beto", table: "Externo · Entrega", total: 60, createdAtISO: "2026-12-03T11:40:00Z" },
  { id: "P3", command: "D-003", status: "ready", customer: "Caio", table: "Externo · Retirada", total: 25, createdAtISO: "2026-12-03T11:45:00Z" },
  { id: "P4", command: "D-004", status: "delivered", customer: "Dani", table: "Externo · Entrega", total: 80, createdAtISO: "2026-12-03T11:30:00Z" },
];

describe("PdvDeliveryStrip — quadro de 4 colunas", () => {
  it("sem pedidos, mostra o vazio", async () => {
    await montar({ pedidos: [] });
    expect(texto()).toContain("Nenhum pedido delivery em andamento");
  });

  it("distribui cada pedido na coluna certa (Novos/Em preparo/Pronto/Em rota)", async () => {
    await montar({ pedidos: PEDIDOS });
    expect(texto()).toContain("Novos");
    expect(texto()).toContain("Em preparo");
    expect(texto()).toContain("Pronto");
    expect(texto()).toContain("Em rota");
    expect(qAll("delivery-card").length).toBe(4);
    expect(texto()).toContain("Ana");
    expect(texto()).toContain("Dani");
  });

  it("mostra o tempo médio de espera de todos os pedidos", async () => {
    await montar({ pedidos: PEDIDOS });
    expect(texto()).toMatch(/tempo médio \d+min/);
  });

  it("clicar num card chama onSelecionar com o pedido", async () => {
    const onSelecionar = vi.fn();
    await montar({ pedidos: PEDIDOS, onSelecionar });
    await act(async () => qAll("delivery-card")[0].click());
    expect(onSelecionar).toHaveBeenCalledWith(PEDIDOS[0]);
  });

  it("\"Pagar vários\" soma o total dos selecionados de qualquer coluna", async () => {
    const onSelecionar = vi.fn();
    await montar({ pedidos: PEDIDOS, multiAtivo: true, selecionadosIds: ["P1", "P4"], onSelecionar });
    expect(texto()).toContain("2 pedidos selecionados");
    expect(texto()).toContain("R$ 120,00"); // 40 + 80, colunas diferentes (Novos + Em rota)
  });
});

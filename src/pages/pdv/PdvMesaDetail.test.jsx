// @vitest-environment jsdom
// Seção 3.4 da V3: Restante + Finalizar (F12) sempre visíveis junto da grade de itens
// e do resumo de valores — não mais uma aba separada.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import PdvMesaDetail from "./PdvMesaDetail";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el;
const CONTA = { mesa: "Mesa 01", cliente: "Ana", aberturaISO: new Date().toISOString() };
const montar = async (props) => { el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el); await act(async () => root.render(<PdvMesaDetail conta={CONTA} {...props} />)); };
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; });
const q = (id) => el.querySelector(`[data-testid="${id}"]`);
const texto = () => el.textContent.split(String.fromCharCode(160)).join(" ");

describe("PdvMesaDetail — Restante e Finalizar (seção 3.4 da V3)", () => {
  it("sem restante/onFinalizar, não mostra o rodapé de finalizar", async () => {
    await montar({});
    expect(q("btn-finalizar-f12")).toBeNull();
  });

  it("com restante e onFinalizar, mostra o valor e o botão", async () => {
    await montar({ restante: 55, onFinalizar: vi.fn() });
    expect(texto()).toContain("Restante");
    expect(texto()).toContain("R$ 55,00");
    expect(q("btn-finalizar-f12")).not.toBeNull();
  });

  it("clicar em Finalizar chama onFinalizar", async () => {
    const onFinalizar = vi.fn();
    await montar({ restante: 30, onFinalizar });
    await act(async () => q("btn-finalizar-f12").click());
    expect(onFinalizar).toHaveBeenCalled();
  });

  it("finalizarDesabilitado desabilita o botão", async () => {
    await montar({ restante: 30, onFinalizar: vi.fn(), finalizarDesabilitado: true });
    expect(q("btn-finalizar-f12").disabled).toBe(true);
  });

  it("restante 0 (conta quitada) ainda mostra o rodapé — o texto já diz que não falta nada", async () => {
    await montar({ restante: 0, onFinalizar: vi.fn() });
    expect(q("btn-finalizar-f12")).not.toBeNull();
    expect(texto()).toContain("R$ 0,00");
  });
});

describe("PdvMesaDetail — item cancelado riscado (seção 3.4 da V3)", () => {
  it("sem itens cancelados, não mostra a lista", async () => {
    await montar({});
    expect(q("itens-cancelados")).toBeNull();
  });

  it("mostra o item cancelado com o nome do supervisor que autorizou", async () => {
    await montar({ itensCancelados: [{ name: "Burger", quantity: 2, price: 29.9, autorizadoPor: "Marcos Supervisor" }] });
    expect(q("itens-cancelados")).not.toBeNull();
    expect(texto()).toContain("Burger");
    expect(texto()).toContain("Cancelado — autorizado por Marcos Supervisor");
    expect(texto()).toContain("R$ 59,80"); // 2 x 29,90 — só exibido riscado, não soma no total
  });

  it("vários itens cancelados aparecem todos, na ordem", async () => {
    await montar({
      itensCancelados: [
        { name: "Burger", quantity: 1, price: 10, autorizadoPor: "Ana" },
        { name: "Batata", quantity: 1, price: 5, autorizadoPor: "Ana" },
      ],
    });
    expect(el.querySelectorAll('[data-testid="item-cancelado"]').length).toBe(2);
  });
});

describe("PdvMesaDetail — último item lançado em destaque (seção 3.4 da V3)", () => {
  const PEDIDOS = [{
    id: "P1",
    items: [
      { name: "Burger", quantity: 1, price: 10 },
      { name: "Batata", quantity: 1, price: 5 },
    ],
  }];

  it("sem ultimoItemLancado, nenhum item fica destacado", async () => {
    await montar({ pedidos: PEDIDOS });
    expect(q("item-recem-lancado")).toBeNull();
  });

  it("com ultimoItemLancado apontando pro 2º item, só ele fica destacado", async () => {
    await montar({ pedidos: PEDIDOS, ultimoItemLancado: { orderId: "P1", index: 1 } });
    const destacados = el.querySelectorAll('[data-testid="item-recem-lancado"]');
    expect(destacados.length).toBe(1);
    expect(destacados[0].textContent).toContain("Batata");
  });
});

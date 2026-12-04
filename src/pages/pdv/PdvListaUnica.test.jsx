// @vitest-environment jsdom
// Achado testando em homologação: o campo de busca (seção 5 da V3, "Localizar
// pedido") não filtrava a lista — era puramente visual, sem lógica ligada.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import PdvListaUnica from "./PdvListaUnica";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el;
const CONTAS = [
  { key: "p1", mesa: "Mesa 01", cliente: "João Teste", comandas: [], total: 53.79, pedidosIds: ["P1"] },
  { key: "p2", mesa: "Mesa 04", cliente: "", comandas: [], total: 20.79, pedidosIds: ["P2"] },
];
const montar = async (props) => {
  el = document.createElement("div");
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<PdvListaUnica contas={CONTAS} onSelecionar={vi.fn()} {...props} />));
};
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; });

describe("PdvListaUnica — busca filtra a lista (seção 5 da V3)", () => {
  it("sem busca, mostra todas as contas", async () => {
    await montar({ busca: "" });
    expect(el.textContent).toContain("Mesa 01");
    expect(el.textContent).toContain("Mesa 04");
  });

  it("buscando por nome do cliente, mostra só a conta correspondente", async () => {
    await montar({ busca: "João" });
    expect(el.textContent).toContain("Mesa 01");
    expect(el.textContent).not.toContain("Mesa 04");
  });

  it("buscando por número da mesa, mostra só a conta correspondente", async () => {
    await montar({ busca: "Mesa 04" });
    expect(el.textContent).toContain("Mesa 04");
    expect(el.textContent).not.toContain("Mesa 01");
  });

  it("busca sem nenhuma correspondência não mostra nenhuma conta", async () => {
    await montar({ busca: "xpto-inexistente" });
    expect(el.textContent).not.toContain("Mesa 01");
    expect(el.textContent).not.toContain("Mesa 04");
  });
});

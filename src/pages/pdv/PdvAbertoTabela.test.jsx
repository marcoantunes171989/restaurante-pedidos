// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import PdvAbertoTabela from "./PdvAbertoTabela";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el;
const montar = async (props) => { el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el); await act(async () => root.render(<PdvAbertoTabela agora={new Date("2026-12-03T12:00:00Z")} {...props} />)); };
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; });
const q = (id) => el.querySelector(`[data-testid="${id}"]`);
const qAll = (id) => el.querySelectorAll(`[data-testid="${id}"]`);

const CONTAS = [
  { key: "Mesa 07", mesa: "Mesa 07", cliente: "Ana", total: 80, solicitada: false, aberturaISO: "2026-12-03T11:00:00Z" },
  { key: "EXT-1", mesa: "Externo", externo: true, cliente: "Beto", total: 45, solicitada: true, aberturaISO: "2026-12-03T11:30:00Z" },
];

describe("PdvAbertoTabela", () => {
  it("sem contas, mostra o vazio", async () => {
    await montar({ contas: [] });
    expect(el.textContent).toContain("Nenhum pedido em aberto");
  });

  it("lista uma linha por conta, com origem/cliente/status/total", async () => {
    await montar({ contas: CONTAS });
    expect(qAll("aberto-linha").length).toBe(2);
    expect(el.textContent).toContain("Mesa 07");
    expect(el.textContent).toContain("Delivery/Retirada");
    expect(el.textContent).toContain("Ana");
    expect(el.textContent).toContain("Beto");
    expect(el.textContent).toContain("Aguardando pagamento");
  });

  it("clicar na linha chama onSelecionar com a conta", async () => {
    const onSelecionar = vi.fn();
    await montar({ contas: CONTAS, onSelecionar });
    await act(async () => qAll("aberto-linha")[1].click());
    expect(onSelecionar).toHaveBeenCalledWith(CONTAS[1]);
  });

  it("filtros mostram a contagem certa e chamam onFiltroChange", async () => {
    const onFiltroChange = vi.fn();
    await montar({ contas: CONTAS, filtro: "todos", onFiltroChange });
    expect(q("aberto-filtro-todos").textContent).toContain("2");
    expect(q("aberto-filtro-aguardando").textContent).toContain("1");
    await act(async () => q("aberto-filtro-aguardando").click());
    expect(onFiltroChange).toHaveBeenCalledWith("aguardando");
  });
});

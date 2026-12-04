// @vitest-environment jsdom
// Seção 3.3 da V3: "Resumo no topo: X ocupadas · Y livres · Z reservas."
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import PdvMesasGrid from "./PdvMesasGrid";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el;
const montar = async (props) => { el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el); await act(async () => root.render(<PdvMesasGrid {...props} />)); };
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; });
const q = (id) => el.querySelector(`[data-testid="${id}"]`);

describe("PdvMesasGrid — resumo ocupadas/livres/reservas (seção 3.3 da V3)", () => {
  it("sem mesas cadastradas, não mostra o resumo", async () => {
    await montar({ mesasPainel: [], totalMesas: 0 });
    expect(q("resumo-mesas")).toBeNull();
  });

  it("mostra a contagem correta de ocupadas e livres; reservas sempre 0 (sem fonte de dado ainda)", async () => {
    await montar({ mesasPainel: [], totalMesas: 10, mesasOcupadas: 4, mesasLivres: 6 });
    expect(q("resumo-mesas").textContent).toContain("4 ocupadas");
    expect(q("resumo-mesas").textContent).toContain("6 livres");
    expect(q("resumo-mesas").textContent).toContain("0 reservas");
  });

  it("durante uma busca, o resumo some (só a contagem filtrada importa)", async () => {
    await montar({ mesasPainel: [], totalMesas: 10, mesasOcupadas: 4, mesasLivres: 6, busca: "mesa 1" });
    expect(q("resumo-mesas")).toBeNull();
  });
});

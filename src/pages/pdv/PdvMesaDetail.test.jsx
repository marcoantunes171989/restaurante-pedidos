// @vitest-environment jsdom
// Reescrita do mockup (04/12/2026): a grade de itens, o resumo de valores e o
// Restante/Finalizar saíram daqui para PdvVendaCentro.test.jsx e
// PdvVendaResumo.test.jsx — PdvMesaDetail ficou só com os estados "vazios"
// (nenhuma conta selecionada / mesa livre), mostrados na coluna central
// quando não há venda aberta.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import PdvMesaDetail from "./PdvMesaDetail";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el;
const montar = async (props) => { el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el); await act(async () => root.render(<PdvMesaDetail {...props} />)); };
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; });
const texto = () => el.textContent.split(String.fromCharCode(160)).join(" ");

describe("PdvMesaDetail — estados vazios (sem conta aberta)", () => {
  it("sem conta e sem mesa livre, mostra o aviso de nenhuma conta selecionada", async () => {
    await montar({});
    expect(texto()).toContain("Nenhuma conta selecionada");
  });

  it("com mesa livre, mostra a ficha da mesa disponível", async () => {
    await montar({ mesaLivre: { label: "Mesa 05", capacidade: 4 } });
    expect(texto()).toContain("Mesa 05");
    expect(texto()).toContain("Disponível");
    expect(texto()).toContain("4 lugares");
  });

  it("com conta, não renderiza nada (a venda selecionada vira PdvVendaCentro/PdvVendaResumo)", async () => {
    await montar({ conta: { mesa: "Mesa 01" } });
    expect(el.textContent.trim()).toBe("");
  });
});

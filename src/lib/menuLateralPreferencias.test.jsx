// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { CHAVE_MENU_RECOLHIDO, lerPreferencia, salvarPreferencia, usePreferenciasMenu } from "./menuLateralPreferencias";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => localStorage.clear());

describe("preferência do menu lateral", () => {
  it("padrão: menu aberto; lembra o que foi salvo", () => {
    expect(lerPreferencia(CHAVE_MENU_RECOLHIDO, false)).toBe(false);
    salvarPreferencia(CHAVE_MENU_RECOLHIDO, true);
    expect(lerPreferencia(CHAVE_MENU_RECOLHIDO, false)).toBe(true);
  });

  it("hook recolhe/expande e salva no navegador", async () => {
    let pref;
    function Sonda() { pref = usePreferenciasMenu(); return null; }
    const div = document.createElement("div");
    const root = createRoot(div);
    await act(async () => { root.render(<Sonda />); });
    expect(pref.recolhido).toBe(false);
    await act(async () => { pref.alternarRecolhido(); });
    expect(pref.recolhido).toBe(true);
    expect(localStorage.getItem(CHAVE_MENU_RECOLHIDO)).toBe("1");
    act(() => root.unmount());
  });
});

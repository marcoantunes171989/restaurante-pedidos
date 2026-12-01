// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import {
  CHAVE_MENU_FIXO, CHAVE_MENU_RECOLHIDO, lerPreferencia, salvarPreferencia, alternarGrupo, abrirGrupoAtivo, usePreferenciasMenu,
} from "./menuLateralPreferencias";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => localStorage.clear());

describe("preferências do menu lateral", () => {
  it("padrão: grupos fixos e menu expandido; lembra o que foi salvo", () => {
    expect(lerPreferencia(CHAVE_MENU_FIXO, true)).toBe(true);
    expect(lerPreferencia(CHAVE_MENU_RECOLHIDO, false)).toBe(false);
    salvarPreferencia(CHAVE_MENU_FIXO, false);
    salvarPreferencia(CHAVE_MENU_RECOLHIDO, true);
    expect(lerPreferencia(CHAVE_MENU_FIXO, true)).toBe(false);
    expect(lerPreferencia(CHAVE_MENU_RECOLHIDO, false)).toBe(true);
  });

  it("fixo: abrir/fechar um grupo não recolhe os outros", () => {
    const todos = new Set(["Visão Geral", "WhatsApp", "Operação"]);
    const r = alternarGrupo(todos, "WhatsApp", true);
    expect([...r]).toEqual(["Visão Geral", "Operação"]);
    expect([...alternarGrupo(r, "WhatsApp", true)].sort()).toEqual(["Operação", "Visão Geral", "WhatsApp"]);
  });

  it("não fixo: acordeão, um grupo por vez", () => {
    expect([...alternarGrupo(new Set(["Visão Geral"]), "Operação", false)]).toEqual(["Operação"]);
    expect([...alternarGrupo(new Set(["Operação"]), "Operação", false)]).toEqual([]);
  });

  it("o grupo da tela atual sempre fica aberto", () => {
    expect([...abrirGrupoAtivo(new Set(["Gestão"]), "Fiscal", true)].sort()).toEqual(["Fiscal", "Gestão"]);
    expect([...abrirGrupoAtivo(new Set(["Gestão"]), "Fiscal", false)]).toEqual(["Fiscal"]);
  });

  it("hook alterna e salva no navegador", async () => {
    let pref;
    function Sonda() { pref = usePreferenciasMenu(); return null; }
    const div = document.createElement("div");
    const root = createRoot(div);
    await act(async () => { root.render(<Sonda />); });
    expect(pref.fixo).toBe(true);
    expect(pref.recolhido).toBe(false);
    await act(async () => { pref.alternarRecolhido(); });
    await act(async () => { pref.alternarFixo(); });
    expect(pref.recolhido).toBe(true);
    expect(pref.fixo).toBe(false);
    expect(localStorage.getItem(CHAVE_MENU_RECOLHIDO)).toBe("1");
    expect(localStorage.getItem(CHAVE_MENU_FIXO)).toBe("0");
    act(() => root.unmount());
  });
});

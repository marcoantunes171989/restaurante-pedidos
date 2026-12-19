// @vitest-environment jsdom
import { afterEach as depoisDeCada, describe as grupo, expect as esperar, it as caso } from "vitest";
import { act as agir } from "react";
import { createRoot as criarRaiz } from "react-dom/client";
import { CHAVE_MENU_RECOLHIDO as CHAVE, lerPreferencia as ler, salvarPreferencia as salvar, usePreferenciasMenu as usarPreferencias } from "./menuLateralPreferencias";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
depoisDeCada(() => localStorage.clear());

grupo("preferências do menu lateral", () => {
  caso("começa aberto e lembra o valor gravado", () => {
    esperar(ler(CHAVE, false)).toBe(false);
    salvar(CHAVE, true);
    esperar(ler(CHAVE, false)).toBe(true);
  });

  caso("o hook alterna recolhido/expandido e grava no navegador", async () => {
    let preferencias;
    function Observador() { preferencias = usarPreferencias(); return null; }
    const container = document.createElement("div");
    const raiz = criarRaiz(container);
    await agir(async () => { raiz.render(<Observador />); });
    esperar(preferencias.recolhido).toBe(false);
    await agir(async () => { preferencias.alternarRecolhido(); });
    esperar(preferencias.recolhido).toBe(true);
    esperar(localStorage.getItem(CHAVE)).toBe("1");
    agir(() => raiz.unmount());
  });
});

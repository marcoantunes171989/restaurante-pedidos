// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import PdvCancelarConta from "./PdvCancelarConta";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root; let el;
afterEach(() => { act(() => root?.unmount()); el?.remove(); });
const montar = (props) => { el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el); act(() => root.render(<PdvCancelarConta titulo="Balcão · comanda HAM-990001" total={51.3} {...props} />)); };
const botao = (txt) => [...el.querySelectorAll("button")].find((b) => b.textContent.includes(txt));

describe("Cancelar conta — motivo", () => {
  it("só continua depois de escolher o motivo", () => {
    const onContinuar = vi.fn();
    montar({ onContinuar, onFechar: () => {} });
    expect(el.textContent).toContain("HAM-990001");
    expect(botao("Continuar").disabled).toBe(true);
    act(() => botao("Teste").click());
    act(() => botao("Continuar").click());
    expect(onContinuar).toHaveBeenCalledWith("Teste");
  });

  it("motivo 'Outro' exige texto", () => {
    const onContinuar = vi.fn();
    montar({ onContinuar, onFechar: () => {} });
    act(() => botao("Outro").click());
    expect(botao("Continuar").disabled).toBe(true);
    const campo = el.querySelector('[data-testid="motivo-outro"]');
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(campo, "Cliente saiu sem comer");
      campo.dispatchEvent(new Event("input", { bubbles: true }));
    });
    act(() => botao("Continuar").click());
    expect(onContinuar).toHaveBeenCalledWith("Cliente saiu sem comer");
  });

  it("Esc fecha sem cancelar nada", () => {
    const onFechar = vi.fn(); const onContinuar = vi.fn();
    montar({ onContinuar, onFechar });
    act(() => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    expect(onFechar).toHaveBeenCalled();
    expect(onContinuar).not.toHaveBeenCalled();
  });
});

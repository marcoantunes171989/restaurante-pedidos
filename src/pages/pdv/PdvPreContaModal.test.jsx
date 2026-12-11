// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import PdvPreContaModal from "./PdvPreContaModal";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el;
const montar = async (props) => { el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el); await act(async () => root.render(<PdvPreContaModal titulo="Pré-conta" corpoHtml="<p>x</p>" {...props} />)); };
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; });

describe("PdvPreContaModal", () => {
  it("só tem um jeito visível de fechar (X) e o botão Imprimir", async () => {
    await montar({});
    const rotulos = [...el.querySelectorAll("button")].map((b) => b.getAttribute("aria-label") || b.textContent.trim());
    expect(rotulos).toEqual(["Fechar", "Imprimir"]);
  });
  it("Esc fecha e Imprimir chama onImprimir", async () => {
    const onFechar = vi.fn(); const onImprimir = vi.fn();
    await montar({ onFechar, onImprimir });
    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    expect(onFechar).toHaveBeenCalledTimes(1);
    await act(async () => el.querySelector('[data-testid="pre-conta-imprimir"]').click());
    expect(onImprimir).toHaveBeenCalledTimes(1);
  });
});

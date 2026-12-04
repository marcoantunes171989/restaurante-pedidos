// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import PdvRodapeAtalhos from "./PdvRodapeAtalhos";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el;
const montar = async (props) => { el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el); await act(async () => root.render(<PdvRodapeAtalhos {...props} />)); };
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; });
const q = (id) => el.querySelector(`[data-testid="${id}"]`);

describe("PdvRodapeAtalhos", () => {
  it("mostra as 13 teclas fixas (F1..F12 + Esc)", async () => {
    await montar({ onAtalho: vi.fn() });
    ["f1", "f2", "f3", "f4", "f5", "f6", "f7", "f8", "f9", "f10", "f11", "f12", "esc"].forEach((k) => {
      expect(q(`atalho-${k}`)).not.toBeNull();
    });
  });
  it("clicar numa tecla chama onAtalho com o nome dela", async () => {
    const onAtalho = vi.fn();
    await montar({ onAtalho });
    await act(async () => q("atalho-f9").click());
    expect(onAtalho).toHaveBeenCalledWith("F9");
  });
  it("tecla marcada como desabilitada não dispara o clique", async () => {
    const onAtalho = vi.fn();
    await montar({ onAtalho, desabilitadas: { F12: true } });
    expect(q("atalho-f12").disabled).toBe(true);
  });
});

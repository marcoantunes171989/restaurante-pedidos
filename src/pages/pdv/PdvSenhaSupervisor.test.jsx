// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import PdvSenhaSupervisor from "./PdvSenhaSupervisor";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el;
const montar = async (props) => { el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el); await act(async () => root.render(<PdvSenhaSupervisor onFechar={() => {}} {...props} />)); };
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; });
const q = (id) => el.querySelector(`[data-testid="${id}"]`);
const digitarPin = async (v) => {
  const input = el.querySelector('input[aria-label="PIN do supervisor"]');
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, v);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

describe("PdvSenhaSupervisor", () => {
  it("confirmar fica desabilitado com PIN curto; habilita com 4-8 dígitos", async () => {
    await montar({});
    expect(q("senha-supervisor-confirmar").disabled).toBe(true);
    await digitarPin("123");
    expect(q("senha-supervisor-confirmar").disabled).toBe(true);
    await digitarPin("1234");
    expect(q("senha-supervisor-confirmar").disabled).toBe(false);
  });

  it("confirmar chama onConfirmar com o PIN digitado", async () => {
    const onConfirmar = vi.fn();
    await montar({ onConfirmar });
    await digitarPin("5678");
    await act(async () => q("senha-supervisor-confirmar").click());
    expect(onConfirmar).toHaveBeenCalledWith("5678");
  });

  it("mostra o erro recebido por prop", async () => {
    await montar({ erro: "PIN incorreto." });
    expect(q("senha-supervisor-erro").textContent).toContain("PIN incorreto.");
  });

  it("processando desabilita o botão mesmo com PIN válido", async () => {
    await montar({ processando: true });
    await digitarPin("1234");
    expect(q("senha-supervisor-confirmar").disabled).toBe(true);
  });
});

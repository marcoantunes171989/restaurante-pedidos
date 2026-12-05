// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import PdvReceberPagamento from "./PdvReceberPagamento";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el;
const montar = async (props) => {
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(<PdvReceberPagamento totalCobrar={50} onVoltar={() => {}} {...props} />));
};
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; });

describe("PdvReceberPagamento", () => {
  it("Esc chama onVoltar (mesmo botão/atalho do \"← Voltar\")", async () => {
    const onVoltar = vi.fn();
    await montar({ onVoltar });
    await act(async () => {
      el.querySelector('[data-testid="receber-pagamento-valor"]')
        .dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(onVoltar).toHaveBeenCalledTimes(1);
  });

  it("outras teclas não chamam onVoltar", async () => {
    const onVoltar = vi.fn();
    await montar({ onVoltar });
    await act(async () => {
      el.querySelector('[data-testid="receber-pagamento-valor"]')
        .dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(onVoltar).not.toHaveBeenCalled();
  });

  it("o botão \"← Voltar\" também chama onVoltar", async () => {
    const onVoltar = vi.fn();
    await montar({ onVoltar });
    await act(async () => { el.querySelector('[data-testid="receber-pagamento-voltar"]').click(); });
    expect(onVoltar).toHaveBeenCalledTimes(1);
  });

  it("não foca o campo de valor sozinho ao abrir — senão 1–9 (escolher forma pela posição, seção 4.2) " +
     "cairia digitando no valor em vez de selecionar a forma", async () => {
    await montar({});
    expect(document.activeElement).not.toBe(el.querySelector('[data-testid="receber-pagamento-valor"]'));
  });
});

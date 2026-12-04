// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import PdvLinhaMensagens from "./PdvLinhaMensagens";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el;
const montar = async (props) => { el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el); await act(async () => root.render(<PdvLinhaMensagens {...props} />)); };
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; });
const q = (id) => el.querySelector(`[data-testid="${id}"]`);
const qAll = (id) => el.querySelectorAll(`[data-testid="${id}"]`);

describe("PdvLinhaMensagens", () => {
  it("mostra a frase do passo atual", async () => {
    await montar({ frase: { negrito: "Receba R$ 25,00.", texto: "Escolha a forma de pagamento." } });
    expect(q("linha-mensagens-frase").textContent).toContain("Receba R$ 25,00.");
    expect(q("linha-mensagens-frase").textContent).toContain("Escolha a forma de pagamento.");
  });
  it("mostra cada alerta recebido", async () => {
    await montar({ frase: null, alertas: ["NFC-e em contingência", "2 vendas sem nota"] });
    expect(qAll("linha-mensagens-alerta").length).toBe(2);
  });
  it("alertas vazios/falsy não quebram nem renderizam nada", async () => {
    await montar({ frase: null, alertas: [null, "", undefined] });
    expect(qAll("linha-mensagens-alerta").length).toBe(0);
  });
});

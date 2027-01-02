// @vitest-environment jsdom
// Edição da regra fiscal da loja: o código do benefício (cBenef) pode ser informado e é salvo.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { EditarLojaRegraModal } from "./RegraModais.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el;
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; });

it("salva o cBenef digitado, em maiúsculas", async () => {
  const salvar = vi.fn().mockResolvedValue(true), onFechar = vi.fn();
  el = document.body.appendChild(document.createElement("div"));
  root = createRoot(el);
  await act(async () => root.render(<EditarLojaRegraModal imp={{ id: 5, regraNome: "Refeição", cstIcms: "90", beneficioCbenef: null }} api={{ salvar }} onFechar={onFechar} />));
  const campo = document.getElementById("regra-modais-cbenef");
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(campo, "sp040100");
    campo.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => [...document.querySelectorAll("button")].find((b) => b.textContent.includes("Salvar configuração")).click());
  expect(salvar).toHaveBeenCalledWith(5, expect.objectContaining({ beneficioCbenef: "SP040100", cstIcms: "90" }));
  expect(onFechar).toHaveBeenCalled();
});

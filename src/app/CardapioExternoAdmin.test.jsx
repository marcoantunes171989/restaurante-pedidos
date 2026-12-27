// @vitest-environment jsdom
// Cardápio externo (admin): o telefone da loja aceita só números, até 11 dígitos.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { CardapioExternoAdmin } from "./CardapioExternoAdmin.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el;
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; });

it("telefone da loja: descarta letras e símbolos e grava só os números", async () => {
  const salvarConfigExterno = vi.fn(async () => {});
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(<CardapioExternoAdmin lojaInfo={{ id: 9, prefixo: "HAM", modoUso: "ambos" }} salvarConfigExterno={salvarConfigExterno} />));
  const botao = (t) => [...el.querySelectorAll("button")].find((b) => b.textContent.trim() === t);
  await act(async () => botao("Entrega").click());
  const campo = el.querySelector("#cardapio-externo-telefone-da-loja");
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(campo, "(18) 99999-0001 Dona D ramal 77");
    campo.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(el.querySelector("#cardapio-externo-telefone-da-loja").value).toBe("18999990001");
  await act(async () => botao("Salvar configurações").click());
  expect(JSON.stringify(salvarConfigExterno.mock.calls[0])).toContain('"telefoneLoja":"18999990001"');
});

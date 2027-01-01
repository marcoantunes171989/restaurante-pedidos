// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { canaisOcultos, paginar, semFoto, situacaoEstoque } from "../../../lib/listaProdutos.js";
import InputAoSair from "./InputAoSair.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el;
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; });

it("campo de grupo grava só ao terminar, não a cada tecla", async () => {
  const gravar = vi.fn();
  el = document.body.appendChild(document.createElement("div")); root = createRoot(el);
  await act(async () => root.render(<InputAoSair valor="Tamanho" onConfirmar={gravar} />));
  const input = el.querySelector("input");
  await act(async () => { input.focus(); });
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, "Tamanho do copo"); input.dispatchEvent(new Event("input", { bubbles: true })); });
  expect(gravar).not.toHaveBeenCalled();
  await act(async () => { input.blur(); });
  expect(gravar.mock.calls).toEqual([["Tamanho do copo"]]);
});

it("regras do produto: estoque só de quem controla, foto padrão não conta, canais ocultos e paginação", () => {
  expect(situacaoEstoque({ estoque: 0 })).toBeNull();
  expect(situacaoEstoque({ controlaEstoque: true, estoque: 0 })).toEqual({ texto: "Estoque 0", baixo: true });
  expect([semFoto({ imageUrl: "padrao.png" }, "padrao.png"), semFoto({ imageUrl: "x.png" }, "padrao.png")]).toEqual([true, false]);
  expect(canaisOcultos({ visivelQr: false })).toEqual(["QR"]);
  expect(paginar([1, 2, 3], 9, 2)).toEqual({ itens: [3], atual: 2, total: 2 });
});

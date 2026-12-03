// @vitest-environment jsdom
// Bug relatado: cadastrar impressora "não aceitava" algumas descrições — era o campo Observação
// cortando o texto em 160 caracteres, no meio da frase, sem nenhum aviso. Corrigido para 300 com
// contador visível.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import SetorImpressorasAdmin from "./SetorImpressorasAdmin.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el;
afterEach(() => { if (root) act(() => root.unmount()); el?.remove(); root = el = null; });
const digitar = (textarea, v) => act(() => {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(textarea, v);
  textarea.dispatchEvent(new Event("input", { bubbles: true }));
});

function montar() {
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  act(() => root.render(<SetorImpressorasAdmin impressoras={[]} lojaInfo={{ id: 9 }} />));
}

describe("Setor Impressoras: observação não corta mais em silêncio", () => {
  it("campo aceita bem mais que 160 caracteres e mostra o limite de verdade (300)", () => {
    montar();
    act(() => { [...el.querySelectorAll("button")].find((b) => (b.textContent || "").trim() === "Cadastrar impressora").click(); });
    const textarea = el.querySelector("textarea");
    expect(textarea.maxLength).toBe(300);
    const longa = "x".repeat(200);
    digitar(textarea, longa);
    expect(textarea.value).toHaveLength(200); // antes parava em 160
    expect(el.textContent).toContain("200/300");
  });
  it("avisa quando realmente chega no limite", () => {
    montar();
    act(() => { [...el.querySelectorAll("button")].find((b) => (b.textContent || "").trim() === "Cadastrar impressora").click(); });
    const textarea = el.querySelector("textarea");
    digitar(textarea, "x".repeat(300));
    expect(el.textContent).toContain("300/300");
    expect(el.textContent).toContain("limite atingido");
  });
});

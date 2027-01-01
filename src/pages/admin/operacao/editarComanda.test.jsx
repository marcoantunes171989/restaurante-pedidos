// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

// O QR em si não importa aqui (a lib gera imagem em canvas).
vi.mock("../../../lib/supabase", () => ({ supabase: {} }));
vi.mock("qrcode", () => ({ default: { toDataURL: async () => "data:image/png;base64,x" } }));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let raiz, el;
afterEach(() => { act(() => raiz?.unmount()); el?.remove(); raiz = el = null; });

const CADASTRO = [{ codigo: "HAM-000012" }, { codigo: "HAM-000013" }, { codigo: "HAM-000002" }];

async function montar(onSalvar = vi.fn()) {
  const { EditarComanda } = await import("./ComandasQr.jsx");
  el = document.createElement("div"); document.body.appendChild(el);
  raiz = createRoot(el);
  await act(async () => raiz.render(<EditarComanda comanda={CADASTRO[0]} prefixoLoja="HAM" comandas={CADASTRO} salvar={onSalvar} fechar={() => {}} />));
  return { onSalvar };
}
async function digitar(valor) {
  const campo = el.querySelector("input");
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(campo, valor);
    campo.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const salvar = () => [...el.querySelectorAll("button")].find((b) => /^Salvar$/.test(b.textContent));

describe("Editar código da comanda", () => {
  it("o mesmo número com outros zeros não é mudança (salvar fica desabilitado)", async () => {
    await montar();
    for (const v of ["HAM-12", "HAM-0012", "12"]) {
      await digitar(v);
      expect(salvar().disabled).toBe(true);
    }
  });

  it("número de outra comanda existente avisa e bloqueia antes de salvar", async () => {
    await montar();
    await digitar("HAM-13");
    expect(el.querySelector("[role=alert]").textContent).toMatch(/Já existe a comanda HAM-000013/);
    expect(salvar().disabled).toBe(true);
    await digitar("2");
    expect(el.querySelector("[role=alert]").textContent).toMatch(/HAM-000002/);
    expect(salvar().disabled).toBe(true);
  });

  it("número livre salva no padrão de 6 dígitos; 5 dígitos e lixo ficam bloqueados com a regra explicada", async () => {
    const { onSalvar } = await montar();
    await digitar("HAM-77");
    expect(el.querySelector("[role=alert]")).toBeNull();
    expect(salvar().disabled).toBe(false);
    await act(async () => salvar().click());
    expect(onSalvar).toHaveBeenCalledWith("HAM-000077");
    await digitar("12345");
    expect(salvar().disabled).toBe(true);
    expect(el.textContent).toMatch(/de 1 a 9999/);
    expect(el.textContent).not.toMatch(/NNNNNN/);
    await digitar("XX");
    expect(salvar().disabled).toBe(true);
  });
});

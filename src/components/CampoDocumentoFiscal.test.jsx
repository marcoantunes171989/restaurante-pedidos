// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import CampoDocumentoFiscal from "./CampoDocumentoFiscal";

let root, el;
function montar(props = {}) {
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  act(() => { root.render(<CampoDocumentoFiscal id="doc" testId="campo-doc" label="CPF/CNPJ" {...props} />); });
}
afterEach(() => { if (root) act(() => root.unmount()); el?.remove(); root = el = null; });
const q = (id) => el.querySelector(`[data-testid="${id}"]`);
const digitar = (valor) => {
  const input = q("campo-doc");
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, valor);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

describe("CampoDocumentoFiscal — máscara automática e validação (pedido do usuário, 06/12/2026)", () => {
  it("mostra o valor já formatado como CPF conforme digita", () => {
    montar({ value: "52998224725" });
    expect(q("campo-doc").value).toBe("529.982.247-25");
  });

  it("mostra o valor já formatado como CNPJ conforme digita", () => {
    montar({ value: "11222333000181" });
    expect(q("campo-doc").value).toBe("11.222.333/0001-81");
  });

  it("onChange devolve o valor CANÔNICO (sem máscara), não o formatado", () => {
    const onChange = vi.fn();
    montar({ value: "", onChange });
    digitar("529.982.247-25");
    expect(onChange).toHaveBeenCalledWith("52998224725");
  });

  it("CPF válido mostra aviso de sucesso discreto", () => {
    montar({ value: "52998224725" });
    expect(el.textContent).toContain("✓");
    expect(el.textContent).toContain("CPF válido");
    expect(q("campo-doc").getAttribute("aria-invalid")).toBeFalsy();
  });

  it("CPF com dígito verificador errado mostra aviso de erro, não de sucesso", () => {
    montar({ value: "52998224700" });
    expect(el.textContent).toContain("✕");
    expect(el.textContent).toContain("CPF inválido");
    expect(q("campo-doc").getAttribute("aria-invalid")).toBe("true");
  });

  it("CNPJ válido (numérico) mostra aviso de sucesso", () => {
    montar({ value: "11222333000181" });
    expect(el.textContent).toContain("✓");
    expect(el.textContent).toContain("CNPJ válido");
  });

  it("vazio não mostra nenhum aviso (campo opcional, nada digitado ainda)", () => {
    montar({ value: "" });
    expect(el.textContent).not.toContain("✓");
    expect(el.textContent).not.toContain("✕");
  });

  it("sem a prop label, não envolve o input num <label> (uso em grid com aria-label próprio)", () => {
    montar({ label: undefined, "aria-label": "CNPJ do marketplace" });
    expect(el.querySelector("label")).toBeFalsy();
    expect(q("campo-doc").getAttribute("aria-label")).toBe("CNPJ do marketplace");
  });

  it("mostrarValido=false esconde o aviso de sucesso (só mostra erro)", () => {
    montar({ value: "52998224725", mostrarValido: false });
    expect(el.textContent).not.toContain("✓");
  });
});

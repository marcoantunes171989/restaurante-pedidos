// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { identificarEmpresaLogin } from "../lib/supabase";
import LoginEmpresaStep from "./LoginEmpresaStep";

vi.mock("../lib/supabase", () => ({ identificarEmpresaLogin: vi.fn() }));

let root, el;
function montar(props = {}) {
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  act(() => { root.render(<LoginEmpresaStep onIdentificada={vi.fn()} {...props} />); });
}
afterEach(() => { if (root) act(() => root.unmount()); el?.remove(); root = el = null; vi.clearAllMocks(); });

const campo = () => el.querySelector('[data-testid="login-empresa-documento"]');
const botao = () => [...el.querySelectorAll("button")].find((b) => b.type === "submit");
const digitar = (valor) => {
  const input = campo();
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, valor);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const submeter = async () => { await act(async () => { el.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); }); };

describe("LoginEmpresaStep — identificar a empresa antes do login (pedido do usuário, 06/12/2026)", () => {
  it("Continuar sem CNPJ completo explica o que falta e não consulta", async () => {
    montar();
    expect(botao().disabled).toBe(false);
    await submeter();
    expect(el.textContent).toContain("Digite o CNPJ completo");
    expect(identificarEmpresaLogin).not.toHaveBeenCalled();
  });

  it("CNPJ com dígito inválido avisa e não consulta", async () => {
    montar();
    digitar("11111111111111");
    await submeter();
    expect(el.textContent).toContain("CNPJ inválido");
    expect(identificarEmpresaLogin).not.toHaveBeenCalled();
  });

  it("sucesso: chama onIdentificada com a empresa (documento canônico)", async () => {
    identificarEmpresaLogin.mockResolvedValue({ ok: true, empresa: { id: 9, nome: "Burger Station", prefixo: "HAM", logoUrl: null, ativo: true, licencaBloqueada: false } });
    const onIdentificada = vi.fn();
    montar({ onIdentificada });
    digitar("11222333000181");
    await submeter();
    expect(identificarEmpresaLogin).toHaveBeenCalledWith("11222333000181");
    expect(onIdentificada).toHaveBeenCalledWith({ id: 9, nome: "Burger Station", prefixo: "HAM", logoUrl: null, ativo: true, licencaBloqueada: false, documento: "11222333000181" }, { lembrar: true });
  });

  it("empresa não encontrada: mostra o aviso e não chama onIdentificada", async () => {
    identificarEmpresaLogin.mockResolvedValue({ ok: false, error: "NAO_ENCONTRADA" });
    const onIdentificada = vi.fn();
    montar({ onIdentificada });
    digitar("11222333000181");
    await submeter();
    expect(el.textContent).toContain("Não encontramos uma empresa com este CNPJ");
    expect(onIdentificada).not.toHaveBeenCalled();
  });

  it("empresa inativa: mostra aviso específico e não avança", async () => {
    identificarEmpresaLogin.mockResolvedValue({ ok: true, empresa: { id: 2, nome: "Sushi House", ativo: false, licencaBloqueada: false } });
    const onIdentificada = vi.fn();
    montar({ onIdentificada });
    digitar("46790979000140");
    await submeter();
    expect(el.textContent).toContain("inativa");
    expect(onIdentificada).not.toHaveBeenCalled();
  });

  it("licença suspensa: mostra aviso específico e não avança", async () => {
    identificarEmpresaLogin.mockResolvedValue({ ok: true, empresa: { id: 2, nome: "Sushi House", ativo: true, licencaBloqueada: true } });
    const onIdentificada = vi.fn();
    montar({ onIdentificada });
    digitar("46790979000140");
    await submeter();
    expect(el.textContent).toContain("licença");
    expect(onIdentificada).not.toHaveBeenCalled();
  });

  it("só CNPJ: sem seletor de CPF", () => {
    montar();
    expect(el.querySelector('[role="radio"]')).toBeNull();
    expect(el.querySelector('label[for="login-empresa-documento"]').textContent).toBe("CNPJ");
    expect(campo().placeholder).toBe("00.000.000/0000-00");
  });

  it("desmarcar 'Lembrar esta empresa' é repassado para quem salva", async () => {
    identificarEmpresaLogin.mockResolvedValue({ ok: true, empresa: { id: 9, nome: "Burger Station", prefixo: "HAM", logoUrl: null, ativo: true, licencaBloqueada: false } });
    const onIdentificada = vi.fn();
    montar({ onIdentificada });
    const lembrar = el.querySelector('input[type="checkbox"]');
    expect(lembrar.checked).toBe(true);
    act(() => { lembrar.click(); });
    digitar("11222333000181");
    await submeter();
    expect(onIdentificada.mock.calls[0][1]).toEqual({ lembrar: false });
  });

  it("nenhum erro aparece antes de interagir", () => {
    montar();
    expect(el.querySelector('[id$="-erro"]')).toBeNull();
    expect(campo().getAttribute("aria-invalid")).toBe("false");
  });
});

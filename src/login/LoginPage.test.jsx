// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { salvarEmpresaLembrada } from "../lib/lembrarEmpresaLogin";
import LoginPage from "./LoginPage";

vi.mock("../lib/supabase", () => ({
  identificarEmpresaLogin: vi.fn(),
  loginPorQrLiberado: vi.fn(async () => false),
  logoutSupabaseAuth: vi.fn(),
}));
vi.mock("../lib/authMode", () => ({ usandoSupabaseAuth: () => false }));
vi.mock("../components/QRScanner", () => ({ QRScannerModal: () => null }));
vi.mock("../components/TelaManutencao", () => ({ AvisoManutencaoLogin: () => null }));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root, el;
afterEach(() => { if (root) act(() => root.unmount()); el?.remove(); root = el = null; localStorage.clear(); });

describe("LoginPage — trocar de empresa", () => {
  it("volta para o CNPJ mesmo com o aviso de senha errada na tela", async () => {
    salvarEmpresaLembrada({ id: 1, nome: "Lanchonete Exemplo", documento: "11222333000181" });
    el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
    const message = { type: "error", text: "Usuário ou senha inválidos." };
    await act(async () => {
      root.render(<LoginPage loginForm={{ usuario: "", password: "", empresaId: 1 }} setLoginForm={vi.fn()} login={vi.fn()} message={message} />);
    });
    expect(el.textContent).toContain("Lanchonete Exemplo");
    expect(el.textContent).toContain(message.text);

    await act(async () => { el.querySelector('[aria-label="Trocar empresa"]').click(); });

    expect(el.querySelector("#login-empresa-documento")).not.toBeNull();
    expect(el.textContent).not.toContain(message.text);
  });
});

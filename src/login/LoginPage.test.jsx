// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { salvarEmpresaLembrada } from "../lib/lembrarEmpresaLogin";
import { loginPorQrLiberado } from "../lib/supabase";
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
afterEach(() => { if (root) act(() => root.unmount()); el?.remove(); root = el = null; localStorage.clear(); vi.useRealTimers(); vi.mocked(loginPorQrLiberado).mockReset(); vi.mocked(loginPorQrLiberado).mockResolvedValue(false); });

async function abrirComEmpresa() {
  salvarEmpresaLembrada({ id: 1, nome: "Lanchonete Exemplo", documento: "11222333000181" });
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => { root.render(<LoginPage loginForm={{ usuario: "", password: "", empresaId: 1 }} setLoginForm={vi.fn()} login={vi.fn()} />); });
}
const avancar = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const botaoTrocar = () => [...el.querySelectorAll("button")].find((b) => b.textContent === "Trocar empresa");
const temBotaoQr = () => el.textContent.includes("Entrar com QR Code");

describe("LoginPage — consulta do QR Code que falha", () => {
  it("pergunta de novo uma vez e mostra o botão quando vem Sim", async () => {
    vi.useFakeTimers();
    vi.mocked(loginPorQrLiberado).mockResolvedValueOnce(null).mockResolvedValue(true);
    await abrirComEmpresa();
    expect(temBotaoQr()).toBe(false);
    await avancar(3000);
    expect(temBotaoQr()).toBe(true);
    expect(loginPorQrLiberado).toHaveBeenCalledTimes(2);
  });

  it("para na segunda falha", async () => {
    vi.useFakeTimers();
    vi.mocked(loginPorQrLiberado).mockResolvedValue(null);
    await abrirComEmpresa();
    await avancar(60_000);
    expect(loginPorQrLiberado).toHaveBeenCalledTimes(2);
    expect(temBotaoQr()).toBe(false);
  });

  it("trocar de empresa cancela a nova tentativa", async () => {
    vi.useFakeTimers();
    vi.mocked(loginPorQrLiberado).mockResolvedValue(null);
    await abrirComEmpresa();
    await act(async () => { botaoTrocar().click(); });
    await avancar(60_000);
    expect(loginPorQrLiberado).toHaveBeenCalledTimes(1);
  });
});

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

    await act(async () => { botaoTrocar().click(); });

    expect(el.querySelector("#login-empresa-documento")).not.toBeNull();
    expect(el.textContent).not.toContain(message.text);
  });
});

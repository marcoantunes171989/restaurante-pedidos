// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CHAVE_LOGIN_RECENTE, EVENTO_LOGIN_RECENTE } from "../lib/appSessaoLogin";
import BiometriaEnrollDialog from "./BiometriaEnrollDialog";
import { mensagemErroCadastroBiometria } from "../lib/biometriaLogin";

vi.mock("../lib/biometriaLogin", async (original) => ({
  ...(await original()),
  biometriaDisponivel: vi.fn(async () => true),
}));
const plataforma = vi.hoisted(() => ({ so: "android", navegador: "chrome" }));
vi.mock("../lib/pwaDetection", () => ({ detectarPlataforma: () => plataforma, ehStandalone: () => false }));

let root, el;
afterEach(() => { act(() => root.unmount()); el.remove(); localStorage.clear(); sessionStorage.clear(); });

describe("BiometriaEnrollDialog — convite depois do login", () => {
  it("aparece quando o login é marcado DEPOIS de o diálogo já estar montado", async () => {
    localStorage.setItem("pedido-prime:lembrar-login", JSON.stringify({ usuario: "caixa", password: "teste-123" }));
    el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
    await act(async () => { root.render(<BiometriaEnrollDialog />); });
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    await act(async () => {
      sessionStorage.setItem(CHAVE_LOGIN_RECENTE, "1");
      window.dispatchEvent(new Event(EVENTO_LOGIN_RECENTE));
    });
    expect(document.querySelector('[role="dialog"]').textContent).toContain("Entrar com biometria");
  });
});

describe("mensagem de falha do cadastro", () => {
  it("no iPhone diz o que conferir", () => {
    plataforma.so = "ios";
    const texto = mensagemErroCadastroBiometria({ name: "NotAllowedError" });
    plataforma.so = "android";
    expect(texto).toContain("Safari");
    expect(texto).toContain("código: NotAllowedError");
  });
  it("diz o motivo e mostra o código", () => {
    expect(mensagemErroCadastroBiometria({ name: "NotAllowedError" })).toContain("cancelada");
    expect(mensagemErroCadastroBiometria({ name: "NotReadableError" })).toContain("(código: NotReadableError");
    expect(mensagemErroCadastroBiometria({ name: "NotAllowedError", segundos: 4, message: "Negado. See: https://x" }))
      .toContain("código: NotAllowedError · 4s · android/chrome · Negado)");
    expect(mensagemErroCadastroBiometria(null)).toContain("(código: Desconhecido");
  });
});

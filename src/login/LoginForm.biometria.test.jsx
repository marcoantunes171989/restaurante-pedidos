// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { biometriaDisponivel, confirmarBiometria, registrarBiometria } from "../lib/biometriaLogin";
import { detectarPlataforma } from "../lib/pwaDetection";
import LoginForm from "./LoginForm";

vi.mock("../lib/biometriaLogin", async (original) => ({
  ...(await original()),
  biometriaDisponivel: vi.fn(),
  confirmarBiometria: vi.fn(),
  registrarBiometria: vi.fn(),
}));
vi.mock("../lib/pwaDetection", () => ({ detectarPlataforma: vi.fn(), ehStandalone: () => false }));

const CREDENCIAL = "pedido-prime:biometria-credencial";
const LEMBRADO = "pedido-prime:lembrar-login";

let root, el;
function Tela({ login }) {
  const [form, setForm] = useState({ usuario: "", password: "" });
  return <LoginForm loginForm={form} setLoginForm={setForm} login={login} />;
}
async function montar(login = vi.fn()) {
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => { root.render(<Tela login={login} />); });
  return login;
}
const opcao = () => el.querySelector('[data-testid="login-biometria"]');
const tocar = async () => { await act(async () => { opcao().click(); }); };

function cadastrada(usuarioDaCredencial = "caixa") {
  localStorage.setItem(CREDENCIAL, JSON.stringify({ credentialId: "abc", email: usuarioDaCredencial }));
  localStorage.setItem(LEMBRADO, JSON.stringify({ usuario: "caixa", password: "teste-123" }));
}

beforeEach(() => {
  biometriaDisponivel.mockResolvedValue(true);
  detectarPlataforma.mockReturnValue({ so: "android" });
});
afterEach(() => { act(() => root.unmount()); el.remove(); localStorage.clear(); vi.clearAllMocks(); });

describe("LoginForm — opção de biometria", () => {
  it("cadastrada: confirma no aparelho e entra com o login lembrado", async () => {
    cadastrada();
    confirmarBiometria.mockResolvedValue(true);
    const login = await montar();
    expect(opcao().textContent).toContain("Entrar com biometria");
    await tocar();
    expect(login).toHaveBeenCalledWith({ usuario: "caixa", password: "teste-123" });
  });

  it("cancelada ou não reconhecida: avisa e não entra", async () => {
    cadastrada();
    confirmarBiometria.mockResolvedValue(false);
    const login = await montar();
    await tocar();
    expect(el.textContent).toContain("Biometria não confirmada");
    expect(login).not.toHaveBeenCalled();
  });

  const digitar = (id, valor) => act(() => {
    const campo = el.querySelector(id);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(campo, valor);
    campo.dispatchEvent(new Event("input", { bubbles: true }));
  });

  it("Ativar sem usuário e senha: pede os dados e não abre o leitor", async () => {
    await montar();
    await tocar();
    expect(el.textContent).toContain("toque em Ativar biometria");
    expect(registrarBiometria).not.toHaveBeenCalled();
  });

  it("Ativar com os dados: cadastra direto, lembra o login e entra", async () => {
    registrarBiometria.mockResolvedValue("abc");
    const login = await montar();
    digitar("#login-usuario", "caixa");
    digitar("#login-senha", "teste-123");
    await tocar();
    expect(registrarBiometria).toHaveBeenCalledWith("caixa");
    expect(JSON.parse(localStorage.getItem(LEMBRADO))).toEqual({ usuario: "caixa", password: "teste-123" });
    expect(login).toHaveBeenCalledTimes(1);
  });

  it("cadastro recusado: mostra o motivo, não entra nem guarda a senha", async () => {
    registrarBiometria.mockRejectedValue(Object.assign(new Error("x"), { name: "NotAllowedError" }));
    const login = await montar();
    digitar("#login-usuario", "caixa");
    digitar("#login-senha", "teste-123");
    await tocar();
    expect(el.textContent).toContain("(código: NotAllowedError");
    expect(login).not.toHaveBeenCalled();
    expect(localStorage.getItem(LEMBRADO)).toBeNull();
  });

  it("credencial de outro usuário não vale para o login lembrado", async () => {
    cadastrada("garcom");
    await montar();
    expect(opcao().textContent).toContain("Ativar biometria");
  });

  it("computador sem cadastro: não mostra a opção", async () => {
    detectarPlataforma.mockReturnValue({ so: "windows" });
    await montar();
    expect(opcao()).toBeNull();
  });

  it("aparelho sem leitor: não mostra a opção", async () => {
    cadastrada();
    biometriaDisponivel.mockResolvedValue(false);
    await montar();
    expect(opcao()).toBeNull();
  });
});

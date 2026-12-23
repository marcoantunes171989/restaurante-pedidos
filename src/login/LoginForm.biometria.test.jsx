// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { biometriaDisponivel, confirmarBiometria } from "../lib/biometriaLogin";
import { detectarPlataforma } from "../lib/pwaDetection";
import LoginForm from "./LoginForm";

vi.mock("../lib/biometriaLogin", async (original) => ({
  ...(await original()),
  biometriaDisponivel: vi.fn(),
  confirmarBiometria: vi.fn(),
}));
vi.mock("../lib/pwaDetection", () => ({ detectarPlataforma: vi.fn() }));

const CREDENCIAL = "pedido-prime:biometria-credencial";
const LEMBRADO = "pedido-prime:lembrar-login";
const RECUSADA = "pedido-prime:biometria-recusada";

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

  it("sem cadastro no celular: toque em Ativar libera o convite e explica o passo", async () => {
    localStorage.setItem(RECUSADA, "1");
    await montar();
    expect(opcao().textContent).toContain("Ativar biometria");
    await tocar();
    expect(localStorage.getItem(RECUSADA)).toBeNull();
    expect(el.textContent).toContain("toque em Entrar");
    expect(confirmarBiometria).not.toHaveBeenCalled();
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

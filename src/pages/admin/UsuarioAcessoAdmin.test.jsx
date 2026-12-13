// @vitest-environment jsdom
// Página do administrativo "Usuário × Acesso": lista, filtros e a janela de telas e ações.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../components/admin/usuarios/QRLoginCardModal", () => ({
  default: ({ usuario, nomeEmpresa }) => <div data-testid="qr-login">{usuario.name} · {nomeEmpresa}</div>,
}));

import UsuarioAcessoAdmin from "./UsuarioAcessoAdmin";
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const ACESSOS = [
  { id: "cashier", label: "Caixa", desc: "Fechar contas", active: true },
  { id: "kitchen", label: "Cozinha", desc: "", active: true },
  { id: "admin", label: "Administrativo", desc: "", active: false },
];
const USERS = [
  { id: 1, name: "Carla", usuario: "carla", role: "Caixa", lojaId: 9, active: true, accessIds: ["cashier", "admin", "op_salao"] },
  { id: 2, name: "Bruno", usuario: "bruno", role: "", lojaId: 9, active: false, accessIds: [] },
];

let root, el, api;
const montar = async (props = {}) => {
  api = { toggleUserAccess: vi.fn(), definirAcessos: vi.fn(), definirAcoesUsuario: vi.fn() };
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(<UsuarioAcessoAdmin users={USERS} accesses={ACESSOS} lojas={[{ id: 9, nome: "Burger Station" }]} isSuperAdmin {...api} {...props} />));
};
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; document.body.innerHTML = ""; });

const $ = (s) => document.querySelector(s);
const linhas = () => [...document.querySelectorAll('[data-testid="vinculo-linha"]')].map((l) => l.textContent);
const botao = (t) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === t || b.getAttribute("aria-label") === t);
const clicar = async (b) => act(async () => { b.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
const abrir = async (nome) => clicar([...document.querySelectorAll('[data-testid="vinculo-linha"] button')].find((b) => b.textContent.includes(nome)));

describe("UsuarioAcessoAdmin — Usuário × Acesso (admin)", () => {
  it("conta só as telas ativas e avisa das inativas", async () => {
    await montar();
    expect(linhas()[0]).toContain("1/2 telas");
    expect(linhas()[0]).toContain("+ 1 inativa");
    expect(linhas()[1]).toContain("0/2 telas");
  });

  it("filtra quem tem e quem não tem acesso", async () => {
    await montar();
    await clicar(botao("Sem acesso (1)"));
    expect(linhas()).toHaveLength(1);
    expect(linhas()[0]).toContain("Bruno");
  });

  it("liga uma tela e mostra a inativa que o usuário ainda tem, para poder tirar", async () => {
    await montar();
    await abrir("Carla");
    expect($('[data-testid="acessos-contagem"]').textContent).toBe("1 de 2");
    await clicar(botao("Liberar Cozinha"));
    expect(api.toggleUserAccess).toHaveBeenCalledWith(1, "kitchen");
    expect($('[data-testid="acessos-inativos"]').textContent).toContain("Administrativo");
    await clicar(botao("Tirar Administrativo"));
    expect(api.toggleUserAccess).toHaveBeenLastCalledWith(1, "admin");
  });

  it("Liberar todas acrescenta sem tirar as inativas nem os acessos de operação; Bloquear todas tira tudo", async () => {
    await montar();
    await abrir("Carla");
    await clicar(botao("Liberar todas"));
    expect(api.definirAcessos).toHaveBeenCalledWith(1, ["cashier", "admin", "op_salao", "kitchen"]);
    await clicar(botao("Bloquear todas"));
    expect(api.definirAcessos).toHaveBeenLastCalledWith(1, []);
  });

  it("escolhe as ações de uma tela liberada e restaura o padrão", async () => {
    await montar();
    await abrir("Carla");
    await clicar(botao("Ações de Caixa"));
    await clicar(botao("Excluir"));
    expect(api.definirAcoesUsuario).toHaveBeenCalledTimes(1);
    expect(api.definirAcoesUsuario).toHaveBeenCalledWith(1, { cashier: ["ver", "incluir", "alterar", "inativar", "exportar"] });
    await clicar(botao("Restaurar padrão"));
    expect(api.definirAcoesUsuario).toHaveBeenLastCalledWith(1, {});
  });

  it("abre o QR de login do usuário e Concluir fecha a janela", async () => {
    await montar();
    await abrir("Carla");
    await clicar(botao("QR de login"));
    expect($('[data-testid="qr-login"]').textContent).toBe("Carla · Burger Station");
    await clicar(botao("Concluir"));
    expect($('[data-testid="acessos-contagem"]')).toBeNull();
  });
});

// @vitest-environment jsdom
// Página do administrativo "Usuários": lista, filtros, situação, edição e exclusão com confirmação.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../components/admin/usuarios/UsuarioFormModal", () => ({
  default: ({ modo, usuario, onSalvar, onFechar }) => (
    <div data-testid="form-usuario" data-modo={modo}>
      {usuario?.name}
      <button type="button" onClick={() => onSalvar({ nome: "Salvo" })}>Salvar form</button>
      <button type="button" onClick={onFechar}>Fechar form</button>
    </div>
  ),
}));

import UsuariosAdmin from "./UsuariosAdmin";
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const USERS = [
  { id: 1, name: "Administrador Geral", usuario: "admin", role: "Gestor", lojaId: null, superAdmin: true, active: true, accessIds: ["a", "b"] },
  { id: 2, name: "Carla Souza", usuario: "carla", role: "Caixa", lojaId: 9, active: true, accessIds: ["a"] },
  { id: 3, name: "Bruno", usuario: "bruno", role: "", lojaId: 10, active: false, accessIds: [] },
];
const LOJAS = [{ id: 9, nome: "Burger Station" }, { id: 10, nome: "Pizzaria" }];

let root, el, api;
const montar = async (props = {}) => {
  api = { addUser: vi.fn(), toggleUserStatus: vi.fn(), editarUsuario: vi.fn(), removerUsuario: vi.fn() };
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(<UsuariosAdmin users={USERS} lojas={LOJAS} isSuperAdmin {...api} {...props} />));
};
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; document.body.innerHTML = ""; });

const $ = (s) => document.querySelector(s);
const linhas = () => [...document.querySelectorAll('[data-testid="usuario-linha"]')].map((l) => l.textContent);
const botao = (t) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === t || b.getAttribute("aria-label") === t);
const clicar = async (b) => act(async () => { b.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
const digitar = async (campo, valor) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(campo, valor);
  campo.dispatchEvent(new Event("input", { bubbles: true }));
});

describe("UsuariosAdmin — Usuários (admin)", () => {
  it("mostra acesso, cargo, empresa e quantidade de acessos; nunca a senha", async () => {
    await montar();
    expect(linhas()).toHaveLength(3);
    expect(linhas()[0]).toContain("ADMIN GERAL");
    expect(linhas()[0]).toContain("@admin · Gestor · Todas as empresas · 2 acessos");
    expect(linhas()[1]).toContain("@carla · Caixa · Burger Station · 1 acesso");
    expect(linhas()[2]).toContain("Sem cargo");
  });

  it("com empresa em foco mostra só os usuários dela", async () => {
    await montar({ lojaInfo: LOJAS[0] });
    expect(linhas()).toHaveLength(1);
    expect(botao("Todos (1)")).toBeTruthy();
  });

  it("filtra por situação e pela busca", async () => {
    await montar();
    await clicar(botao("Inativos (1)"));
    expect(linhas()[0]).toContain("Bruno");
    await clicar(botao("Todos (3)"));
    await digitar($('input[aria-label="Buscar usuário"]'), "burger");
    expect(linhas()).toHaveLength(1);
    await digitar($('input[aria-label="Buscar usuário"]'), "ninguém");
    expect(document.body.textContent).toContain("Nenhum usuário encontrado.");
  });

  it("a chave liga e desliga o usuário", async () => {
    await montar();
    const chave = $('[aria-label="Usuário Bruno ativo"]');
    expect(chave.getAttribute("aria-checked")).toBe("false");
    await clicar(chave);
    expect(api.toggleUserStatus).toHaveBeenCalledWith(3);
  });

  it("cadastra e edita pelo formulário", async () => {
    await montar();
    await clicar(botao("Cadastrar usuário"));
    expect($('[data-testid="form-usuario"]').dataset.modo).toBe("novo");
    await clicar(botao("Salvar form"));
    expect(api.addUser).toHaveBeenCalledWith({ nome: "Salvo" });
    await clicar(botao("Fechar form"));
    await clicar(botao("Editar Carla Souza"));
    expect($('[data-testid="form-usuario"]').textContent).toContain("Carla Souza");
    await clicar(botao("Salvar form"));
    expect(api.editarUsuario).toHaveBeenCalledWith(2, { nome: "Salvo" });
  });

  it("só exclui depois de confirmar, e nunca o administrador geral", async () => {
    await montar();
    expect(botao("Excluir Administrador Geral").disabled).toBe(true);
    await clicar(botao("Excluir Carla Souza"));
    await clicar(botao("Cancelar"));
    expect(api.removerUsuario).not.toHaveBeenCalled();
    await clicar(botao("Excluir Carla Souza"));
    await clicar($('[data-testid="usuario-excluir-confirmar"]'));
    expect(api.removerUsuario).toHaveBeenCalledWith(2);
  });

  it("mostra 20 por página", async () => {
    await montar({ users: Array.from({ length: 23 }, (_, i) => ({ ...USERS[1], id: i + 1, name: `Pessoa ${i + 1}` })) });
    expect(linhas()).toHaveLength(20);
    await clicar(botao("Próxima"));
    expect(linhas()).toHaveLength(3);
    expect($('[data-testid="usuarios-pagina"]').textContent).toBe("Página 2 de 2 · 23 usuários");
  });
});

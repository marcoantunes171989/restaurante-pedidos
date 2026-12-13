// @vitest-environment jsdom
// Página do administrativo "Cargos / Perfis": lista, filtros, cadastro/edição e exclusão.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import CargosAdmin from "./CargosAdmin";
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const CARGOS = [
  { id: 1, nome: "Caixa", descricao: "Recebe pagamentos", active: true },
  { id: 2, nome: "Entregador", descricao: "", active: false },
];

let root, el, api;
const montar = async (props = {}) => {
  api = { addCargo: vi.fn(async () => true), editarCargo: vi.fn(async () => {}), toggleCargo: vi.fn(), removerCargo: vi.fn() };
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(<CargosAdmin cargos={CARGOS} users={[{ id: 7, cargoId: 1 }]} {...api} {...props} />));
};
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; document.body.innerHTML = ""; });

const $ = (s) => document.querySelector(s);
const linhas = () => [...document.querySelectorAll('[data-testid="cargo-linha"]')].map((l) => l.textContent);
const botao = (t) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === t || b.getAttribute("aria-label") === t);
const clicar = async (b) => act(async () => { b.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
const digitar = async (campo, valor) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(campo, valor);
  campo.dispatchEvent(new Event("input", { bubbles: true }));
});

describe("CargosAdmin — Cargos / Perfis (admin)", () => {
  it("mostra descrição e quantos usuários têm cada cargo", async () => {
    await montar();
    expect(linhas()[0]).toContain("Recebe pagamentos");
    expect(linhas()[0]).toContain("1 usuário");
    expect(linhas()[1]).toContain("Sem usuários");
  });

  it("filtra por situação e pela busca", async () => {
    await montar();
    await clicar(botao("Inativos (1)"));
    expect(linhas()).toHaveLength(1);
    await clicar(botao("Todos (2)"));
    await digitar($('input[aria-label="Buscar cargo"]'), "pagamentos");
    expect(linhas()[0]).toContain("Caixa");
    await digitar($('input[aria-label="Buscar cargo"]'), "zzz");
    expect(document.body.textContent).toContain("Nenhum cargo encontrado.");
  });

  it("cadastra e fecha; se não der certo, a janela fica aberta", async () => {
    await montar();
    api.addCargo.mockResolvedValueOnce(undefined);
    await clicar(botao("Cadastrar cargo"));
    const enviar = () => $('form button[type="submit"]');
    expect(enviar().disabled).toBe(true);
    await digitar($('input[name="nome"]'), " Gerente ");
    await clicar(enviar());
    expect($('input[name="nome"]')).not.toBeNull();
    await clicar(enviar());
    expect(api.addCargo).toHaveBeenLastCalledWith({ nome: "Gerente", descricao: "" });
    expect($('input[name="nome"]')).toBeNull();
  });

  it("edita só quando algo mudou", async () => {
    await montar();
    await clicar(botao("Editar Caixa"));
    expect(botao("Salvar alterações").disabled).toBe(true);
    await digitar($('input[name="descricao"]'), "Fecha contas");
    await clicar(botao("Salvar alterações"));
    expect(api.editarCargo).toHaveBeenCalledWith(1, { nome: "Caixa", descricao: "Fecha contas" });
  });

  it("liga e desliga pela chave", async () => {
    await montar();
    await clicar($('[aria-label="Cargo Entregador ativo"]'));
    expect(api.toggleCargo).toHaveBeenCalledWith(2);
  });

  it("cargo em uso não é excluído; o livre pede confirmação", async () => {
    await montar();
    expect(botao("Excluir Caixa").disabled).toBe(true);
    await clicar(botao("Excluir Entregador"));
    await clicar($('[data-testid="cargo-excluir-confirmar"]'));
    expect(api.removerCargo).toHaveBeenCalledWith(2);
  });
});

// @vitest-environment jsdom
// Página do administrativo "Empresas": lista, filtros, inativação com confirmação e cadastro/edição.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../components/admin/loja/LojaCadastroModal", () => ({
  default: ({ mode, loja, onFechar }) => <div data-testid="cadastro-loja" data-modo={mode}>{loja?.nome}<button type="button" onClick={onFechar}>Fechar cadastro</button></div>,
}));

import EmpresasAdmin from "./EmpresasAdmin";
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const LOJAS = [
  { id: 1, nome: "Burger Station", prefixo: "HAM", documento: "11222333000181", modoUso: "ambos" },
  { id: 2, nome: "Pizzaria", prefixo: "PIZ", active: false },
  { id: 3, nome: "Café", prefixo: "CAF", licencaBloqueada: true },
];

let root, el, api;
const montar = async (props = {}) => {
  api = { toggleLoja: vi.fn(), editarLoja: vi.fn(), criarEmpresa: vi.fn() };
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(<EmpresasAdmin lojas={LOJAS} lojaInfo={LOJAS[0]} {...api} {...props} />));
};
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; document.body.innerHTML = ""; });

const $ = (s) => document.querySelector(s);
const linhas = () => [...document.querySelectorAll('[data-testid="empresa-item"]')].map((l) => l.textContent);
const botao = (t) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === t || b.getAttribute("aria-label") === t);
const clicar = async (b) => act(async () => { b.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
const digitar = async (campo, valor) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(campo, valor);
  campo.dispatchEvent(new Event("input", { bubbles: true }));
});

describe("EmpresasAdmin — Empresas (admin)", () => {
  it("mostra documento, prefixo, modo de uso e marca a empresa em foco", async () => {
    await montar();
    expect(linhas()[0]).toContain("ATUAL");
    expect(linhas()[0]).toContain("CNPJ 11.222.333/0001-81");
    expect(linhas()[0]).toContain("Interno e externo");
    expect(linhas()[1]).toContain("Sem CNPJ/CPF");
    expect(linhas()[2]).toContain("Licença suspensa");
  });

  it("filtra por situação e busca por nome, prefixo ou documento", async () => {
    await montar();
    await clicar(botao("Inativas (1)"));
    expect(linhas()).toHaveLength(1);
    await clicar(botao("Licença suspensa (1)"));
    expect(linhas()[0]).toContain("Café");
    await clicar(botao("Todas (3)"));
    await digitar($('input[aria-label="Buscar empresa"]'), "11.222");
    expect(linhas()).toHaveLength(1);
    await digitar($('input[aria-label="Buscar empresa"]'), "piz");
    expect(linhas()[0]).toContain("Pizzaria");
  });

  it("inativar pede confirmação; reativar é direto; a empresa em foco não pode ser inativada", async () => {
    await montar();
    expect($('[aria-label="Empresa Burger Station ativa"]').disabled).toBe(true);
    await clicar($('[aria-label="Empresa Café ativa"]'));
    expect(api.toggleLoja).not.toHaveBeenCalled();
    await clicar($('[data-testid="acesso-confirmar"]'));
    expect(api.toggleLoja).toHaveBeenCalledWith(3);
    await clicar($('[aria-label="Empresa Pizzaria ativa"]'));
    expect(api.toggleLoja).toHaveBeenLastCalledWith(2);
  });

  it("abre o cadastro para criar e para editar", async () => {
    await montar();
    await clicar(botao("Cadastrar empresa"));
    expect($('[data-testid="cadastro-loja"]').dataset.modo).toBe("create");
    await clicar(botao("Fechar cadastro"));
    await clicar(botao("Editar Pizzaria"));
    expect($('[data-testid="cadastro-loja"]').dataset.modo).toBe("edit");
    expect($('[data-testid="cadastro-loja"]').textContent).toContain("Pizzaria");
  });

  it("mostra 20 empresas por página", async () => {
    await montar({ lojas: Array.from({ length: 25 }, (_, i) => ({ id: i + 10, nome: `Loja ${i + 1}`, prefixo: "L" })) });
    expect(linhas()).toHaveLength(20);
    await clicar(botao("Próxima"));
    expect(linhas()).toHaveLength(5);
  });
});

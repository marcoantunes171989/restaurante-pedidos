// @vitest-environment jsdom
// Página do administrativo "Formas de Pagamento": lista, busca, ativar/desativar, cadastrar, editar e excluir.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import PagamentoAdmin from "./PagamentoAdmin";
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root, el;
const FORMAS = [
  { id: 1, nome: "Dinheiro", tipo: "dinheiro", permiteTroco: true, active: false },
  { id: 2, nome: "Cartão de Crédito", tipo: "cartao_credito", permiteTroco: false, active: true },
  { id: 3, nome: "PIX da casa", tipo: "pix", permiteTroco: false, active: true },
];
const montar = async (props = {}) => {
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  const acoes = {
    addFormaPagamento: vi.fn(async () => true), editarFormaPagamento: vi.fn(async () => true),
    toggleFormaPagamento: vi.fn(), removerFormaPagamento: vi.fn(),
  };
  await act(async () => root.render(<PagamentoAdmin formasPagamento={FORMAS} {...acoes} {...props} />));
  return acoes;
};
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; document.body.innerHTML = ""; });

const digitar = async (input, valor) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, valor);
  input.dispatchEvent(new Event("input", { bubbles: true }));
});
const botao = (texto) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim().includes(texto));
const porRotulo = (rotulo) => document.querySelector(`[aria-label="${rotulo}"]`);
const clicar = async (b) => act(async () => { b.dispatchEvent(new MouseEvent("click", { bubbles: true })); });

describe("PagamentoAdmin — Formas de Pagamento (admin)", () => {
  it("lista as formas com o resumo de ativas e inativas", async () => {
    await montar();
    expect(document.querySelectorAll('[data-testid="forma-linha"]')).toHaveLength(3);
    const texto = document.body.textContent;
    expect(texto).toContain("3 formas");
    expect(texto).toContain("2 ativas");
    expect(texto).toContain("1 inativa");
    expect(texto).toContain("permite troco");
  });

  it("a chave Ativa/Inativa reflete o estado e chama toggle", async () => {
    const acoes = await montar();
    expect(porRotulo("Ativar Dinheiro").getAttribute("aria-checked")).toBe("false");
    expect(porRotulo("Desativar PIX da casa").getAttribute("aria-checked")).toBe("true");
    await clicar(porRotulo("Desativar PIX da casa"));
    expect(acoes.toggleFormaPagamento).toHaveBeenCalledWith(3);
  });

  it("a busca filtra por nome ou tipo e avisa quando não acha", async () => {
    await montar();
    const busca = document.querySelector('input[aria-label="Buscar forma de pagamento"]');
    await digitar(busca, "pix");
    expect(document.querySelectorAll('[data-testid="forma-linha"]')).toHaveLength(1);
    await digitar(busca, "xyz");
    expect(document.body.textContent).toContain("Nenhuma forma encontrada.");
  });

  it("cadastra uma forma nova (só habilita com nome) e fecha o modal", async () => {
    const acoes = await montar();
    await clicar(botao("Cadastrar forma"));
    expect(document.body.textContent).toContain("Nova forma de pagamento");
    const salvar = document.querySelector('[data-testid="forma-salvar"]');
    expect(salvar.disabled).toBe(true);
    await digitar(document.querySelector('input[placeholder^="Ex.: Vale"]'), "Vale Refeição");
    expect(salvar.disabled).toBe(false);
    await clicar(salvar);
    expect(acoes.addFormaPagamento).toHaveBeenCalledWith({ nome: "Vale Refeição", tipo: "outro", permiteTroco: false });
    expect(document.body.textContent).not.toContain("Nova forma de pagamento");
  });

  it("dinheiro sempre permite troco ao salvar", async () => {
    const acoes = await montar();
    await clicar(botao("Cadastrar forma"));
    await digitar(document.querySelector('input[placeholder^="Ex.: Vale"]'), "Caixa");
    const tipo = document.querySelector("select");
    await act(async () => { tipo.value = "dinheiro"; tipo.dispatchEvent(new Event("change", { bubbles: true })); });
    await clicar(document.querySelector('[data-testid="forma-salvar"]'));
    expect(acoes.addFormaPagamento).toHaveBeenCalledWith({ nome: "Caixa", tipo: "dinheiro", permiteTroco: true });
  });

  it("editar só habilita Salvar quando algo muda e chama editar com o id", async () => {
    const acoes = await montar();
    await clicar(porRotulo("Editar PIX da casa"));
    expect(document.body.textContent).toContain("Editar forma de pagamento");
    const salvar = document.querySelector('[data-testid="forma-salvar"]');
    expect(salvar.disabled).toBe(true);
    await digitar(document.querySelector('input[placeholder^="Ex.: Vale"]'), "PIX novo");
    expect(salvar.disabled).toBe(false);
    await clicar(salvar);
    expect(acoes.editarFormaPagamento).toHaveBeenCalledWith(3, { nome: "PIX novo", tipo: "pix", permiteTroco: false });
  });

  it("excluir pede confirmação; cancelar não remove, confirmar remove", async () => {
    const acoes = await montar();
    await clicar(porRotulo("Excluir Cartão de Crédito"));
    expect(document.body.textContent).toContain("Excluir forma de pagamento?");
    await clicar(botao("Cancelar"));
    expect(acoes.removerFormaPagamento).not.toHaveBeenCalled();
    await clicar(porRotulo("Excluir Cartão de Crédito"));
    await clicar(document.querySelector('[data-testid="forma-excluir-confirmar"]'));
    expect(acoes.removerFormaPagamento).toHaveBeenCalledWith(2);
  });

  it("sem formas, mostra o estado vazio com o botão de cadastrar", async () => {
    await montar({ formasPagamento: [] });
    expect(document.body.textContent).toContain("Nenhuma forma cadastrada.");
    expect(document.querySelector('input[aria-label="Buscar forma de pagamento"]')).toBeNull();
  });
});

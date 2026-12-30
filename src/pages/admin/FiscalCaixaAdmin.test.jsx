// @vitest-environment jsdom
// Página do administrativo "Fiscal de Caixa": lista de autorizadores, cadastro, edição, teste e exclusão.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  listarAutorizadoresCaixa: vi.fn(),
  salvarAutorizadorCaixa: vi.fn(),
  excluirAutorizadorCaixa: vi.fn(),
  verificarAutorizadorCaixa: vi.fn(),
}));
vi.mock("../../lib/fiscalCaixaApi", () => api);

import FiscalCaixaAdmin from "./FiscalCaixaAdmin";
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const LISTA = [
  { id: 1, lojaId: 9, nome: "Carlos Souza", cargo: "supervisor", ativo: true, temPin: true, temCartao: true, cartaoUltimos4: "4821" },
  { id: 2, lojaId: 9, nome: "Ana Lima", cargo: "operador", ativo: false, temPin: false, temCartao: false },
];

let root, el;
const montar = async (props = {}) => {
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(<FiscalCaixaAdmin lojaInfo={{ id: 9 }} {...props} />));
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
};
beforeEach(() => {
  api.listarAutorizadoresCaixa.mockReset().mockResolvedValue(LISTA);
  api.salvarAutorizadorCaixa.mockReset().mockResolvedValue({});
  api.excluirAutorizadorCaixa.mockReset().mockResolvedValue(undefined);
  api.verificarAutorizadorCaixa.mockReset();
});
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; document.body.innerHTML = ""; });

const digitar = async (input, valor) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, valor);
  input.dispatchEvent(new Event("input", { bubbles: true }));
});
const botao = (texto) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim().includes(texto));
const porRotulo = (rotulo) => document.querySelector(`[aria-label="${rotulo}"]`);
const clicar = async (b) => act(async () => { b.dispatchEvent(new MouseEvent("click", { bubbles: true })); });

describe("FiscalCaixaAdmin — Fiscal de Caixa (admin)", () => {
  it("lista os autorizadores com cargo, credenciais e o resumo", async () => {
    await montar();
    expect(api.listarAutorizadoresCaixa).toHaveBeenCalledWith(9);
    expect(document.querySelectorAll('[data-testid="autorizador-linha"]')).toHaveLength(2);
    const texto = document.body.textContent;
    expect([...document.querySelectorAll('[data-testid="autorizador-linha"]')].map((l) => /(Ativo|Inativo)/.exec(l.textContent)[0])).toEqual(["Ativo", "Inativo"]);
    expect(texto).toContain("Supervisor");
    expect(texto).toContain("PIN definido");
    expect(texto).toContain("•••• 4821");
    expect(texto).toContain("Sem PIN");
    expect(texto).toContain("Sem cartão");
  });

  it("só oferece Testar para quem tem PIN ou cartão", async () => {
    await montar();
    expect(porRotulo("Testar liberação de Carlos Souza")).not.toBeNull();
    expect(porRotulo("Testar liberação de Ana Lima")).toBeNull();
  });

  it("estado vazio mostra a orientação para cadastrar", async () => {
    api.listarAutorizadoresCaixa.mockResolvedValue([]);
    await montar();
    expect(document.body.textContent).toContain("Nenhum autorizador cadastrado ainda.");
  });

  it("mostra erro quando a lista não carrega", async () => {
    api.listarAutorizadoresCaixa.mockRejectedValue(new Error("falhou"));
    await montar();
    expect(document.body.textContent).toContain("Não foi possível carregar os autorizadores de caixa.");
  });

  it("cadastra: só habilita com nome e cargo e envia a loja da empresa logada", async () => {
    await montar();
    await clicar(botao("Novo autorizador"));
    const salvar = document.querySelector('[data-testid="autorizador-salvar"]');
    expect(salvar.disabled).toBe(true);
    await digitar(porRotulo("Nome"), "Paula Reis");
    await clicar(botao("Gerente"));
    await digitar(porRotulo("PIN de liberação"), "1234");
    expect(salvar.disabled).toBe(false);
    await clicar(salvar);
    expect(api.salvarAutorizadorCaixa).toHaveBeenCalledWith(expect.objectContaining({
      lojaId: 9, nome: "Paula Reis", cargo: "gerente", pin: "1234", ativo: true,
    }));
    expect(document.body.textContent).not.toContain("Novo autorizador de caixa");
    expect(api.listarAutorizadoresCaixa).toHaveBeenCalledTimes(2);
  });

  it("PIN com letras é filtrado e PIN curto bloqueia o cadastro", async () => {
    await montar();
    await clicar(botao("Novo autorizador"));
    await digitar(porRotulo("Nome"), "Paula Reis");
    await clicar(botao("Operador"));
    await digitar(porRotulo("PIN de liberação"), "12ab");
    expect(porRotulo("PIN de liberação").value).toBe("12");
    expect(document.querySelector('[data-testid="autorizador-salvar"]').disabled).toBe(true);
  });

  it("editar mostra o status e salva a desativação", async () => {
    await montar();
    await clicar(porRotulo("Editar Carlos Souza"));
    expect(document.body.textContent).toContain("Editar autorizador");
    const chave = porRotulo("Autorizador ativo");
    expect(chave.getAttribute("aria-checked")).toBe("true");
    await clicar(chave);
    await clicar(document.querySelector('[data-testid="autorizador-salvar"]'));
    expect(api.salvarAutorizadorCaixa).toHaveBeenCalledWith(expect.objectContaining({ id: 1, nome: "Carlos Souza", ativo: false }));
  });

  it("falha do servidor ao salvar aparece no modal e o mantém aberto", async () => {
    api.salvarAutorizadorCaixa.mockRejectedValue(new Error("erro qualquer"));
    await montar();
    await clicar(porRotulo("Editar Carlos Souza"));
    await clicar(document.querySelector('[data-testid="autorizador-salvar"]'));
    expect(document.querySelector('[role="alert"]')).not.toBeNull();
    expect(document.body.textContent).toContain("Editar autorizador");
  });

  it("testar liberação com PIN mostra quem foi liberado", async () => {
    api.verificarAutorizadorCaixa.mockResolvedValue({ ok: true, autorizador: { nome: "Carlos Souza", cargo: "supervisor" } });
    await montar();
    await clicar(porRotulo("Testar liberação de Carlos Souza"));
    await digitar(porRotulo("PIN a testar"), "1234");
    await clicar(botao("Verificar"));
    expect(api.verificarAutorizadorCaixa).toHaveBeenCalledWith({ lojaId: 9, credencial: "1234", tipo: "pin" });
    expect(document.body.textContent).toContain("Liberado — Carlos Souza (Supervisor)");
  });

  it("testar liberação com credencial errada avisa que não foi encontrada", async () => {
    api.verificarAutorizadorCaixa.mockResolvedValue({ ok: false });
    await montar();
    await clicar(porRotulo("Testar liberação de Carlos Souza"));
    await digitar(porRotulo("PIN a testar"), "0000");
    await clicar(botao("Verificar"));
    expect(document.body.textContent).toContain("Credencial não encontrada.");
  });

  it("excluir pede confirmação: cancelar não exclui, confirmar exclui e recarrega", async () => {
    await montar();
    await clicar(porRotulo("Excluir Ana Lima"));
    expect(document.body.textContent).toContain("Excluir autorizador?");
    await clicar(botao("Cancelar"));
    expect(api.excluirAutorizadorCaixa).not.toHaveBeenCalled();
    await clicar(porRotulo("Excluir Ana Lima"));
    await clicar(document.querySelector('[data-testid="autorizador-excluir-confirmar"]'));
    expect(api.excluirAutorizadorCaixa).toHaveBeenCalledWith(2);
    expect(api.listarAutorizadoresCaixa).toHaveBeenCalledTimes(2);
  });

  it("super admin vê a lista de todas as empresas e escolhe a empresa no cadastro", async () => {
    await montar({ isSuperAdmin: true, lojas: [{ id: 9, nome: "Burger Station" }, { id: 4, nome: "Pizzaria" }] });
    expect(api.listarAutorizadoresCaixa).toHaveBeenCalledWith(null);
    await clicar(botao("Novo autorizador"));
    await clicar(botao("Pizzaria"));
    await digitar(porRotulo("Nome"), "Rui Alves");
    await clicar(botao("Operador"));
    await clicar(document.querySelector('[data-testid="autorizador-salvar"]'));
    expect(api.salvarAutorizadorCaixa).toHaveBeenCalledWith(expect.objectContaining({ lojaId: 4, nome: "Rui Alves", cargo: "operador" }));
  });
});

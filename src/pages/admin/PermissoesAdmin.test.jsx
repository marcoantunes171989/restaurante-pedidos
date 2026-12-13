// @vitest-environment jsdom
// Página do administrativo "Permissões": lista por tipo, filtros, chave e cadastro.
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import PermissoesAdmin from "./PermissoesAdmin";
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const ACESSOS = [
  { id: "cashier", label: "Caixa", desc: "Fechar contas", type: "Operacional", active: true },
  { id: "users", label: "Usuários", desc: "", type: "Administrativo", active: true },
  { id: "tablet", label: "Tablet", desc: "Pedido na mesa", type: "Operacional", active: false },
];

let root, el, api;
function Tela({ acessos }) {
  const [form, setForm] = useState({ id: "", label: "", desc: "", type: "Operacional" });
  return <PermissoesAdmin accesses={acessos} accessForm={form} setAccessForm={setForm} addAccess={() => api.addAccess(form)} toggleAccessStatus={api.toggle} />;
}
const montar = async (acessos = ACESSOS) => {
  api = { addAccess: vi.fn(async () => true), toggle: vi.fn() };
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(<Tela acessos={acessos} />));
};
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; document.body.innerHTML = ""; });

const $ = (s) => document.querySelector(s);
const linhas = () => [...document.querySelectorAll('[data-testid="permissao-linha"]')].map((l) => l.textContent);
const botao = (t) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === t || b.getAttribute("aria-label") === t);
const clicar = async (b) => act(async () => { b.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
const digitar = async (campo, valor) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(campo, valor);
  campo.dispatchEvent(new Event("input", { bubbles: true }));
});

describe("PermissoesAdmin — Permissões (admin)", () => {
  it("agrupa por tipo e mostra código e descrição", async () => {
    await montar();
    const grupos = [...document.querySelectorAll('[data-testid="permissao-grupo"] h2')].map((h) => h.textContent);
    expect(grupos).toEqual(["Operacional · 2", "Administrativo · 1"]);
    expect(linhas()[0]).toContain("cashier · Fechar contas");
  });

  it("filtra por situação e pela busca", async () => {
    await montar();
    await clicar(botao("Inativas (1)"));
    expect(linhas()).toHaveLength(1);
    await clicar(botao("Todas (3)"));
    await digitar($('input[aria-label="Buscar permissão"]'), "users");
    expect(linhas()[0]).toContain("Usuários");
    await digitar($('input[aria-label="Buscar permissão"]'), "zzz");
    expect(document.body.textContent).toContain("Nenhuma permissão encontrada.");
  });

  it("a chave alterna a permissão", async () => {
    await montar();
    const chave = $('[aria-label="Permissão Tablet ativa"]');
    expect(chave.textContent).toBe("Inativa");
    await clicar(chave);
    expect(api.toggle).toHaveBeenCalledWith("tablet");
  });

  it("cadastra com código e nome; se não der certo, a janela fica aberta", async () => {
    await montar();
    api.addAccess.mockResolvedValueOnce(undefined);
    await clicar(botao("Cadastrar permissão"));
    const enviar = () => $('form button[type="submit"]');
    expect(enviar().disabled).toBe(true);
    await digitar($('input[name="codigo"]'), "relatorios");
    await digitar($('input[name="nome"]'), "Relatórios");
    await clicar(enviar());
    expect($('input[name="codigo"]')).not.toBeNull();
    await clicar(enviar());
    expect(api.addAccess).toHaveBeenLastCalledWith({ id: "relatorios", label: "Relatórios", desc: "", type: "Operacional" });
    expect($('input[name="codigo"]')).toBeNull();
  });
});

// @vitest-environment jsdom
// Página do administrativo "Configurações": abas Geral/Financeiro, parâmetros do caixa e passo a passo do QZ Tray.
// Os parâmetros do caixa (banco) e os atalhos têm testes próprios; aqui eles são trocados por marcadores.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../components/admin/ParametrosCaixa", () => ({
  default: ({ lojaId, semBanco }) => (
    <div data-testid="parametros-caixa" data-loja={String(lojaId)}>{semBanco}</div>
  ),
}));
vi.mock("./AtalhosCaixaAdmin", () => ({
  default: ({ lojaInfo }) => <div data-testid="atalhos-caixa">atalhos {lojaInfo?.nome}</div>,
}));

import ConfiguracoesAdmin from "./ConfiguracoesAdmin";
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root, el;
const montar = async (props = {}) => {
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(<ConfiguracoesAdmin lojaInfo={{ id: 9, nome: "Burger Station" }} currentUser={{ accessIds: ["admin"] }} {...props} />));
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
};
beforeEach(() => localStorage.clear());
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; document.body.innerHTML = ""; });

const aba = (texto) => [...document.querySelectorAll('[role="tab"]')].find((b) => b.textContent.trim() === texto);
const clicar = async (b) => act(async () => { b.dispatchEvent(new MouseEvent("click", { bubbles: true })); });

describe("ConfiguracoesAdmin — Configurações (admin)", () => {
  it("abre na aba Geral com os parâmetros do caixa da empresa", async () => {
    await montar();
    expect(document.body.textContent).toContain("Configurações");
    expect(aba("Geral").getAttribute("aria-selected")).toBe("true");
    expect(aba("Financeiro").getAttribute("aria-selected")).toBe("false");
    expect(document.querySelector('[data-testid="parametros-caixa"]').dataset.loja).toBe("9");
    expect(document.querySelector('[data-testid="atalhos-caixa"]')).toBeNull();
  });

  it("a aba Financeiro mostra os atalhos do caixa e esconde o resto", async () => {
    await montar();
    await clicar(aba("Financeiro"));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(aba("Financeiro").getAttribute("aria-selected")).toBe("true");
    expect(document.querySelector('[data-testid="atalhos-caixa"]').textContent).toContain("Burger Station");
    expect(document.querySelector('[data-testid="parametros-caixa"]')).toBeNull();
    expect(document.querySelector('[data-testid="qz-tray"]')).toBeNull();
  });

  it("o QZ Tray só aparece para administrador", async () => {
    await montar({ currentUser: { accessIds: ["caixa"] } });
    expect(document.querySelector('[data-testid="qz-tray"]')).toBeNull();
    act(() => root.unmount()); el.remove();
    await montar({ currentUser: { superAdmin: true } });
    expect(document.querySelector('[data-testid="qz-tray"]')).not.toBeNull();
  });

  it("o QZ Tray tem os cinco passos, com o primeiro aberto e os demais recolhidos", async () => {
    await montar();
    const passos = [1, 2, 3, 4, 5].map((n) => document.querySelector(`[data-testid="qz-passo-${n}"]`));
    expect(passos.every(Boolean)).toBe(true);
    expect(passos[0].open).toBe(true);
    expect(passos.slice(1).every((p) => !p.open)).toBe(true);
    const texto = document.querySelector('[data-testid="qz-tray"]').textContent;
    expect(texto).toContain("Baixar QZ Tray para Windows");
    expect(texto).toContain("Baixar QZ Tray para macOS");
    expect(texto).toContain("Confiar no certificado");
    expect(texto).toContain("Deixar ligado sozinho");
    expect(texto).toContain("Desfazer");
  });

  it("os comandos do PowerShell usam o endereço do site e têm botão Copiar", async () => {
    await montar();
    const texto = document.querySelector('[data-testid="qz-tray"]').textContent;
    expect(texto).toContain(`${window.location.origin}/qz-digital-certificate.txt`);
    expect(texto).toContain("qz-tray-console.exe");
    expect(texto).toContain('Register-ScheduledTask -TaskName "QZ Tray (Pedido Prime)"');
    expect(texto).toContain('Unregister-ScheduledTask -TaskName "QZ Tray (Pedido Prime)"');
    const copiar = [...document.querySelectorAll("button")].filter((b) => b.textContent.trim() === "Copiar");
    expect(copiar).toHaveLength(3);
  });

  it("Copiar põe o comando na área de transferência e mostra Copiado!", async () => {
    const escrever = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText: escrever }, configurable: true });
    await montar();
    const ultimo = [...document.querySelectorAll("button")].filter((b) => b.textContent.trim() === "Copiar").pop();
    await clicar(ultimo);
    expect(escrever).toHaveBeenCalledWith(expect.stringContaining("Unregister-ScheduledTask"));
    expect(ultimo.textContent.trim()).toBe("Copiado!");
  });

  it("sem parâmetros no banco, a taxa de serviço local guarda a escolha da empresa", async () => {
    await montar();
    expect(document.body.textContent).toContain("Taxa de serviço");
    const nao = [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Não cobrar");
    await clicar(nao);
    expect(JSON.parse(localStorage.getItem("pedidoPrime:taxaServico:9")).chargingRule).toBe("nao_cobrar");
    const percentual = document.querySelector('input[type="number"]');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(percentual, "12");
      percentual.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(JSON.parse(localStorage.getItem("pedidoPrime:taxaServico:9")).percent).toBe(12);
  });
});

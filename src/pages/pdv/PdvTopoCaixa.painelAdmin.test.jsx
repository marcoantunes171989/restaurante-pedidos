// @vitest-environment jsdom
// "Painel admin" na barra superior do PDV (antes era um botão flutuante que cobria F1/F2 do rodapé).
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import PdvTopoCaixa from "./PdvTopoCaixa";

vi.mock("../../components/NotificationBell", () => ({ default: () => null }));
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el;
const montar = async (props = {}) => { el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el); await act(async () => root.render(<PdvTopoCaixa currentUser={{ name: "Admin" }} {...props} />)); };
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; });

describe("PdvTopoCaixa — Painel admin", () => {
  it("administrador: o botão fica no topo e chama o handler", async () => {
    const onVoltarPainelAdmin = vi.fn();
    await montar({ onVoltarPainelAdmin });
    const botao = el.querySelector('[data-testid="voltar-painel-admin"]');
    expect(botao).not.toBeNull();
    expect(botao.textContent).toContain("Painel admin");
    expect(el.querySelector("header").contains(botao)).toBe(true);
    await act(async () => botao.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(onVoltarPainelAdmin).toHaveBeenCalledTimes(1);
  });

  it("configurações e sair ficam no menu do operador, com o fundo de troco", async () => {
    const onSair = vi.fn();
    await montar({ onSair, onAbrirConfiguracoes: () => {}, caixaAberto: { id: 20, valorAbertura: 100 } });
    const clicar = (alvo) => act(async () => { alvo.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    expect(el.querySelector('[aria-label="Sair e voltar ao login"]')).toBeNull();
    await clicar(el.querySelector('[data-testid="menu-operador"]'));
    expect(el.querySelector('[aria-label="Configurações do PDV"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="fundo-troco"]').textContent).toContain("100,00");
    await clicar(el.querySelector('[aria-label="Sair e voltar ao login"]'));
    expect(onSair).toHaveBeenCalledTimes(1);
    expect(el.querySelector('[role="menu"]')).toBeNull();
  });

  it("quem não é administrador não vê o botão", async () => {
    await montar();
    expect(el.querySelector('[data-testid="voltar-painel-admin"]')).toBeNull();
  });
});

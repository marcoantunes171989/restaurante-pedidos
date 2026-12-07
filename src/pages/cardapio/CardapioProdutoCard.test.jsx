// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import CardapioProdutoCard from "./CardapioProdutoCard";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, container;
afterEach(() => { if (root) act(() => root.unmount()); container?.remove(); root = container = null; vi.restoreAllMocks(); });

const ITEM = { id: "p1", name: "X-Bacon", description: "Hambúrguer, queijo e bacon crocante.", price: 28.9, imageUrl: "" };

function montar(props = {}) {
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
  const base = { item: ITEM, promo: null, favorito: false, onAbrir: vi.fn() };
  act(() => root.render(<CardapioProdutoCard {...base} {...props} />));
  return { ...base, ...props };
}

describe("Card de produto do cardápio externo (Premium)", () => {
  it("mostra nome, descrição, preço e a foto do produto", () => {
    montar();
    expect(container.textContent).toContain("X-Bacon");
    expect(container.textContent).toContain("Hambúrguer, queijo e bacon crocante.");
    expect(container.textContent).toContain("28,90");
    expect(container.querySelector(".cx-prod-foto img")).toBeTruthy();
  });

  it("clicar no texto, na foto ou em adicionar chama onAbrir", async () => {
    const onAbrir = vi.fn();
    montar({ onAbrir });
    await act(async () => { container.querySelector(`[aria-label="Ver ${ITEM.name}"]`).click(); });
    expect(onAbrir).toHaveBeenCalledTimes(1);
    await act(async () => { container.querySelector(".cx-prod-foto").click(); });
    expect(onAbrir).toHaveBeenCalledTimes(2);
    const adicionar = container.querySelectorAll(`[aria-label="Adicionar ${ITEM.name}"]`);
    // "+" redondo (celular/tablet) e "+ Adicionar" (desktop): o CSS mostra um por vez.
    expect(adicionar.length).toBe(2);
    await act(async () => { adicionar[0].click(); adicionar[1].click(); });
    expect(onAbrir).toHaveBeenCalledTimes(4);
  });

  it("produto esgotado: sem botão de adicionar e sem chamar onAbrir ao clicar", async () => {
    const onAbrir = vi.fn();
    montar({ item: { ...ITEM, disponivel: false }, onAbrir });
    expect(container.textContent).toContain("Esgotado");
    expect(container.querySelector(".cx-prod").className).toContain("cx-off");
    expect(container.querySelector(`[aria-label="Adicionar ${ITEM.name}"]`)).toBeNull();
    const btn = container.querySelector(`[aria-label="${ITEM.name} — indisponível"]`);
    expect(btn.disabled).toBe(true);
    await act(async () => { btn.click(); container.querySelector(".cx-prod-foto").click(); });
    expect(onAbrir).not.toHaveBeenCalled();
  });

  it("com promoção: mostra preço original riscado, preço promocional e o selo do desconto", () => {
    montar({ promo: { preco: 20, original: 28.9, label: "-30%" } });
    expect(container.querySelector(".cx-preco-de").textContent).toContain("28,90");
    expect(container.querySelector(".cx-prod-preco.cx-promo").textContent).toContain("20,00");
    expect(container.querySelector(".cx-selo").textContent).toBe("-30%");
  });

  it("favorito: mostra o selo de coração", () => {
    montar({ favorito: true });
    expect(container.querySelector('[aria-label="Favorito"]')).toBeTruthy();
  });

  it("não usa emoji nem botão laranja", () => {
    montar();
    expect(container.innerHTML).not.toMatch(/btn-laranja|client-primary/);
    expect(container.textContent).not.toMatch(/\p{Extended_Pictographic}/u);
  });
});

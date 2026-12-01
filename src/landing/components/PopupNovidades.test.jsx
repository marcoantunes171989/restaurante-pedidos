// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PopupNovidades from "./PopupNovidades.jsx";
import { ehPaginaInicial } from "../utils.js";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root;
let container;

beforeEach(() => {
  vi.useFakeTimers();
  window.scrollTo = vi.fn(); // jsdom não implementa rolagem (useBodyScrollLock restaura a posição)
});

afterEach(() => {
  if (root) act(() => root.unmount());
  container?.remove();
  document.querySelectorAll('[data-teste="outro-modal"]').forEach((el) => el.remove());
  root = null;
  container = null;
  vi.useRealTimers();
});

function montar(props = {}) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(<PopupNovidades {...props} />));
}

const popup = () => document.querySelector('[data-testid="popup-novidades"]');
const avancar = (ms) => act(() => { vi.advanceTimersByTime(ms); });

describe("PopupNovidades", () => {
  it("não abre antes de 2 segundos e abre aos 2 segundos", () => {
    montar();
    avancar(1999);
    expect(popup()).toBeNull();
    avancar(1);
    expect(popup()).not.toBeNull();
    expect(popup().getAttribute("role")).toBe("dialog");
    expect(popup().textContent).toContain("Integração com iFood e 99Food");
    expect(popup().textContent).toContain("Atendente com IA no WhatsApp");
  });

  it("fecha no X e não abre de novo enquanto a página não for recarregada", () => {
    montar();
    avancar(2000);
    const x = document.querySelector('button[aria-label="Fechar anúncio"]');
    act(() => x.click());
    expect(popup()).toBeNull();
    avancar(60000);
    expect(popup()).toBeNull();
  });

  it("fecha com a tecla Esc", () => {
    montar();
    avancar(2000);
    act(() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
    expect(popup()).toBeNull();
  });

  it("fecha ao clicar no fundo escuro", () => {
    montar();
    avancar(2000);
    act(() => document.querySelector(".pp-popup-fundo").click());
    expect(popup()).toBeNull();
  });

  it("espera outro modal fechar antes de abrir", () => {
    const outro = document.createElement("div");
    outro.setAttribute("role", "dialog");
    outro.setAttribute("aria-modal", "true");
    outro.setAttribute("data-teste", "outro-modal");
    document.body.appendChild(outro);
    montar();
    avancar(2000);
    expect(popup()).toBeNull();
    outro.remove();
    avancar(1000);
    expect(popup()).not.toBeNull();
  });

  it("o link Quero saber mais abre o WhatsApp do consultor e fecha o pop-up", () => {
    montar();
    avancar(2000);
    const link = [...popup().querySelectorAll("a")].find((a) => a.textContent.includes("Quero saber mais"));
    expect(link.getAttribute("href")).toMatch(/^https:\/\/wa\.me\//);
    expect(link.getAttribute("target")).toBe("_blank");
    link.addEventListener("click", (e) => e.preventDefault());
    act(() => link.click());
    expect(popup()).toBeNull();
  });

  it("não abre fora da página inicial (ex.: link digitado errado)", () => {
    window.history.pushState({}, "", "/pagina-que-nao-existe");
    try {
      montar();
      avancar(60000);
      expect(popup()).toBeNull();
    } finally {
      window.history.pushState({}, "", "/");
    }
  });

  it("abre na página inicial mesmo com parâmetros e âncora na URL", () => {
    window.history.pushState({}, "", "/?utm_source=instagram#planos");
    try {
      montar();
      avancar(2000);
      expect(popup()).not.toBeNull();
    } finally {
      window.history.pushState({}, "", "/");
    }
  });
});

describe("ehPaginaInicial", () => {
  it("aceita só a raiz do site", () => {
    expect(ehPaginaInicial("/")).toBe(true);
    expect(ehPaginaInicial("")).toBe(true);
    expect(ehPaginaInicial("/index.html")).toBe(true);
    expect(ehPaginaInicial("//")).toBe(true);
    expect(ehPaginaInicial("/login")).toBe(false);
    expect(ehPaginaInicial("/cardapio")).toBe(false);
    expect(ehPaginaInicial("/ajuda/")).toBe(false);
    expect(ehPaginaInicial("/qualquer-coisa")).toBe(false);
  });
});

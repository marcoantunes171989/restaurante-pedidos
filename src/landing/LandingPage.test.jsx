// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../lib/supabase", () => ({ supabase: { rpc: vi.fn(), functions: { invoke: vi.fn() } } }));
const { default: LandingPage } = await import("./LandingPage.jsx");
const { Botao } = await import("./ui.jsx");

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root, container, revelados, navigate;

beforeEach(async () => {
  globalThis.IntersectionObserver = class {
    constructor(callback) { this.callback = callback; revelados.push(this); }
    observe(el) { this.el = el; }
    unobserve() {}
    disconnect() {}
  };
  globalThis.fetch = vi.fn(async () => ({}));
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.scrollTo = vi.fn();
  revelados = [];
  navigate = vi.fn();
  container = document.createElement("div");
  container.id = "root";
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root.render(<LandingPage navigate={navigate} />));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

const $ = (seletor) => document.querySelector(seletor);
const botoes = (texto, dentro = document) => [...dentro.querySelectorAll("button")].filter((b) => b.textContent.trim() === texto);
const clicar = (el) => act(async () => el.click());
const botaoMenu = () => $("header nav > button[aria-expanded]");

describe("Landing: página", () => {
  it("monta as seções na ordem, com o botão flutuante do WhatsApp", () => {
    const ids = [...document.querySelectorAll("main section[id]")].map((s) => s.id);
    expect(ids.indexOf("topo")).toBe(0);
    expect(ids.indexOf("solucoes")).toBeLessThan(ids.indexOf("planos"));
    expect(ids.at(-1)).toBe("contato");
    const zap = $('a[aria-label="Falar no WhatsApp"]');
    expect(zap.getAttribute("target")).toBe("_blank");
    expect(decodeURIComponent(zap.getAttribute("href"))).toContain("gostaria de uma demonstração.");
  });

  it("revela o bloco quando ele aparece na tela", () => {
    const [primeiro] = revelados;
    expect(primeiro.el.classList.contains("pp-in")).toBe(false);
    primeiro.callback([{ isIntersecting: false }]);
    expect(primeiro.el.classList.contains("pp-in")).toBe(false);
    primeiro.callback([{ isIntersecting: true }]);
    expect(primeiro.el.classList.contains("pp-in")).toBe(true);
  });

  it("\"Entrar\" do cabeçalho e do rodapé navegam para /login", async () => {
    await clicar(botoes("Entrar", $("header"))[0]);
    await clicar(botoes("Entrar no sistema", $("footer"))[0]);
    expect(navigate.mock.calls).toEqual([["/login"], ["/login"]]);
  });
});

describe("Landing: cabeçalho e rolagem", () => {
  it("abre o menu do celular e fecha ao escolher uma seção", async () => {
    await clicar(botaoMenu());
    expect(botaoMenu().getAttribute("aria-label")).toBe("Fechar menu");
    await clicar(botoes("FAQ", $("header > div"))[0]);
    expect(botaoMenu().getAttribute("aria-expanded")).toBe("false");
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ behavior: "smooth", block: "start" });
  });

  it("logo vai para o topo do contêiner de rolagem", async () => {
    await clicar($('button[aria-label="Pedido Prime — voltar ao início"]'));
    expect(Element.prototype.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });
  });

  it("link do rodapé rola até a seção", async () => {
    await clicar(botoes("Nota fiscal (NFC-e e NF-e)", $("footer"))[0]);
    expect(Element.prototype.scrollIntoView.mock.contexts[0].id).toBe("nota-fiscal");
  });

  it("ao rolar, o cabeçalho ganha fundo e marca a seção atual", async () => {
    const topos = { topo: 0, solucoes: 500, "nota-fiscal": 900, "como-funciona": 1300, planos: 1700, faq: 2100, contato: 2500 };
    Object.defineProperty(container, "scrollHeight", { configurable: true, value: 5000 });
    Object.defineProperty(container, "clientHeight", { configurable: true, value: 800 });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function () {
      return { top: (topos[this.id] ?? 0) - container.scrollTop };
    });
    const marcado = () => [...document.querySelectorAll("header nav button")].filter((b) => b.className.includes("text-[#F38525]")).map((b) => b.textContent);
    expect($("header").className).toContain("bg-transparent");
    container.scrollTop = 1000;
    await act(async () => { container.dispatchEvent(new Event("scroll")); });
    expect($("header").className).toContain("bg-[#012E46]/95");
    expect(marcado()).toEqual(["Nota fiscal"]);
    container.scrollTop = 0;
    await act(async () => { container.dispatchEvent(new Event("scroll")); });
    expect($("header").className).toContain("bg-transparent");
    expect(marcado()).toEqual(["Início"]);
  });
});

describe("Landing: planos, contato e botão", () => {
  it("troca a solução selecionada", async () => {
    const cartoes = [...document.querySelectorAll("#planos article")];
    expect(cartoes.filter((c) => c.dataset.selected === "true")).toHaveLength(1);
    const outro = cartoes.find((c) => c.dataset.selected === "false");
    await clicar(outro.querySelector("button[aria-pressed]"));
    expect(outro.dataset.selected).toBe("true");
    expect(outro.textContent).toContain("Selecionado");
    expect(cartoes.filter((c) => c.dataset.selected === "true")).toHaveLength(1);
  });

  it("abre e fecha o formulário de contato", async () => {
    await clicar(botoes("Agendar uma apresentação", $("#contato"))[0]);
    expect($("#lead-form-titulo")).not.toBeNull();
    await clicar($('button[aria-label="Fechar"]'));
    expect($("#lead-form-titulo")).toBeNull();
  });

  it("Botao com href vira link em nova aba; sem href, botão", async () => {
    const alvo = document.createElement("div");
    const r = createRoot(alvo);
    await act(async () => r.render(<><Botao href="/x" variant="nao-existe">a</Botao><Botao>b</Botao></>));
    const [a, b] = alvo.children;
    expect([a.tagName, a.getAttribute("rel"), b.tagName, b.getAttribute("type")]).toEqual(["A", "noopener noreferrer", "BUTTON", "button"]);
    expect(a.className).toContain("btn-laranja");
    act(() => r.unmount());
  });
});

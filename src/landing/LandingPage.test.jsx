// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { planosPedidoPrime } from "../config/pricing.js";
import { DUVIDAS, MENU, RESUMO_DOS_PLANOS } from "./content.js";

vi.mock("../lib/supabase", () => ({ supabase: { rpc: vi.fn(), functions: { invoke: vi.fn() } } }));
const { default: LandingPage } = await import("./LandingPage.jsx");

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root, container, navigate;

beforeEach(async () => {
  globalThis.fetch = vi.fn(async () => ({}));
  window.scrollTo = vi.fn();
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.scrollTo = vi.fn();
  navigate = vi.fn();
  container = document.createElement("div");
  container.id = "root";
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(<LandingPage navigate={navigate} />));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

const $ = (seletor) => document.querySelector(seletor);
const $$ = (seletor) => [...document.querySelectorAll(seletor)];
const comTexto = (seletor, texto) => $$(seletor).find((el) => el.textContent.trim() === texto);
const clicar = (el) => act(async () => el.click());

describe("Landing: página", () => {
  it("monta as seções na ordem aprovada", () => {
    expect($$("main section").map((s) => s.id)).toEqual(
      ["sistema", "canais", "recursos", "negocios", "novidades", "nota-fiscal", "planos", "comeco", "duvidas", "contato"],
    );
    expect($$("h1")).toHaveLength(1);
  });

  it("todo item do menu leva a uma seção que existe", async () => {
    for (const { id, label } of MENU) {
      expect(document.getElementById(id), id).not.toBeNull();
      await clicar(comTexto("header nav a", label));
      expect(Element.prototype.scrollIntoView.mock.contexts.at(-1).id).toBe(id);
    }
  });

  it("a marca volta ao topo do contêiner de rolagem", async () => {
    await clicar($(".lp-marca"));
    expect(Element.prototype.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });
  });

  it("\"Entrar\" do topo e do rodapé navegam para /login", async () => {
    await clicar(comTexto("header a", "Entrar"));
    await clicar(comTexto("footer a", "Entrar no sistema"));
    expect(navigate.mock.calls).toEqual([["/login"], ["/login"]]);
  });

  it("os links do WhatsApp abrem em outra aba, com a mensagem pronta", () => {
    const links = $$('a[href^="https://wa.me/"]');
    expect(links.length).toBeGreaterThanOrEqual(3);
    links.forEach((link) => expect([link.target, link.rel]).toEqual(["_blank", "noopener noreferrer"]));
    expect(decodeURIComponent(comTexto("#contato a", "Falar no WhatsApp").href)).toContain("gostaria de uma demonstração.");
  });

  it("nenhuma janela abre sozinha", async () => {
    vi.useFakeTimers();
    await act(async () => { vi.advanceTimersByTime(60_000); });
    vi.useRealTimers();
    expect($('[role="dialog"]')).toBeNull();
  });
});

describe("Landing: interações", () => {
  it("a etapa escolhida troca a tela mostrada", async () => {
    expect($("#sistema img").getAttribute("src")).toContain("cardapio-celular");
    await clicar($('#sistema button[aria-label="O caixa fecha a conta"]'));
    expect($("#sistema img").getAttribute("src")).toContain("pdv-desktop");
    expect($$('#sistema button[aria-pressed="true"]')).toHaveLength(1);
  });

  it("as dúvidas abrem uma por vez, nas duas colunas, e fecham ao tocar de novo", async () => {
    const botoes = $$("#duvidas button[aria-expanded]");
    const abertos = () => botoes.filter((b) => b.getAttribute("aria-expanded") === "true");
    expect(botoes.map((b) => b.textContent)).toEqual(DUVIDAS.map((d) => d.pergunta));
    expect(abertos()).toEqual([botoes[0]]);
    await clicar(botoes.at(-1));
    expect(abertos()).toEqual([botoes.at(-1)]);
    await clicar(botoes.at(-1));
    expect(abertos()).toEqual([]);
  });

  it("\"Agendar apresentação\" do topo e da barra do celular levam ao formulário da página", async () => {
    const links = $$('a[href="#agendar"]');
    expect(links.map((l) => l.textContent)).toEqual(["Agendar apresentação", "Agendar apresentação"]);
    for (const link of links) {
      Element.prototype.scrollIntoView.mockClear();
      await clicar(link);
      expect(Element.prototype.scrollIntoView.mock.contexts[0]).toBe($("#contato form"));
    }
  });
});

describe("Landing: planos e textos", () => {
  it("mostra todos os planos oficiais, sem preço, com o nome na mensagem", () => {
    expect(Object.keys(RESUMO_DOS_PLANOS)).toEqual(planosPedidoPrime.map((p) => p.id));
    expect($("#planos").textContent).not.toContain("R$");
    planosPedidoPrime.forEach(({ nome }) => {
      const link = $(`a[aria-label="Agendar apresentação do plano ${nome}"]`);
      expect(decodeURIComponent(link.href)).toContain(`plano ${nome}`);
    });
  });

  it("as perguntas enviadas ao Google no index.html são as mesmas da página", () => {
    const blocos = [...readFileSync("index.html", "utf8").matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((b) => JSON.parse(b[1]));
    const doGoogle = blocos.find((b) => b["@type"] === "FAQPage").mainEntity;
    expect(doGoogle).toHaveLength(4);
    doGoogle.forEach(({ name, acceptedAnswer }) => {
      expect(DUVIDAS).toContainEqual({ pergunta: name, resposta: acceptedAnswer.text });
    });
  });
});

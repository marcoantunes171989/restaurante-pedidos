// @vitest-environment jsdom
// Página do administrativo "Audiência da Landing": números, lista de acessos, filtros, exclusão e CSV.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../lib/supabase.js", () => ({ supabase: { auth: { getSession: async () => ({ data: { session: { access_token: "token-de-teste" } } }) } } }));

import LandingAnalyticsAdmin from "./LandingAnalyticsAdmin";
import { celulaCsv } from "../../lib/celulaCsv.js";
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const DADOS = {
  total: 1200, activeNow: 2, averageDuration: 182, unique: 40, returningVisitors: 5, sessions: 60, shortSessions: 9,
  devices: [{ label: "Celular", value: 30 }], browsers: [{ label: "Chrome", value: 50 }], locations: [], ips: [],
  byDay: [{ date: "2026-12-12", value: 4 }], filterOptions: { devices: ["Celular"], browsers: ["Chrome"] },
  visits: [{ id: "v1", city: "Cidade", state: "SP", country: "BR", started_at: "2026-12-12T12:00:00Z", duration_seconds: 65, browser: "Chrome", device_type: "Celular", ip_address: "201.0.0.1" }],
  page: 1, totalPages: 3,
};

let root, el, pedidos;
const esperar = (ms = 20) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const montar = async () => {
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(<LandingAnalyticsAdmin />));
  await esperar();
};
beforeEach(() => {
  pedidos = [];
  vi.stubGlobal("fetch", vi.fn(async (url, opcoes = {}) => { pedidos.push({ url: String(url), metodo: opcoes.method || "GET", headers: opcoes.headers }); return { ok: true, json: async () => DADOS }; }));
});
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const botao = (t) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === t || b.getAttribute("aria-label") === t);
const clicar = async (b) => { await act(async () => { b.dispatchEvent(new MouseEvent("click", { bubbles: true })); }); await esperar(); };

describe("LandingAnalyticsAdmin — Audiência da Landing (admin)", () => {
  it("mostra os números do período e os acessos, com o token de quem está logado", async () => {
    await montar();
    const numeros = document.querySelector('[data-testid="audiencia-numeros"]').textContent;
    expect(numeros).toContain("Visualizações1.200");
    expect(numeros).toContain("Permanência média3min 2s");
    expect(document.querySelector('[data-testid="visita-linha"]').textContent).toContain("Cidade / SP / BR");
    expect(document.querySelector('[data-testid="visita-linha"]').textContent).toContain("Em andamento");
    expect(pedidos[0].headers.authorization).toBe("Bearer token-de-teste");
    expect(pedidos[0].url).toContain("page=1");
  });

  it("pagina e filtra pela API", async () => {
    await montar();
    await clicar(botao("Próxima"));
    expect(pedidos.at(-1).url).toContain("page=2");
    await clicar(botao("Filtros"));
    const situacao = [...document.querySelectorAll("label")].find((l) => l.textContent.startsWith("Situação")).querySelector("select");
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(situacao, "active");
      situacao.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await esperar();
    expect(pedidos.at(-1).url).toContain("status=active");
    expect(pedidos.at(-1).url).toContain("page=1");
  });

  it("só exclui o registro depois de confirmar", async () => {
    await montar();
    await clicar(botao("Excluir registro"));
    await clicar(botao("Cancelar"));
    expect(pedidos.some((p) => p.metodo === "DELETE")).toBe(false);
    await clicar(botao("Excluir registro"));
    await clicar(document.querySelector('[data-testid="acesso-confirmar"]'));
    expect(pedidos.find((p) => p.metodo === "DELETE").url).toContain("id=v1");
  });

  it("no CSV, texto do visitante não vira fórmula", () => {
    expect(celulaCsv('=HYPERLINK("http://x")')).toBe('"\'=HYPERLINK(""http://x"")"');
    expect(celulaCsv("+55")).toBe('"\'+55"');
    expect(celulaCsv("Chrome")).toBe('"Chrome"');
    expect(celulaCsv(null)).toBe('""');
  });
});

// @vitest-environment jsdom
// Página "Monitoramento do Banco": números, situação ao vivo/pausado/erro e consultas só quando faz sentido.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../lib/supabase.js", () => ({ supabase: { auth: { getSession: async () => ({ data: { session: { access_token: "t" } } }) } } }));

import MonitoramentoBancoAdmin from "./MonitoramentoBancoAdmin";
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const DADOS = { ok: true, ambiente: "homologacao", usuariosOnline: 3, conexoesAtivas: 12, conexoesMax: 60, tamanhoBytes: 52 * 1024 * 1024, tabelas: 90, uptimeSegundos: 90000 };
const resposta = (data = DADOS, ok = true) => ({ ok, json: async () => ({ ok, data }) });

let root, el, oculto;
const passar = async (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const montar = async () => {
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(<MonitoramentoBancoAdmin />));
  await passar(10);
};
beforeEach(() => {
  vi.useFakeTimers();
  oculto = false;
  Object.defineProperty(document, "hidden", { configurable: true, get: () => oculto });
  vi.stubGlobal("fetch", vi.fn(async () => resposta()));
});
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; document.body.innerHTML = ""; vi.useRealTimers(); vi.unstubAllGlobals(); delete document.hidden; });

const texto = () => document.body.textContent;
const situacao = () => document.querySelector('[data-testid="situacao"]').textContent;
const botao = (t) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === t);
const clicar = async (b) => act(async () => { b.dispatchEvent(new MouseEvent("click", { bubbles: true })); });

describe("MonitoramentoBancoAdmin — Monitoramento do Banco (admin)", () => {
  it("mostra os números do ambiente e o uso das conexões", async () => {
    await montar();
    expect(texto()).toContain("Homologação");
    expect(texto()).toContain("12 / 60");
    expect(texto()).toContain("20% em uso");
    expect(texto()).toContain("52.0 MB");
    expect(texto()).toContain("1d 1h");
    expect(texto()).toContain("Mín 12 · Média 12.0 · Máx 12");
    expect(situacao()).toBe("Ao vivo");
  });

  it("pausa as consultas e retoma", async () => {
    await montar();
    await clicar(botao("Pausar"));
    const antes = fetch.mock.calls.length;
    await passar(10000);
    expect(fetch.mock.calls.length).toBe(antes);
    expect(situacao()).toBe("Pausado");
    await clicar(botao("Retomar"));
    await passar(10);
    expect(fetch.mock.calls.length).toBe(antes + 1);
  });

  it("não consulta com a aba escondida", async () => {
    await montar();
    oculto = true;
    const antes = fetch.mock.calls.length;
    await passar(10000);
    expect(fetch.mock.calls.length).toBe(antes);
    oculto = false;
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(fetch.mock.calls.length).toBe(antes + 1);
  });

  it("não empilha consultas quando a resposta demora", async () => {
    fetch.mockImplementation(() => new Promise(() => {}));
    await montar();
    await passar(10000);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("com falha mantém os últimos números e avisa que parou de atualizar", async () => {
    await montar();
    fetch.mockImplementation(async () => resposta(null, false));
    await passar(2000);
    expect(situacao()).toBe("Sem atualização");
    expect(document.querySelector('[role="alert"]').textContent).toContain("Não foi possível carregar");
    expect(texto()).toContain("12 / 60");
  });

  it("explica quando o servidor deste site não tem as métricas", async () => {
    fetch.mockImplementation(async () => resposta({ ok: false, error: "METRICS_NOT_CONFIGURED" }));
    await montar();
    expect(texto()).toContain("Variáveis do servidor não configuradas neste site.");
  });
});

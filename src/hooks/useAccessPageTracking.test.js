// @vitest-environment jsdom
// Caracterização da permanência por tela (abre, fecha, retenta e reage à troca de empresa).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";

const mocks = vi.hoisted(() => ({ iniciarPageStay: vi.fn(), encerrarPageStay: vi.fn() }));
vi.mock("../lib/accessControl/api.js", () => mocks);

const { useAccessPageTracking } = await import("./useAccessPageTracking.js");

function Harness({ user, tela }) {
  useAccessPageTracking(user, tela);
  return null;
}

let root = null;
let visibilidade = "visible";
const tela = { screenKey: "a", screenLabel: "A", route: "/a" };

async function render(user, t) {
  if (!root) root = createRoot(document.createElement("div"));
  await act(async () => { root.render(createElement(Harness, { user, tela: t })); });
}
async function desmontar() {
  await act(async () => { root.unmount(); });
  root = null;
}
async function mudarVisibilidade(v) {
  visibilidade = v;
  await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.clearAllMocks();
  visibilidade = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibilidade);
  mocks.iniciarPageStay.mockResolvedValue("p1");
  mocks.encerrarPageStay.mockResolvedValue(true);
});
afterEach(async () => {
  if (root) await desmontar();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("useAccessPageTracking", () => {
  it("sem usuário ou sem tela não registra", async () => {
    await render(null, tela);
    await render({ id: 1 }, null);
    expect(mocks.iniciarPageStay).not.toHaveBeenCalled();
  });

  it("troca de tela fecha a anterior antes de abrir a nova; desmontar fecha a atual", async () => {
    mocks.iniciarPageStay.mockResolvedValueOnce("p1").mockResolvedValueOnce("p2");
    await render({ id: 1 }, tela);
    expect(mocks.iniciarPageStay).toHaveBeenLastCalledWith({ route: "/a", screenKey: "a", screenLabel: "A" });
    await render({ id: 1 }, { ...tela, screenKey: "b" });
    expect(mocks.encerrarPageStay).toHaveBeenLastCalledWith("p1");
    await desmontar();
    expect(mocks.encerrarPageStay).toHaveBeenLastCalledWith("p2");
  });

  it("tenta de novo após 900 ms quando a sessão ainda não existe", async () => {
    vi.useFakeTimers();
    mocks.iniciarPageStay.mockResolvedValueOnce(null).mockResolvedValueOnce("p9");
    await render({ id: 1 }, tela);
    await act(async () => { await vi.advanceTimersByTimeAsync(899); });
    expect(mocks.iniciarPageStay).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(mocks.iniciarPageStay).toHaveBeenCalledTimes(2);
    await desmontar();
    expect(mocks.encerrarPageStay).toHaveBeenCalledWith("p9");
  });

  it("aba oculta fecha; visível reabre", async () => {
    await render({ id: 1 }, tela);
    await mudarVisibilidade("hidden");
    expect(mocks.encerrarPageStay).toHaveBeenCalledTimes(1);
    await mudarVisibilidade("visible");
    expect(mocks.iniciarPageStay).toHaveBeenCalledTimes(2);
  });

  it("troca de empresa abre nova permanência sem fechar a anterior (o banco fecha)", async () => {
    await render({ id: 1 }, tela);
    await act(async () => { window.dispatchEvent(new CustomEvent("pp:access-context-changed")); });
    expect(mocks.iniciarPageStay).toHaveBeenCalledTimes(2);
    expect(mocks.encerrarPageStay).not.toHaveBeenCalled();
  });
});

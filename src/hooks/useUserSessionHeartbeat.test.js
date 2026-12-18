// @vitest-environment jsdom
//
// Contrato do hook useUserSessionHeartbeat (heartbeat de sessão de acesso).
//
// - onSessionStarted(): avisa o chamador quando app_sessao_iniciar (boot novo,
//   NÃO troca de contexto de empresa) termina com sucesso.
// - shouldSuppressRevocation(): função (não booleano fixo) consultada ANTES de
//   revogar limpar o token ou chamar onSessionRevoked. O chamador devolve true
//   quando há logout local em andamento ou quando a sessão do dispositivo ainda
//   não está pronta; nesses casos a revogação remota cede, para não duplicar o
//   logout nem apagar um token que o logout local ainda precisa ler.
// - Admissão canônica: bloqueio de manutenção e aparelho bloqueado revogam a
//   sessão, e o pulso de 45s segue mesmo com a aba em segundo plano.
//
// Sem @testing-library (não é dependência do projeto): mesmo padrão de
// src/lib/usePwaPromptTimer.test.js.
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  iniciarSessaoAcesso: vi.fn(),
  trocarContextoSessaoAcesso: vi.fn(),
  heartbeatSessaoAcesso: vi.fn(),
  limparSessionToken: vi.fn(),
  escutarSessaoPropria: vi.fn(),
}));

vi.mock("../lib/accessControl/api.js", () => ({
  iniciarSessaoAcesso: mocks.iniciarSessaoAcesso,
  trocarContextoSessaoAcesso: mocks.trocarContextoSessaoAcesso,
  heartbeatSessaoAcesso: mocks.heartbeatSessaoAcesso,
  limparSessionToken: mocks.limparSessionToken,
  escutarSessaoPropria: mocks.escutarSessaoPropria,
}));

const { useUserSessionHeartbeat } = await import("./useUserSessionHeartbeat.js");

const INTERVALO_DO_PULSO_MS = 45_000;

function Harness({ user, options }) {
  useUserSessionHeartbeat(user, options);
  return null;
}

let container;
let root;

function montar(user, options) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => { root.render(createElement(Harness, { user, options })); });
}

function desmontar() {
  act(() => { root.unmount(); });
  container.remove();
}

/** Deixa as microtasks do boot() assíncrono (await iniciarSessaoAcesso) resolverem. */
async function esperarBoot() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

/** Deixa passar `ms` de relógio falso, dentro do act. */
async function avancar(ms) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
}

/** Simula a aba voltando ao foco (dispara um heartbeat imediato). */
async function focarJanela() {
  act(() => { window.dispatchEvent(new Event("focus")); });
  await esperarBoot();
}

function erroComCodigo(code, mensagem = "falha") {
  return Object.assign(new Error(mensagem), { code });
}

// Callback que o hook registra em escutarSessaoPropria para saber que a sessão foi fechada no servidor.
let aoFecharNoServidor = null;

beforeEach(() => {
  vi.clearAllMocks();
  aoFecharNoServidor = null;
  mocks.iniciarSessaoAcesso.mockResolvedValue("sess-1");
  mocks.trocarContextoSessaoAcesso.mockResolvedValue(null);
  mocks.heartbeatSessaoAcesso.mockResolvedValue({ status: "active", alive: true });
  mocks.escutarSessaoPropria.mockImplementation((_sessionId, onClosed) => {
    aoFecharNoServidor = onClosed;
    return () => {};
  });
});

afterEach(() => {
  if (root) desmontar();
  root = null;
});

/** Monta o hook, espera o boot e simula o servidor fechando a sessão. */
async function montarEFecharNoServidor(options) {
  montar({ id: 1 }, options);
  await esperarBoot();
  act(() => { aoFecharNoServidor({ status: "closed" }); });
}

describe("useUserSessionHeartbeat — onSessionStarted (rearme do ciclo de vida)", () => {
  it("avisa o chamador quando app_sessao_iniciar termina com sucesso", async () => {
    const onSessionStarted = vi.fn();

    montar({ id: 1 }, { onSessionStarted });
    await esperarBoot();

    expect(mocks.iniciarSessaoAcesso).toHaveBeenCalledTimes(1);
    expect(onSessionStarted).toHaveBeenCalledTimes(1);
  });

  it("não avisa quando app_sessao_iniciar falha (devolve null)", async () => {
    mocks.iniciarSessaoAcesso.mockResolvedValue(null);
    const onSessionStarted = vi.fn();

    montar({ id: 1 }, { onSessionStarted });
    await esperarBoot();

    expect(onSessionStarted).not.toHaveBeenCalled();
  });

  it("não avisa na troca de contexto de empresa (super admin trocando de loja)", async () => {
    const onSessionStarted = vi.fn();
    const opcoesDaLoja = (lojaId) => ({ onSessionStarted, trackCompanyContext: true, lojaId });
    montar({ id: 1 }, opcoesDaLoja(10));
    await esperarBoot();
    onSessionStarted.mockClear();
    mocks.trocarContextoSessaoAcesso.mockResolvedValue("sess-2");

    act(() => {
      root.render(createElement(Harness, { user: { id: 1 }, options: opcoesDaLoja(20) }));
    });
    await esperarBoot();

    expect(mocks.trocarContextoSessaoAcesso).toHaveBeenCalled();
    expect(onSessionStarted).not.toHaveBeenCalled();
  });
});

describe("useUserSessionHeartbeat — sessão do super admin já nasce com a empresa em foco", () => {
  it("entra com empresa em foco: abre a sessão e amarra à empresa, ouvindo a sessão nova", async () => {
    mocks.trocarContextoSessaoAcesso.mockResolvedValue("sess-loja");

    montar({ id: 1 }, { trackCompanyContext: true, lojaId: 9 });
    await esperarBoot();

    expect(mocks.iniciarSessaoAcesso).toHaveBeenCalledTimes(1);
    expect(mocks.trocarContextoSessaoAcesso).toHaveBeenCalledTimes(1);
    expect(mocks.trocarContextoSessaoAcesso).toHaveBeenCalledWith(9);
    expect(mocks.escutarSessaoPropria).toHaveBeenCalledWith("sess-loja", expect.any(Function));
  });

  it("se a amarração falha (null), segue com a sessão recém-aberta", async () => {
    mocks.trocarContextoSessaoAcesso.mockResolvedValue(null);

    montar({ id: 1 }, { trackCompanyContext: true, lojaId: 9 });
    await esperarBoot();

    expect(mocks.escutarSessaoPropria).toHaveBeenCalledWith("sess-1", expect.any(Function));
  });

  it("sem empresa em foco, não troca contexto na abertura", async () => {
    montar({ id: 1 }, { trackCompanyContext: true, lojaId: null });
    await esperarBoot();

    expect(mocks.trocarContextoSessaoAcesso).not.toHaveBeenCalled();
  });

  it("usuário comum (sem trackCompanyContext) não troca contexto na abertura", async () => {
    montar({ id: 2 }, { lojaId: 9 });
    await esperarBoot();

    expect(mocks.trocarContextoSessaoAcesso).not.toHaveBeenCalled();
  });

  it("não amarra quando a abertura falha (sem sessão)", async () => {
    mocks.iniciarSessaoAcesso.mockResolvedValue(null);

    montar({ id: 1 }, { trackCompanyContext: true, lojaId: 9 });
    await esperarBoot();

    expect(mocks.trocarContextoSessaoAcesso).not.toHaveBeenCalled();
  });

  it("o aviso onSessionStarted continua saindo uma vez na abertura", async () => {
    const onSessionStarted = vi.fn();

    montar({ id: 1 }, { trackCompanyContext: true, lojaId: 9, onSessionStarted });
    await esperarBoot();

    expect(onSessionStarted).toHaveBeenCalledTimes(1);
  });
});

describe("useUserSessionHeartbeat — shouldSuppressRevocation controla a revogação remota", () => {
  it("com logout local em andamento, não limpa o token nem chama onSessionRevoked", async () => {
    const onSessionRevoked = vi.fn();
    montar({ id: 1 }, { onSessionRevoked, shouldSuppressRevocation: () => true });
    await esperarBoot();
    expect(aoFecharNoServidor).toBeTypeOf("function");

    act(() => { aoFecharNoServidor({ status: "closed" }); });

    expect(mocks.limparSessionToken).not.toHaveBeenCalled();
    expect(onSessionRevoked).not.toHaveBeenCalled();
  });

  it("com a sessão do dispositivo ainda não pronta (sem logout local), a revogação também é suprimida", async () => {
    // O chamador (App.jsx) devolve true quando sessaoDispositivoPronta=false,
    // mesmo sem logout em andamento: login que ainda não concluiu app_sessao_iniciar.
    const onSessionRevoked = vi.fn();

    await montarEFecharNoServidor({ onSessionRevoked, shouldSuppressRevocation: () => true });

    expect(mocks.limparSessionToken).not.toHaveBeenCalled();
    expect(onSessionRevoked).not.toHaveBeenCalled();
  });

  it.each([
    ["sessão pronta e sem logout local", { shouldSuppressRevocation: () => false }],
    ["sem shouldSuppressRevocation definido (compatibilidade)", {}],
  ])("%s: a revogação remota limpa o token e chama onSessionRevoked", async (_cenario, opcoes) => {
    const onSessionRevoked = vi.fn();

    await montarEFecharNoServidor({ onSessionRevoked, ...opcoes });

    expect(mocks.limparSessionToken).toHaveBeenCalledTimes(1);
    expect(onSessionRevoked).toHaveBeenCalledTimes(1);
  });
});

describe("useUserSessionHeartbeat — admissão canônica", () => {
  it("revoga por manutenção quando iniciarSessaoAcesso lança MAINTENANCE_LOGIN_LOCKED", async () => {
    mocks.iniciarSessaoAcesso.mockRejectedValue(erroComCodigo("MAINTENANCE_LOGIN_LOCKED", "manutenção"));
    const onSessionRevoked = vi.fn();

    montar({ id: 1 }, { onSessionRevoked, shouldSuppressRevocation: () => false });
    await esperarBoot();

    expect(onSessionRevoked).toHaveBeenCalledWith("maintenance");
  });

  it("revoga por manutenção no tick quando o heartbeat devolve maintenance (mesmo timer de 45s)", async () => {
    vi.useFakeTimers();
    mocks.heartbeatSessaoAcesso.mockResolvedValue({ status: "maintenance", alive: false });
    const onSessionRevoked = vi.fn();
    montar({ id: 1 }, { onSessionRevoked, shouldSuppressRevocation: () => false });
    await esperarBoot();

    await avancar(INTERVALO_DO_PULSO_MS);

    expect(onSessionRevoked).toHaveBeenCalledWith("maintenance");
    vi.useRealTimers();
  });
});

describe("useUserSessionHeartbeat — pulso com a aba em segundo plano (não cai por inatividade com a aba aberta)", () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it("o tick chama heartbeatSessaoAcesso mesmo com document.visibilityState 'hidden'", async () => {
    vi.useFakeTimers();
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    montar({ id: 1 }, { shouldSuppressRevocation: () => false });
    await esperarBoot();
    mocks.heartbeatSessaoAcesso.mockClear();

    await avancar(INTERVALO_DO_PULSO_MS);

    expect(mocks.heartbeatSessaoAcesso).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});

describe("useUserSessionHeartbeat — ciclo de vida", () => {
  it("inicia com loginMethod password e, ao desmontar, para o realtime, o intervalo e os eventos", async () => {
    vi.useFakeTimers();
    const pararRealtime = vi.fn();
    mocks.escutarSessaoPropria.mockImplementation(() => pararRealtime);
    montar({ id: 1 }, {});
    await esperarBoot();
    expect(mocks.iniciarSessaoAcesso).toHaveBeenCalledWith({ loginMethod: "password" });
    await focarJanela();
    expect(mocks.heartbeatSessaoAcesso).toHaveBeenCalledTimes(1);

    desmontar();
    root = null;

    expect(pararRealtime).toHaveBeenCalledTimes(1);
    mocks.heartbeatSessaoAcesso.mockClear();
    window.dispatchEvent(new Event("focus"));
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(2 * INTERVALO_DO_PULSO_MS);
    expect(mocks.heartbeatSessaoAcesso).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it.each(["closed", "expired"])("heartbeat com status %s revoga uma única vez, mesmo com dois pulsos", async (status) => {
    mocks.heartbeatSessaoAcesso.mockResolvedValue({ status, alive: false });
    const onSessionRevoked = vi.fn();
    montar({ id: 1 }, { onSessionRevoked });
    await esperarBoot();

    await focarJanela();
    await focarJanela();

    expect(onSessionRevoked.mock.calls).toEqual([["heartbeat"]]);
  });

  it("aparelho bloqueado no login revoga com o motivo blocked", async () => {
    mocks.iniciarSessaoAcesso.mockRejectedValue(erroComCodigo("DEVICE_BLOCKED", "x"));
    const onSessionRevoked = vi.fn();

    montar({ id: 1 }, { onSessionRevoked });
    await esperarBoot();

    expect(onSessionRevoked).toHaveBeenCalledWith("blocked");
  });
});

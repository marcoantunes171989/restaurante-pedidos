// @vitest-environment jsdom
// Página "Atualizar Produção": conferências, travas do botão, confirmação e aviso de recusa que não some sozinho.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../lib/supabase.js", () => ({ supabase: { auth: { getSession: async () => ({ data: { session: null } }) } } }));
vi.mock("../../lib/controleAtualizacao", () => ({
  buscarStatusControle: vi.fn(async () => ({ emManutencao: false })),
  listarUsuariosOnline: vi.fn(async () => []),
  ligarBloqueio: vi.fn(), desligarBloqueio: vi.fn(), mensagemErroControle: () => "erro",
  CONTROLE_ATUALIZACAO_INTERVALO_MS: 15000, MENSAGEM_MAX: 200, MINUTOS_OPCOES: [15, 30],
}));
const api = { buscarPreflight: vi.fn(), buscarStatus: vi.fn(), buscarHistorico: vi.fn(), buscarScriptMigration: vi.fn(), promover: vi.fn(), agendar: vi.fn(), cancelarAgendamento: vi.fn() };
vi.mock("../../lib/atualizarProducao", async (original) => ({
  ...(await original()),
  buscarPreflight: (...a) => api.buscarPreflight(...a),
  buscarStatus: (...a) => api.buscarStatus(...a),
  buscarHistorico: (...a) => api.buscarHistorico(...a),
  promover: (...a) => api.promover(...a),
}));

import AtualizarProducaoAdmin from "./AtualizarProducaoAdmin";
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const PRONTO = {
  ok: true, releaseReady: true, blockers: [], targetSha: "abcdef1234567", source: { sha: "abcdef1234567" }, destination: { sha: "1111111222222" },
  compare: { ahead: 2 }, commits: [{ sha: "a", shortSha: "a1b2c3d", message: "ui: tela nova" }], migrations: [{ file: "310_crm.sql" }],
  prodCheck: { ok: true, online: 0, checkedAt: "2026-12-13T12:00:00Z" },
};
const preflight = (extra = {}) => api.buscarPreflight.mockResolvedValue({ httpStatus: 200, body: { ...PRONTO, ...extra } });

let root, el;
const montar = async () => {
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(<AtualizarProducaoAdmin />));
  await act(async () => { await vi.advanceTimersByTimeAsync(10); });
};
beforeEach(() => {
  vi.useFakeTimers();
  Object.values(api).forEach((f) => f.mockReset());
  api.buscarStatus.mockResolvedValue({ httpStatus: 200, body: { ok: true, activeRelease: null } });
  api.buscarHistorico.mockResolvedValue({ httpStatus: 200, body: { ok: true, items: [] } });
  preflight();
});
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; document.body.innerHTML = ""; vi.useRealTimers(); });

const $ = (s) => document.querySelector(s);
const botao = (t) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === t || b.getAttribute("aria-label") === t);
const clicar = async (b) => act(async () => { b.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
const estados = () => [...document.querySelectorAll("li[data-estado]")].map((l) => l.dataset.estado);
const publicar = () => botao("Atualizar produção agora");

describe("AtualizarProducaoAdmin — Atualizar Produção (admin)", () => {
  it("libera o botão com versão pronta e ninguém na produção", async () => {
    await montar();
    expect(estados()).toEqual(["ok", "ok", "info"]);
    expect(document.body.textContent).toContain("2 alterações prontas para publicar.");
    expect(document.body.textContent).toContain("1 script(s) de banco serão aplicados");
    expect(publicar().disabled).toBe(false);
    // o agendamento não aplica scripts de banco
    expect(botao("Agendar para depois").disabled).toBe(true);
  });

  it("permite agendar quando nenhum script vai para a produção", async () => {
    preflight({ migrations: [{ file: "310_crm.sql", escopo: "hml" }] });
    await montar();
    expect(botao("Agendar para depois").disabled).toBe(false);
  });

  it("trava a publicação com usuário usando a produção", async () => {
    preflight({ prodCheck: { ok: true, online: 2 } });
    await montar();
    expect(estados()[1]).toBe("erro");
    expect(publicar().disabled).toBe(true);
    expect(botao("Agendar para depois").disabled).toBe(true);
  });

  it("trava quando a checagem de usuários falha", async () => {
    preflight({ prodCheck: { ok: false, error: "PROD_CHECK_NOT_CONFIGURED" } });
    await montar();
    expect(document.body.textContent).toContain("ainda não está configurada");
    expect(publicar().disabled).toBe(true);
  });

  it("produção em dia aparece como informação, com o botão travado", async () => {
    preflight({ releaseReady: false, blockers: [{ code: "NO_CHANGES_TO_RELEASE" }], commits: [], migrations: [], compare: { ahead: 0 } });
    await montar();
    expect(estados()[0]).toBe("info");
    expect(document.body.textContent).toContain("A produção já está igual à homologação.");
    expect(publicar().disabled).toBe(true);
  });

  it("só publica depois de confirmar", async () => {
    api.promover.mockResolvedValue({ httpStatus: 202, body: { ok: true, releaseId: "r1", status: "DISPATCHED", targetSha: PRONTO.targetSha } });
    await montar();
    await clicar(publicar());
    expect(api.promover).not.toHaveBeenCalled();
    await clicar($('[data-testid="release-confirmar"]'));
    expect(api.promover).toHaveBeenCalledWith({ targetSha: PRONTO.targetSha });
    expect(document.body.textContent).toContain("Andamento da atualização");
  });

  it("mantém o motivo da recusa na tela mesmo depois da conferência automática, até fechar", async () => {
    api.promover.mockResolvedValue({ httpStatus: 409, body: { error: "MIGRATION_SEM_ROLLBACK", file: "310_crm.sql" } });
    await montar();
    await clicar(publicar());
    await clicar($('[data-testid="release-confirmar"]'));
    expect($('[role="alert"]').textContent).toContain("não tem um bloco");
    expect($('[role="alert"]').textContent).toContain("310_crm.sql");
    await act(async () => { await vi.advanceTimersByTimeAsync(65000); });
    expect(api.buscarPreflight.mock.calls.length).toBeGreaterThan(3);
    expect($('[role="alert"]').textContent).toContain("310_crm.sql");
    await clicar(botao("Fechar aviso"));
    expect($('[role="alert"]')).toBeNull();
  });

  it("separa os detalhes em abas", async () => {
    await montar();
    expect(document.body.textContent).toContain("ui: tela nova");
    await clicar(botao("Scripts de banco (1)"));
    expect(document.body.textContent).toContain("310_crm.sql");
    expect(document.body.textContent).not.toContain("ui: tela nova");
    await clicar(botao("Histórico"));
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(api.buscarHistorico).toHaveBeenCalled();
    expect(document.body.textContent).toContain("Nenhuma publicação registrada ainda.");
  });
});

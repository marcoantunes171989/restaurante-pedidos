// @vitest-environment jsdom
// Página do administrativo "Controle de Acessos": indicadores, listas por visão e ações com confirmação.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  listarSessoesAcesso: vi.fn(), listarEventosAcesso: vi.fn(), metricasSessoesAcesso: vi.fn(), encerrarSessaoRemota: vi.fn(),
  excluirSessaoAcesso: vi.fn(), excluirEventoAcesso: vi.fn(), listarPageStaysSessao: vi.fn(), listarPermanenciaAcesso: vi.fn(),
  escutarControleAcessos: vi.fn(() => () => {}), bloquearDispositivoAcesso: vi.fn(), desbloquearDispositivoAcesso: vi.fn(),
  listarDispositivosBloqueados: vi.fn(),
}));
vi.mock("../../lib/accessControl/api.js", () => api);
const exp = vi.hoisted(() => ({ exportarEventosExcel: vi.fn(), exportarEventosPdf: vi.fn(), exportarSessoesExcel: vi.fn(), exportarSessoesPdf: vi.fn() }));
vi.mock("../../lib/accessControl/export.js", () => exp);

import ControleAcessosAdmin from "./ControleAcessosAdmin";
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const SESSAO = { id: "s1", usuarioNome: "Carla", usuarioPerfil: "Caixa", lojaNome: "Burger Station", status: "active", deviceId: "dev-1", loginAt: new Date().toISOString(), lastActivityAt: new Date().toISOString(), os: "Windows", browser: "Chrome", deviceType: "Desktop" };

let root, el;
const esperar = () => act(async () => { await new Promise((r) => setTimeout(r, 5)); });
const montar = async (props = {}) => {
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(<ControleAcessosAdmin lojaInfo={{ id: 9, nome: "Burger Station" }} {...props} />));
  await esperar();
};
beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset());
  Object.values(exp).forEach((f) => f.mockReset());
  api.escutarControleAcessos.mockReturnValue(() => {});
  api.metricasSessoesAcesso.mockResolvedValue({ online: 3, sessoesHoje: 7, tempoMedioSeg: 90, dispositivos: 2, acessosNegados: 1 });
  api.listarSessoesAcesso.mockResolvedValue({ rows: [SESSAO], total: 1 });
  api.listarEventosAcesso.mockResolvedValue({ rows: [], total: 0 });
  api.listarPageStaysSessao.mockResolvedValue([]);
  api.listarDispositivosBloqueados.mockResolvedValue({ rows: [{ id: 4, deviceLabel: "Tablet Mesa 1", motivo: "Perdido" }], total: 1 });
  for (const f of [api.encerrarSessaoRemota, api.excluirSessaoAcesso, api.bloquearDispositivoAcesso, api.desbloquearDispositivoAcesso, api.excluirEventoAcesso]) f.mockResolvedValue();
});
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; document.body.innerHTML = ""; });

const botao = (t) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === t || b.getAttribute("aria-label") === t);
const clicar = async (b) => { await act(async () => { b.dispatchEvent(new MouseEvent("click", { bubbles: true })); }); await esperar(); };
const linhas = () => [...document.querySelectorAll('[data-testid="acesso-linha"]')].map((l) => l.textContent);
const confirmar = () => document.querySelector('[data-testid="acesso-confirmar"]');

describe("ControleAcessosAdmin — Controle de Acessos (admin)", () => {
  it("mostra os indicadores e quem está online na empresa em foco", async () => {
    await montar();
    expect(document.querySelector('[data-testid="acessos-indicadores"]').textContent).toContain("Online agora3");
    expect(linhas()[0]).toContain("Carla");
    expect(linhas()[0]).toContain("Caixa · Burger Station");
    expect(api.listarSessoesAcesso.mock.calls[0][0]).toMatchObject({ modo: "online", lojaId: 9 });
  });

  it("excluir um registro só depois de confirmar", async () => {
    await montar();
    await clicar(botao("Excluir registro de Carla"));
    await clicar(botao("Cancelar"));
    expect(api.excluirSessaoAcesso).not.toHaveBeenCalled();
    await clicar(botao("Excluir registro de Carla"));
    await clicar(confirmar());
    expect(api.excluirSessaoAcesso).toHaveBeenCalledWith("s1");
    expect(confirmar()).toBeNull();
  });

  it("pelo detalhe, encerra a sessão com confirmação", async () => {
    await montar();
    await clicar(botao("Ver detalhes de Carla"));
    await clicar(botao("Encerrar sessão remotamente"));
    expect(api.encerrarSessaoRemota).not.toHaveBeenCalled();
    await clicar(confirmar());
    expect(api.encerrarSessaoRemota).toHaveBeenCalledWith("s1");
  });

  it("bloqueia o aparelho com o motivo digitado", async () => {
    await montar();
    await clicar(botao("Ver detalhes de Carla"));
    await clicar(botao("Bloquear este dispositivo"));
    const campo = document.querySelector('input[name="motivo"]');
    expect(campo.value).toBe("Bloqueado pelo administrador");
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(campo, "Aparelho perdido");
      campo.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await clicar(confirmar());
    expect(api.bloquearDispositivoAcesso.mock.calls[0][0]).toMatchObject({ deviceId: "dev-1", motivo: "Aparelho perdido" });
  });

  it("desbloqueia pela visão Bloqueados", async () => {
    await montar();
    await clicar(botao("Bloqueados"));
    expect(linhas()[0]).toContain("Tablet Mesa 1");
    await clicar(botao("Desbloquear"));
    await clicar(confirmar());
    expect(api.desbloquearDispositivoAcesso).toHaveBeenCalledWith(4);
  });

  it("a exportação de Segurança leva só a empresa em foco", async () => {
    await montar();
    await clicar(botao("Segurança"));
    api.listarEventosAcesso.mockClear();
    await clicar(botao("Exportar Excel"));
    expect(api.listarEventosAcesso.mock.calls[0][0]).toMatchObject({ lojaId: 9, limit: 500 });
    expect(exp.exportarEventosExcel).toHaveBeenCalled();
  });
});

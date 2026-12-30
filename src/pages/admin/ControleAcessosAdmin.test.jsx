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

  it("cada visão consulta a sua fonte com a empresa em foco e a página", async () => {
    api.listarPermanenciaAcesso.mockResolvedValue({ rows: [], total: 0 });
    await montar();
    expect(api.listarSessoesAcesso.mock.calls[0][0]).toEqual({ modo: "online", busca: null, status: null, lojaId: 9, desde: null, ate: null, deviceType: null, limit: 10, offset: 0 });
    expect(api.metricasSessoesAcesso.mock.calls[0][0]).toEqual({ desde: expect.any(String), ate: expect.any(String), lojaId: 9 });
    expect(api.listarEventosAcesso.mock.calls[0][0]).toMatchObject({ lojaId: 9, limit: 8, offset: 0 });
    await clicar(botao("Permanência"));
    expect(api.listarPermanenciaAcesso).toHaveBeenLastCalledWith({ agrupar: "tela", desde: expect.any(String), ate: expect.any(String), lojaId: 9, limit: 10, offset: 0 });
    await clicar(botao("Bloqueados"));
    expect(api.listarDispositivosBloqueados).toHaveBeenLastCalledWith({ lojaId: 9, somenteAtivos: true, limit: 10, offset: 0 });
    expect(api.escutarControleAcessos).toHaveBeenLastCalledWith(expect.any(Function), { lojaId: 9 });
    await clicar(botao("Exportar Excel"));
    expect(api.listarSessoesAcesso).toHaveBeenLastCalledWith({ modo: "historico", busca: null, status: null, lojaId: 9, desde: null, ate: null, deviceType: null, limit: 500, offset: 0 });
  });

  it("pagina para frente e para trás", async () => {
    api.listarSessoesAcesso.mockResolvedValue({ rows: [SESSAO], total: 25 });
    await montar();
    expect(document.body.textContent).toContain("25 registro(s) · página 1 de 3");
    await clicar(botao("Próxima"));
    expect(api.listarSessoesAcesso).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 10 }));
    expect(document.body.textContent).toContain("página 2 de 3");
    await clicar(botao("Anterior"));
    expect(api.listarSessoesAcesso).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 0 }));
  });

  it("explica a migration que falta, no carregamento e nas ações", async () => {
    api.listarSessoesAcesso.mockRejectedValueOnce(new Error("relation x does not exist"));
    await montar();
    const alerta = () => document.querySelector('[role="alert"]').textContent;
    expect(alerta()).toBe("Módulo ainda não disponível. Aplique as atualizações 098–103 do banco.");
    await clicar(botao("Histórico"));
    const falha = new Error("function y does not exist");
    api.excluirSessaoAcesso.mockRejectedValueOnce(falha);
    await clicar(botao("Excluir registro de Carla"));
    await clicar(confirmar());
    expect(alerta()).toBe("Para excluir, aplique a atualização 100 do banco.");
    api.encerrarSessaoRemota.mockRejectedValueOnce(falha);
    await clicar(botao("Ver detalhes de Carla"));
    await clicar(botao("Encerrar sessão remotamente"));
    await clicar(confirmar());
    expect(alerta()).toBe("Para encerrar remotamente, aplique a atualização 099 do banco.");
    api.bloquearDispositivoAcesso.mockRejectedValueOnce(new Error("sem permissão"));
    await clicar(botao("Bloquear este dispositivo"));
    await clicar(confirmar());
    expect(alerta()).toBe("sem permissão");
    api.bloquearDispositivoAcesso.mockRejectedValueOnce(falha);
    await clicar(botao("Bloquear este dispositivo"));
    await clicar(confirmar());
    expect(alerta()).toBe("Para bloquear dispositivos, aplique a atualização 101 do banco.");
  });

  it("envia os dados da sessão ao bloquear e muda para Bloqueados", async () => {
    await montar();
    await clicar(botao("Ver detalhes de Carla"));
    expect(api.listarEventosAcesso).toHaveBeenCalledWith({ sessionId: "s1", limit: 30 });
    expect(api.listarPageStaysSessao).toHaveBeenCalledWith("s1", 40);
    await clicar(botao("Bloquear este dispositivo"));
    await clicar(confirmar());
    expect(api.bloquearDispositivoAcesso).toHaveBeenCalledWith({ deviceId: "dev-1", sessionId: "s1", userId: undefined, lojaId: undefined, motivo: "Bloqueado pelo administrador", deviceLabel: expect.any(String), os: "Windows", browser: "Chrome", ip: undefined });
    expect(linhas()[0]).toContain("Tablet Mesa 1");
    expect(document.querySelector('[role="status"]').textContent).toBe("Dispositivo bloqueado. Sessões ativas foram encerradas imediatamente.");
    expect(botao("Encerrar sessão remotamente")).toBeUndefined();
  });

  it("exclui um evento de segurança", async () => {
    api.listarEventosAcesso.mockResolvedValue({ rows: [{ id: "e1", eventType: "LOGIN_DENIED", usuarioNome: "Zé", createdAt: new Date().toISOString() }], total: 1 });
    await montar();
    expect(document.querySelector('[aria-label="Alertas"]').textContent).toContain("Alertas nas últimas 24h: 1");
    await clicar(botao("Ver em Segurança"));
    await clicar(document.querySelector('[data-testid="acesso-linha"] button'));
    await clicar(confirmar());
    expect(api.excluirEventoAcesso).toHaveBeenCalledWith("e1");
    expect(document.querySelector('[role="status"]').textContent).toBe("Evento excluído.");
  });

  it("PDF da permanência abre a janela de impressão; Excel só avisa", async () => {
    api.listarPermanenciaAcesso.mockResolvedValue({ rows: [{ id: "p", rotulo: "<x>", tempoMs: 60000, visitas: 2, usuarios: 1 }], total: 1 });
    const escrito = [];
    const abrir = vi.spyOn(window, "open").mockReturnValue({ document: { write: (h) => escrito.push(h), close() {} } });
    await montar();
    await clicar(botao("Permanência"));
    await clicar(botao("Exportar Excel"));
    expect(exp.exportarSessoesExcel).not.toHaveBeenCalled();
    expect(document.querySelector('[role="status"]').textContent).toBe("Exportação de permanência: use PDF nesta aba por enquanto.");
    await clicar(botao("Exportar PDF"));
    expect(abrir).toHaveBeenCalledWith("", "_blank", "width=1100,height=800");
    expect(escrito[0]).toContain("Permanência de acesso — Burger Station");
    expect(escrito[0]).toContain("Agrupado por tela · 1 item(ns)");
    expect(escrito[0]).toContain("&lt;x>");
    abrir.mockReturnValue(null);
    await clicar(botao("Exportar PDF"));
    expect(document.querySelector('[role="alert"]').textContent).toBe("Permita pop-ups para gerar o PDF.");
    abrir.mockRestore();
  });

  it("tempo real: marca Ao vivo e recarrega uma vez, sem Carregando…", async () => {
    await montar();
    expect(document.body.textContent).not.toContain("Ao vivo");
    const aviso = api.escutarControleAcessos.mock.calls[0][0];
    api.listarSessoesAcesso.mockClear();
    await act(async () => { aviso(); aviso(); });
    expect(document.body.textContent).toContain("Ao vivo");
    expect(api.listarSessoesAcesso).not.toHaveBeenCalled();
    await act(async () => { await new Promise((r) => setTimeout(r, 500)); });
    expect(api.listarSessoesAcesso).toHaveBeenCalledTimes(1);
    expect(document.body.textContent).not.toContain("Carregando…");
  });

  it("trocar a empresa em foco reinscreve a escuta e recarrega para a nova loja", async () => {
    await montar();
    await act(async () => root.render(<ControleAcessosAdmin lojaInfo={{ id: 3, nome: "Outra Loja" }} />));
    await esperar();
    expect(api.escutarControleAcessos).toHaveBeenLastCalledWith(expect.any(Function), { lojaId: 3 });
    expect(api.listarSessoesAcesso).toHaveBeenLastCalledWith(expect.objectContaining({ lojaId: 3 }));
    expect(document.body.textContent).toContain("Sessões e aparelhos de Outra Loja");
  });

  it("mudar o filtro volta à primeira página; Limpar filtros restaura o padrão", async () => {
    api.listarSessoesAcesso.mockResolvedValue({ rows: [SESSAO], total: 45 });
    await montar();
    await clicar(botao("Próxima"));
    expect(document.body.textContent).toContain("página 2 de 5");
    await clicar(botao("Histórico"));
    expect(document.body.textContent).toContain("página 1 de 5");
    await clicar(botao("Filtros"));
    const situacao = [...document.querySelectorAll("label")].find((l) => l.textContent.startsWith("Situação")).querySelector("select");
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(situacao, "inativo");
      situacao.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await esperar();
    expect(api.listarSessoesAcesso).toHaveBeenLastCalledWith(expect.objectContaining({ modo: "historico", status: "inativo", offset: 0 }));
    await clicar(botao("Limpar filtros"));
    expect(api.listarSessoesAcesso).toHaveBeenLastCalledWith(expect.objectContaining({ status: null, limit: 10 }));
  });

  it("falha numa recarga silenciosa não mostra erro nem apaga a lista", async () => {
    await montar();
    const aviso = api.escutarControleAcessos.mock.calls[0][0];
    api.listarSessoesAcesso.mockRejectedValueOnce(new Error("rede caiu"));
    await act(async () => { aviso(); await new Promise((r) => setTimeout(r, 500)); });
    expect(document.querySelector('[role="alert"]')).toBeNull();
    expect(linhas()[0]).toContain("Carla");
  });

  it("PDF e Excel das sessões usam a visão atual", async () => {
    exp.exportarSessoesPdf.mockReturnValue(false);
    await montar();
    await clicar(botao("Exportar Excel"));
    expect(exp.exportarSessoesExcel).toHaveBeenCalledWith([SESSAO], { aba: "online" });
    await clicar(botao("Exportar PDF"));
    expect(exp.exportarSessoesPdf).toHaveBeenCalledWith([SESSAO], { aba: "online", empresa: "Burger Station" });
    expect(document.querySelector('[role="alert"]').textContent).toBe("Permita pop-ups para gerar o PDF / impressão.");
  });
});

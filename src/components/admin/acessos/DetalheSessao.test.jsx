// @vitest-environment jsdom
// Janela de detalhe da sessão: dados, listas e botões conforme o estado.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import DetalheSessao from "./DetalheSessao.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root, el;
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; document.body.innerHTML = ""; });
const montar = (props) => {
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  act(() => root.render(<DetalheSessao aberto eventos={[]} pageStays={[]} onFechar={() => {}} {...props} />));
};
const texto = () => document.body.textContent;
const botao = (t) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === t);

describe("DetalheSessao", () => {
  it("fechada ou sem sessão não desenha nada", () => {
    montar({ sessao: null });
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    act(() => root.render(<DetalheSessao aberto={false} sessao={{ id: 1 }} />));
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("sessão encerrada sem aparelho: avisa e só permite excluir", () => {
    const onExcluir = vi.fn();
    montar({ sessao: { id: 1, status: "closed" }, onExcluir });
    expect(texto()).toContain("Usuário");
    expect(texto()).toContain("Perfil—");
    expect(texto()).toContain("ID aparelho—");
    expect(texto()).toContain("Sem ID de aparelho nesta sessão");
    expect(texto()).not.toContain("Encerrar derruba");
    expect(texto()).toContain("Nenhuma permanência registrada nesta sessão.");
    expect(texto()).toContain("Nenhum evento registrado.");
    expect(botao("Bloquear este dispositivo")).toBeUndefined();
    expect(botao("Encerrar sessão remotamente")).toBeUndefined();
    act(() => botao("Excluir registro").click());
    expect(onExcluir).toHaveBeenCalled();
  });

  it("sessão ativa com aparelho: mostra tudo e as três ações", () => {
    const onEncerrar = vi.fn(), onBloquear = vi.fn();
    montar({
      sessao: { id: 1, status: "active", usuarioNome: "Carla", deviceId: "a".repeat(30), browser: "Chrome", browserVersion: "1", isPwa: true },
      pageStays: [{ id: 1, screenKey: "caixa", durationMs: 120000, startedAt: "2026-01-01T12:00:00Z" }],
      eventos: [{ id: 2, eventType: "LOGIN", description: "ok", createdAt: "2026-01-01T12:00:00Z" }],
      onEncerrar, onBloquear,
    });
    expect(texto()).toContain("Encerrar derruba a sessão no aparelho na hora.");
    expect(texto()).toContain(`ID aparelho${"a".repeat(18)}…`);
    expect(texto()).toContain("NavegadorChrome 1");
    expect(texto()).toContain("AplicaçãoPWA");
    expect(texto()).toContain("caixa2min");
    expect(texto()).toContain("em andamento");
    expect(texto()).toContain("— ok");
    act(() => botao("Encerrar sessão remotamente").click());
    act(() => botao("Bloquear este dispositivo").click());
    expect(onEncerrar).toHaveBeenCalled();
    expect(onBloquear).toHaveBeenCalled();
  });

  it("com uma ação em andamento, todos os botões travam e mudam o texto", () => {
    montar({ sessao: { id: 1, status: "active", deviceId: "d" }, excluindo: true });
    expect(botao("Excluindo…").disabled).toBe(true);
    expect(botao("Bloquear este dispositivo").disabled).toBe(true);
    expect(botao("Encerrar sessão remotamente").disabled).toBe(true);
    act(() => root.render(<DetalheSessao aberto sessao={{ id: 1, status: "active", deviceId: "d" }} eventos={[]} pageStays={[]} bloqueando encerrando onFechar={() => {}} />));
    expect(botao("Bloqueando…")).toBeDefined();
    expect(botao("Encerrando…")).toBeDefined();
  });
});

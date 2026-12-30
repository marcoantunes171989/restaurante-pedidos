// @vitest-environment jsdom
// Página do administrativo "Auditoria": números, filtros, ordenação, paginação, detalhe e marcação.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import AuditoriaAdmin from "./AuditoriaAdmin";
import { classificarRisco, mapearEvento } from "../../lib/auditoria.js";
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const agora = Date.now();
const LOGS = [
  { id: 1, acao: "login", usuarioNome: "Carla Souza", usuarioPerfil: "Caixa", criadoEmISO: new Date(agora - 3600e3).toISOString(), ipOrigem: "201.0.0.1" },
  { id: 2, acao: "alterar_plano", usuarioNome: "Ana", entidade: "assinatura", entidadeId: 9, dadosAnteriores: { plano: "Start" }, dadosNovos: { plano: "Prime" }, criadoEmISO: new Date(agora - 7200e3).toISOString() },
];

let root, el;
const montar = async (props = {}) => {
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(<AuditoriaAdmin logs={LOGS} {...props} />));
};
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; document.body.innerHTML = ""; });

const botao = (t) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === t);
const clicar = async (b) => act(async () => { b.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
const linhas = () => [...document.querySelectorAll('[data-testid="evento-linha"]')].map((l) => l.textContent);
const escolher = async (rotulo, valor) => act(async () => {
  const s = document.querySelector(`select[aria-label="${rotulo}"]`);
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(s, valor);
  s.dispatchEvent(new Event("change", { bubbles: true }));
});

describe("AuditoriaAdmin — Auditoria Gerencial (admin)", () => {
  it("mostra os números e os eventos do mais recente para o mais antigo", async () => {
    await montar();
    const numeros = document.querySelector('[data-testid="auditoria-numeros"]').textContent;
    expect(numeros).toContain("Eventos2");
    expect(numeros).toContain("Ações críticas1");
    expect(linhas()[0]).toContain("Login realizado");
    expect(linhas()[1]).toContain("plano alterado de Start para Prime");
  });

  it("ordena por risco e filtra", async () => {
    await montar();
    await escolher("Ordenar por", "risco");
    expect(linhas()[0]).toContain("Plano alterado");
    await clicar(botao("Filtros"));
    await escolher("Usuário", "Carla Souza");
    expect(linhas()).toHaveLength(1);
    await clicar(botao("Limpar filtros"));
    expect(linhas()).toHaveLength(2);
  });

  it("abre o detalhe e marca como analisado", async () => {
    const marcar = vi.fn(async () => {});
    await montar({ onMarcarAnalisado: marcar });
    await clicar(document.querySelector('[data-testid="evento-linha"] button'));
    await clicar(botao("Marcar como analisado"));
    expect(marcar).toHaveBeenCalledWith(1);
    expect(botao("Analisado").disabled).toBe(true);
  });

  it("avisa quando não consegue atualizar", async () => {
    await montar({ onAtualizar: async () => { throw new Error("falha"); } });
    await clicar(botao("Atualizar"));
    expect(document.querySelector('[role="alert"]').textContent).toContain("Não foi possível carregar");
  });

  it("pagina de 10 em 10", async () => {
    await montar({ logs: Array.from({ length: 23 }, (_, i) => ({ ...LOGS[0], id: i + 1 })) });
    expect(linhas()).toHaveLength(10);
    await clicar(botao("Próxima"));
    expect(document.querySelector('[data-testid="auditoria-pagina"]').textContent).toBe("11–20 de 23 eventos");
  });

  it("classifica o risco e monta o evento a partir do registro do banco", () => {
    expect(classificarRisco("login")).toBe("baixo");
    expect(classificarRisco("exclusão de usuário")).toBe("critico");
    const e = mapearEvento({ id: 7, acao: "cancelar", entidade: "pedido", criadoEmISO: "2026-12-01T10:00:00Z", userAgent: "Mozilla iPhone Mobile Safari" });
    expect(e).toMatchObject({ codigo: "EVT-2026-000007", risco: "alto", dispositivo: "Mobile", navegador: "Safari" });
  });
});

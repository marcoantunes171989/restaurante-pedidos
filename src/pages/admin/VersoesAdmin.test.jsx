// @vitest-environment jsdom
// Página do administrativo "Controle de Versões": resumo, filtros, renomear e remover aparelho.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  fetchDispositivos: vi.fn(), escutarDispositivos: vi.fn(() => () => {}), renomearDispositivo: vi.fn(), removerDispositivo: vi.fn(),
}));
vi.mock("../../lib/supabase", () => api);

import VersoesAdmin from "./VersoesAdmin";
import { tempoRelativo } from "../../lib/tempoRelativo.js";
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const APARELHOS = [
  { deviceId: "a", nome: "Caixa 1", versao: "abc1234", standalone: true, lojaId: 9, userEmail: "caixa@exemplo.test", ultimaAtividade: new Date().toISOString() },
  { deviceId: "b", nome: "", versao: "velha00", standalone: false, lojaId: 10, userEmail: "", ultimaAtividade: null },
];

let root, el;
const montar = async (props = {}) => {
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(<VersoesAdmin lojas={[{ id: 9, nome: "Burger Station" }, { id: 10, nome: "Pizzaria" }]} {...props} />));
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
};
beforeEach(() => {
  Object.values(api).forEach((f) => f.mockClear());
  api.fetchDispositivos.mockResolvedValue(APARELHOS);
  vi.stubGlobal("fetch", vi.fn(async () => ({ text: async () => 'const APP_VERSION = "abc1234";' })));
});
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const $ = (s) => document.querySelector(s);
const linhas = () => [...document.querySelectorAll('[data-testid="aparelho-linha"]')].map((l) => l.textContent);
const botao = (t) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === t || b.getAttribute("aria-label") === t);
const clicar = async (b) => act(async () => { b.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
const digitar = async (campo, valor) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(campo, valor);
  campo.dispatchEvent(new Event("input", { bubbles: true }));
});

describe("VersoesAdmin — Controle de Versões (admin)", () => {
  it("compara cada aparelho com a versão publicada no sw.js", async () => {
    await montar();
    expect($('[data-testid="versoes-resumo"]').textContent).toContain("abc1234");
    expect($('[data-testid="versoes-resumo"]').textContent).toContain("1 de 2");
    expect(linhas()[0]).toContain("Atualizado");
    expect(linhas()[0]).toContain("Burger Station · App instalado, versão abc1234");
    expect(linhas()[1]).toContain("Aparelho sem nome");
    expect(linhas()[1]).toContain("Desatualizado");
  });

  it("filtra por situação e pela busca", async () => {
    await montar();
    await clicar(botao("Desatualizados1"));
    expect(linhas()).toHaveLength(1);
    expect(linhas()[0]).toContain("Pizzaria");
    await clicar(botao("Todos2"));
    await digitar($('input[aria-label="Buscar aparelho"]'), "burger");
    expect(linhas()).toHaveLength(1);
    await digitar($('input[aria-label="Buscar aparelho"]'), "nada disso");
    expect(document.body.textContent).toContain("Nenhum aparelho encontrado.");
  });

  it("quem não é administrador geral vê só os aparelhos da sua empresa", async () => {
    await montar({ lojaFiltro: 9 });
    expect(linhas()).toHaveLength(1);
    expect($('[data-testid="versoes-resumo"]').textContent).toContain("1 de 1");
  });

  it("renomeia o aparelho e mostra o erro quando não dá", async () => {
    api.renomearDispositivo.mockRejectedValueOnce(new Error("Sem permissão")).mockResolvedValueOnce();
    await montar();
    await clicar(botao("Renomear Caixa 1"));
    await digitar($('input[aria-label="Nome do aparelho"]'), "  Caixa da frente ");
    await clicar(botao("Salvar"));
    expect($('[role="alert"]').textContent).toBe("Sem permissão");
    await clicar(botao("Salvar"));
    expect(api.renomearDispositivo).toHaveBeenLastCalledWith("a", "Caixa da frente");
    expect($('input[aria-label="Nome do aparelho"]')).toBeNull();
  });

  it("só remove depois de confirmar", async () => {
    api.removerDispositivo.mockResolvedValue();
    await montar();
    await clicar(botao("Remover Caixa 1"));
    expect(document.body.textContent).toContain("Remover aparelho?");
    await clicar(botao("Cancelar"));
    expect(api.removerDispositivo).not.toHaveBeenCalled();
    await clicar(botao("Remover Caixa 1"));
    await clicar($('[data-testid="aparelho-remover-confirmar"]'));
    expect(api.removerDispositivo).toHaveBeenCalledWith("a");
    expect($('[data-testid="aparelho-remover-confirmar"]')).toBeNull();
  });

  it("mostra 20 por página e volta à primeira ao buscar", async () => {
    api.fetchDispositivos.mockResolvedValue(Array.from({ length: 45 }, (_, i) => ({ ...APARELHOS[0], deviceId: `d${i}`, nome: `Aparelho ${i + 1}` })));
    await montar();
    expect(linhas()).toHaveLength(20);
    expect(botao("Anterior").disabled).toBe(true);
    await clicar(botao("Próxima"));
    await clicar(botao("Próxima"));
    expect(linhas()).toHaveLength(5);
    expect($('[data-testid="versoes-pagina"]').textContent).toBe("Página 3 de 3 · 45 aparelhos");
    await digitar($('input[aria-label="Buscar aparelho"]'), "aparelho 4");
    expect(linhas()[0]).toContain("Aparelho 4");
    expect($('[data-testid="versoes-pagina"]')).toBeNull();
  });

  it("Atualizar lista busca de novo", async () => {
    await montar();
    api.fetchDispositivos.mockResolvedValueOnce([APARELHOS[0]]);
    await clicar(botao("Atualizar lista"));
    expect(linhas()).toHaveLength(1);
  });
});

describe("tempoRelativo", () => {
  it("escreve o tempo passado em minutos, horas e dias", () => {
    const atras = (min) => new Date(Date.now() - min * 60000).toISOString();
    expect(tempoRelativo(null)).toBe("—");
    expect(tempoRelativo(atras(0))).toBe("agora");
    expect(tempoRelativo(atras(5))).toBe("há 5 min");
    expect(tempoRelativo(atras(125))).toBe("há 2h 05min");
    expect(tempoRelativo(atras(3 * 24 * 60))).toBe("há 3 dia(s)");
  });
});

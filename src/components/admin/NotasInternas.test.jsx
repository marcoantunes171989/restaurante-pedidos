// @vitest-environment jsdom  -- DOM simulado para montar o componente
import { act } from 'react';
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import NotasInternas from "./NotasInternas";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root; let container;
afterEach(() => { act(() => root?.unmount()); container?.remove(); root = null; });

const notasIniciais = [{ id: 2, autor: "Carla", texto: "Prometi 10% de desconto", criado_em: "2026-12-10T15:00:00Z" }, { id: 1, autor: "Rafael", texto: "Cliente alérgico a amendoim", criado_em: "2026-12-09T15:00:00Z" }];
const apiFalsa = (over = {}) => ({
  notas: vi.fn().mockResolvedValue(notasIniciais),
  notaSalvar: vi.fn().mockResolvedValue({ ok: true, nota: { id: 3, autor: "Carla", texto: "Passei para o gerente", criado_em: "2026-12-10T16:00:00Z" } }),
  notaRemover: vi.fn().mockResolvedValue({ ok: true }), ...over,
});
async function montar(api, props = {}) {
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
  await act(async () => { root.render(<NotasInternas lojaId={9} conversaId={5} api={api} nomeUsuario="Carla" {...props} />); });
  await act(async () => {});
}
const botao = (t) => [...container.querySelectorAll("button")].find((b) => b.textContent.includes(t));
async function digitar(el, valor) {
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(el, valor); el.dispatchEvent(new Event("input", { bubbles: true })); });
}

describe("NotasInternas", () => {
  it("lista as notas com autor e avisa que só a equipe vê", async () => {
    await montar(apiFalsa());
    expect(container.textContent).toContain("Anotações da equipe");
    expect(container.querySelector("textarea").placeholder).toBe("O cliente não vê");
    expect(container.textContent).toContain("Prometi 10% de desconto");
    expect(container.textContent).toContain("Rafael");
  });
  it("adiciona uma nota (autor = usuário) e ela aparece no topo", async () => {
    const api = apiFalsa();
    await montar(api);
    expect(botao("Anotar").disabled).toBe(true);
    await digitar(container.querySelector("textarea"), "Passei para o gerente");
    await act(async () => { botao("Anotar").click(); });
    expect(api.notaSalvar).toHaveBeenCalledWith(9, { conversaId: 5, texto: "Passei para o gerente", autor: "Carla" });
    expect(container.querySelector('ul[aria-label="Lista de notas"] li').textContent).toContain("Passei para o gerente");
    expect(container.querySelector("textarea").value).toBe("");
  });
  it("apagar pede confirmação", async () => {
    const api = apiFalsa();
    await montar(api);
    await act(async () => { container.querySelector('button[aria-label="Apagar nota"]').click(); });
    expect(api.notaRemover).not.toHaveBeenCalled();
    await act(async () => { botao("Confirmar").click(); });
    expect(api.notaRemover).toHaveBeenCalledWith(9, 2);
    expect(container.textContent).not.toContain("Prometi 10% de desconto");
  });
  it("erro ao salvar mostra aviso e mantém o texto", async () => {
    await montar(apiFalsa({ notaSalvar: vi.fn().mockRejectedValue(new Error("Falta a atualização 315 do banco neste ambiente.")) }));
    await digitar(container.querySelector("textarea"), "algo");
    await act(async () => { botao("Anotar").click(); });
    expect(container.textContent).toContain("Falta a atualização 315");
    expect(container.querySelector("textarea").value).toBe("algo");
  });
  it("sem a 315 (notas devolve null) ou sem api o bloco se esconde", async () => {
    await montar(apiFalsa({ notas: vi.fn().mockResolvedValue(null) }));
    expect(container.querySelector('[data-testid="notas-internas"]')).toBeNull();
    act(() => root.unmount()); container.remove();
    await montar({});
    expect(container.querySelector('[data-testid="notas-internas"]')).toBeNull();
  });
});

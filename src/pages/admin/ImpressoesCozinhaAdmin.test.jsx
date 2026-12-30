// @vitest-environment jsdom
// Painel "Impressões Setores": contadores, filtros, paginação e ações de cada fila.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const cupons = vi.hoisted(() => ({ imprimirFilaProducao: vi.fn() }));
vi.mock("../pdv/pdvCuponsTermicos", () => cupons);

import ImpressoesCozinhaAdmin from "./ImpressoesCozinhaAdmin";
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root, el;
beforeEach(() => { cupons.imprimirFilaProducao.mockReset().mockResolvedValue(true); });
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; });
const montar = (props) => {
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  act(() => root.render(<ImpressoesCozinhaAdmin {...props} />));
};
const botao = (t) => [...el.querySelectorAll("button")].find((b) => b.textContent.trim() === t || b.getAttribute("aria-label") === t || (b.hasAttribute("aria-pressed") && b.textContent.startsWith(t)));
const clicar = (b) => act(async () => { b.click(); });
const job = (id, extra) => ({ id, status: "pendente", setorNome: `Setor ${id}`, pedidoId: `P${id}`, ...extra });
const cartoes = () => el.querySelectorAll('ul[aria-label="Impressões"] > li');

describe("ImpressoesCozinhaAdmin", () => {
  it("conta, avisa o que precisa de manutenção e filtra", async () => {
    montar({
      impressoes: [
        job(1),
        job(2, { status: "erro", erroMsg: "sem papel", mesa: "Mesa 3", comanda: "H-1", impressoraNome: "Bar", origem: "tablet", itens: [{ quantity: 2, name: "Suco" }] }),
        job(3, { status: "impresso" }),
        job(4, { status: "reimpresso" }),
      ],
      categorias: ["a", "b", "c", "d", "e"].map((nome, id) => ({ id, nome })),
    });
    const texto = el.textContent;
    expect(texto).toContain("Atenção2");
    expect(texto).toContain("Impressas2");
    expect(texto).toContain("2 impressão(ões) pendente(s) ou com erro");
    expect(texto).toContain("Nenhuma impressora ativa");
    expect(texto).toContain("Categorias sem impressora: a, b, c, d e mais 1.");
    expect(texto).toContain("Mesa Nº 3 · Comanda Nº H-1 · — · Imp.: Bar · Origem: tablet");
    expect(texto).toContain("2x Suco");
    expect(texto).toContain("sem papel");
    expect(cartoes()).toHaveLength(2);
    await clicar(botao("Impressas"));
    expect(cartoes()).toHaveLength(2); // impressa e reimpressa, igual à quantidade do filtro
    await clicar(botao("Todas"));
    expect(cartoes()).toHaveLength(4);
  });

  it("vazio, e Atualizar chama a recarga", async () => {
    const onRecarregar = vi.fn();
    montar({ impressoras: [{ id: 1 }], onRecarregar });
    expect(el.textContent).toContain("Nada pendente neste filtro");
    expect(el.textContent).not.toContain("Manutenção necessária");
    await clicar(botao("Atualizar"));
    expect(onRecarregar).toHaveBeenCalledWith();
  });

  it("pagina de 10 em 10 e volta à primeira ao trocar o filtro", async () => {
    montar({ impressoes: Array.from({ length: 23 }, (_, i) => job(i + 1)) });
    expect(el.textContent).toContain("1–10 de 23 impressões · página 1/3");
    await clicar(botao("Próxima ›"));
    await clicar(botao("3"));
    expect(cartoes()).toHaveLength(3);
    await clicar(botao("‹ Anterior"));
    expect(el.textContent).toContain("página 2/3");
    await clicar(botao("Todas"));
    expect(el.textContent).toContain("página 1/3");
  });

  it("reimprimir, marcar impresso e cancelar gravam o status certo", async () => {
    const atualizar = vi.fn(async () => {});
    const lojaInfo = { id: 9 };
    const fila = job(1, { tentativas: 1 });
    montar({ impressoes: [fila], lojaInfo, onAtualizarStatus: atualizar });
    await clicar(botao("Reimprimir"));
    expect(cupons.imprimirFilaProducao).toHaveBeenCalledWith(fila, { lojaInfo });
    expect(atualizar).toHaveBeenLastCalledWith(1, { status: "impresso", tentativas: 2, precisaIntervencao: false });
    cupons.imprimirFilaProducao.mockResolvedValue(false);
    await clicar(botao("Reimprimir"));
    expect(atualizar).toHaveBeenLastCalledWith(1, { status: "erro", erroMsg: "Pop-up bloqueado ou impressão cancelada. Permita pop-ups e tente de novo.", tentativas: 2, precisaIntervencao: true });
    await clicar(botao("Marcar impresso"));
    expect(atualizar).toHaveBeenLastCalledWith(1, { status: "impresso", precisaIntervencao: false, tentativas: 2 });
    await clicar(botao("Cancelar"));
    expect(atualizar).toHaveBeenLastCalledWith(1, { status: "cancelado", precisaIntervencao: false });
  });

  it("fila já impressa vira reimpressa; enquanto processa, o botão trava", async () => {
    let liberar;
    cupons.imprimirFilaProducao.mockReturnValue(new Promise((r) => { liberar = r; }));
    const atualizar = vi.fn(async () => {});
    montar({ impressoes: [job(1, { status: "impresso", precisaIntervencao: true })], onAtualizarStatus: atualizar });
    expect(botao("Marcar impresso")).toBeUndefined();
    expect(botao("Cancelar")).toBeUndefined();
    await clicar(botao("Reimprimir"));
    expect(botao("…").disabled).toBe(true);
    await act(async () => liberar(true));
    expect(atualizar).toHaveBeenCalledWith(1, { status: "reimpresso", tentativas: 1, precisaIntervencao: false });
    expect(botao("Reimprimir").disabled).toBe(false);
  });
});

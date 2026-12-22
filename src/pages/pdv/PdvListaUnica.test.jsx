// @vitest-environment jsdom
// Achado testando em homologação: o campo de busca (seção 5 da V3, "Localizar
// pedido") não filtrava a lista — era puramente visual, sem lógica ligada.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import PdvListaUnica from "./PdvListaUnica";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el;
const CONTAS = [
  { key: "p1", mesa: "Mesa 01", cliente: "João Teste", comandas: [], total: 53.79, pedidosIds: ["P1"] },
  { key: "p2", mesa: "Mesa 04", cliente: "", comandas: [], total: 20.79, pedidosIds: ["P2"] },
];
const montar = async (props) => {
  el = document.createElement("div");
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<PdvListaUnica contas={CONTAS} onSelecionar={vi.fn()} {...props} />));
};
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; });

describe("PdvListaUnica — busca filtra a lista (seção 5 da V3)", () => {
  it("sem busca, mostra todas as contas", async () => {
    await montar({ busca: "" });
    expect(el.textContent).toContain("Mesa 01");
    expect(el.textContent).toContain("Mesa 04");
  });

  it("buscando por nome do cliente, mostra só a conta correspondente", async () => {
    await montar({ busca: "João" });
    expect(el.textContent).toContain("Mesa 01");
    expect(el.textContent).not.toContain("Mesa 04");
  });

  it("buscando por número da mesa, mostra só a conta correspondente", async () => {
    await montar({ busca: "Mesa 04" });
    expect(el.textContent).toContain("Mesa 04");
    expect(el.textContent).not.toContain("Mesa 01");
  });

  it("buscando só por número: 2, 02 e 0002 acham a comanda 2, a mesa 2 e o pedido 2 (zeros não contam)", async () => {
    const contas = [
      { key: "a", mesa: "Mesa 31", cliente: "Ana", comandas: ["HAM-000002"], total: 10, pedidosIds: ["A"], pedidos: [{ id: "PED-1", numero: 7, command: "HAM-000002", table: "Mesa 31" }] },
      { key: "b", mesa: "Mesa 02", cliente: "", comandas: ["HAM-000011"], total: 20, pedidosIds: ["B"], pedidos: [{ id: "PED-2", numero: 8, command: "HAM-000011", table: "Mesa 02" }] },
      { key: "c", mesa: "Mesa 33", cliente: "Caio", comandas: ["HAM-000012"], total: 30, pedidosIds: ["C"], pedidos: [{ id: "PED-3", numero: 2, command: "HAM-000012", table: "Mesa 33" }] },
      { key: "d", mesa: "Mesa 05", cliente: "Duda", comandas: ["HAM-000005"], total: 40, pedidosIds: ["D"], pedidos: [{ id: "PED-4", numero: 9, command: "HAM-000005", table: "Mesa 05" }] },
    ];
    for (const busca of ["2", "02", "0002"]) {
      await montar({ contas, busca });
      expect(el.textContent).toContain("Mesa 31"); // comanda HAM-000002
      expect(el.textContent).toContain("Mesa 02"); // mesa 2
      expect(el.textContent).toContain("Mesa 33"); // pedido Nº 2
      expect(el.textContent).not.toContain("Mesa 05");
      act(() => root.unmount()); el.remove(); root = el = null;
    }
  });

  it("'comanda 2' e 'ham-2' só pela comanda; 'mesa 2' só pela mesa", async () => {
    const contas = [
      { key: "a", mesa: "Mesa 31", cliente: "Ana", comandas: ["HAM-000002"], total: 10, pedidosIds: ["A"], pedidos: [{ id: "PED-1", numero: 7, command: "HAM-000002", table: "Mesa 31" }] },
      { key: "b", mesa: "Mesa 02", cliente: "Beto", comandas: ["HAM-000011"], total: 20, pedidosIds: ["B"], pedidos: [{ id: "PED-2", numero: 8, command: "HAM-000011", table: "Mesa 02" }] },
    ];
    for (const busca of ["comanda 2", "ham-2", "HAM-000002"]) {
      await montar({ contas, busca });
      expect(el.textContent).toContain("Mesa 31");
      expect(el.textContent).not.toContain("Mesa 02");
      act(() => root.unmount()); el.remove(); root = el = null;
    }
    await montar({ contas, busca: "mesa 2" });
    expect(el.textContent).toContain("Mesa 02");
    expect(el.textContent).not.toContain("Mesa 31");
  });

  it("número com mais de 4 dígitos (telefone) continua sendo busca por texto", async () => {
    const contas = [
      { key: "a", mesa: "Mesa 31", cliente: "Ana", telefone: "18981465499", comandas: ["HAM-000002"], total: 10, pedidosIds: ["A"], pedidos: [] },
      { key: "b", mesa: "Mesa 02", cliente: "Beto", comandas: [], total: 20, pedidosIds: ["B"], pedidos: [] },
    ];
    await montar({ contas, busca: "81465" });
    expect(el.textContent).toContain("Mesa 31");
    expect(el.textContent).not.toContain("Mesa 02");
  });

  describe("salão: mesas disponíveis e ocupadas", () => {
    const conta = CONTAS[0];
    const MESAS = [
      { key: "Mesa 01", label: "Mesa 01", numero: 1, status: "ocupada", conta, capacidade: null, localizacao: "" },
      { key: "Mesa 02", label: "Mesa 02", numero: 2, status: "livre", conta: null, capacidade: 4, localizacao: "Varanda" },
      { key: "Mesa 03", label: "Mesa 03", numero: 3, status: "livre", conta: null, capacidade: null, localizacao: "" },
    ];
    const clicar = (alvo) => act(async () => alvo.dispatchEvent(new MouseEvent("click", { bubbles: true })));

    it("em Todos, mostra as contas abertas e as mesas disponíveis; abrir uma livre chama onSelecionarMesaLivre", async () => {
      const onSelecionarMesaLivre = vi.fn();
      await montar({ busca: "", mesas: MESAS, onSelecionarMesaLivre });
      // Sem linha de resumo repetida: o título das livres e o filtro Mesas já trazem os números.
      expect(el.querySelector("[data-testid=lista-resumo-salao]")).toBeNull();
      expect(el.querySelector("[data-testid=lista-mesas-livres] h3").textContent).toContain("Mesas disponíveis · 2");
      expect(el.querySelector("[data-testid=lista-filtro-mesa]").textContent).toBe("Mesas 1/3"); // ocupadas/total
      // Mesa livre: só número e lugares; a situação e a área ficam no título e no rótulo.
      const livre = el.querySelector("[data-testid=lista-mesas-livres] [data-testid=lista-unica-mesa]");
      expect(livre.textContent).toBe("024 lugares");
      expect(livre.title).toBe("Mesa 02 · Disponível · Varanda");
      const livres = el.querySelectorAll("[data-testid=lista-mesas-livres] [data-testid=lista-unica-mesa]");
      expect(livres).toHaveLength(2);
      await clicar(livres[0]);
      expect(onSelecionarMesaLivre).toHaveBeenCalledWith(MESAS[1]);
    });

    it("no filtro Mesas, mostra a grade e separa disponíveis de ocupadas; ocupada abre a conta", async () => {
      const onSelecionar = vi.fn();
      await montar({ busca: "", mesas: MESAS, onSelecionar });
      await clicar(el.querySelector("[data-testid=lista-filtro-mesa]"));
      expect(el.querySelectorAll("[data-testid=lista-unica-mesa]")).toHaveLength(3);
      await clicar(el.querySelector("[data-testid=mesas-situacao-livres]"));
      expect([...el.querySelectorAll("[data-testid=lista-unica-mesa]")].map((m) => m.dataset.status)).toEqual(["livre", "livre"]);
      await clicar(el.querySelector("[data-testid=mesas-situacao-ocupadas]"));
      const ocupadas = el.querySelectorAll("[data-testid=lista-unica-mesa]");
      expect(ocupadas).toHaveLength(1);
      await clicar(ocupadas[0]);
      expect(onSelecionar).toHaveBeenCalledWith(conta);
    });
  });

  it("busca sem nenhuma correspondência não mostra nenhuma conta", async () => {
    await montar({ busca: "xpto-inexistente" });
    expect(el.textContent).not.toContain("Mesa 01");
    expect(el.textContent).not.toContain("Mesa 04");
  });
});

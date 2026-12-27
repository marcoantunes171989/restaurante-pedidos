// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CardapioProduto from "./CardapioProduto";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, container;
beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); });
afterEach(() => { if (root) act(() => root.unmount()); container?.remove(); root = container = null; vi.useRealTimers(); });

const PRODUTO = { id: 7, lojaId: 1, name: "X-Bacon Artesanal", description: "Pão brioche e blend 150 g.", price: 34.9, time: "20–30 min", ingredients: ["cebola", "maionese"], adicionais: [{ nome: "Bacon extra", preco: 4 }, { nome: "Ovo", preco: 0 }] };
const GRUPOS = [
  { id: "g1", produtoId: 7, nome: "Ponto da carne", obrigatorio: true, minSelect: 1, maxSelect: 1, ordem: 1 },
  { id: "g2", produtoId: 7, nome: "Molhos", obrigatorio: false, maxSelect: 2, ordem: 2 },
  { id: "g9", produtoId: 99, nome: "De outro produto", obrigatorio: true, maxSelect: 1 },
];
const OPCOES = [
  { id: "o1", grupoId: "g1", nome: "Mal passada", precoDelta: 0, ordem: 1 },
  { id: "o2", grupoId: "g1", nome: "Ao ponto", precoDelta: 0, ordem: 2 },
  { id: "o3", grupoId: "g2", nome: "Barbecue", precoDelta: 2, ordem: 1 },
  { id: "o4", grupoId: "g2", nome: "Alho", precoDelta: 1.5, ordem: 2 },
  { id: "o5", grupoId: "g2", nome: "Picante", precoDelta: 1, ordem: 3 },
];

function montar(props = {}) {
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
  const base = { produto: PRODUTO, grupos: GRUPOS, opcoes: OPCOES, onFechar: vi.fn(), onAdicionar: vi.fn() };
  act(() => root.render(<CardapioProduto {...base} {...props} />));
  return { ...base, ...props };
}
const botao = (rotulo) => [...container.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") || b.querySelector(".cx-opt-txt, .cx-pm-cta-txt")?.textContent || b.textContent).trim() === rotulo);
const clicar = (el) => act(() => el.dispatchEvent(new MouseEvent("click", { bubbles: true })));
const cta = () => container.querySelector(".cx-cta");

describe("Detalhe do produto (cardápio externo Premium)", () => {
  it("mostra nome, descrição, preço, tempo e só os grupos deste produto", () => {
    montar();
    const texto = container.textContent;
    expect(texto).toContain("X-Bacon Artesanal");
    expect(texto).toContain("Pão brioche e blend 150 g.");
    expect(texto).toContain("20–30 min");
    expect(texto).toContain("Ponto da carne");
    expect(texto).toContain("Obrigatório");
    expect(texto).toContain("Opcional · até 2");
    expect(texto).not.toContain("De outro produto");
    expect(texto).toContain("Retirar ingredientes");
    expect(texto).toContain("Sem cebola");
  });

  it("grupo obrigatório trava o Adicionar até escolher", () => {
    const p = montar();
    expect(cta().getAttribute("aria-disabled")).toBe("true");
    clicar(cta()); // não adiciona: mostra o que falta
    act(() => vi.advanceTimersByTime(400));
    expect(p.onAdicionar).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Falta escolher: Ponto da carne");
    clicar(botao("Ao ponto"));
    expect(cta().getAttribute("aria-disabled")).toBeNull();
    expect(botao("Ao ponto").getAttribute("aria-checked")).toBe("true");
    clicar(botao("Mal passada")); // escolha única: troca
    expect(botao("Ao ponto").getAttribute("aria-checked")).toBe("false");
    clicar(cta());
    act(() => vi.advanceTimersByTime(400));
    expect(p.onAdicionar).toHaveBeenCalledTimes(1);
  });

  it("soma opções e adicionais no valor e entrega o item no mesmo formato de antes", () => {
    const p = montar();
    clicar(botao("Ao ponto"));
    clicar(botao("Barbecue")); clicar(botao("Alho")); clicar(botao("Picante")); // máximo 2: sai o mais antigo
    expect(botao("Barbecue").getAttribute("aria-checked")).toBe("false");
    clicar(botao("Bacon extra"));
    clicar(botao("Sem cebola"));
    clicar(botao("Aumentar quantidade"));
    expect(cta().textContent).toMatch(/R\$\s82,80/); // (34,90 + 1,50 + 1,00 + 4,00) × 2
    clicar(cta()); clicar(cta()); // toque duplo não duplica
    act(() => vi.advanceTimersByTime(400));
    expect(p.onAdicionar).toHaveBeenCalledTimes(1);
    const item = p.onAdicionar.mock.calls[0][0];
    expect(item.price).toBeCloseTo(41.4);
    expect(item.quantity).toBe(2);
    expect(item.removedIngredients).toEqual(["cebola"]);
    expect(item.selectedIngredients).toEqual(["maionese"]);
    expect(item.extraIngredients).toEqual(["Bacon extra"]);
    expect(item.selectedOptions.map((o) => o.optionId)).toEqual(["o2", "o4", "o5"]);
    expect(item.selectedOptions[0]).toMatchObject({ grupo: "Ponto da carne", nome: "Ao ponto", grupoId: "g1" });
  });

  it("produto indisponível não pode ser adicionado", () => {
    montar({ produto: { ...PRODUTO, disponivel: false }, grupos: [] });
    expect(cta().disabled).toBe(true);
    expect(cta().textContent).toContain("Indisponível");
  });

  it("favorito fica guardado no aparelho, por loja", () => {
    montar();
    clicar(botao("Adicionar aos favoritos"));
    expect(JSON.parse(localStorage.getItem("pedidoPrime:favoritos:1"))).toEqual([7]);
    clicar(botao("Remover dos favoritos"));
    expect(JSON.parse(localStorage.getItem("pedidoPrime:favoritos:1"))).toEqual([]);
  });

  it("Fechar chama onFechar", () => {
    const p = montar();
    clicar(botao("Fechar"));
    expect(p.onFechar).toHaveBeenCalled();
  });
});

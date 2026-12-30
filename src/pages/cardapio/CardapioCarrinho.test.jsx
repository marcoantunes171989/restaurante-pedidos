// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import CardapioCarrinho from "./CardapioCarrinho";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, container;
afterEach(() => { if (root) act(() => root.unmount()); container?.remove(); root = container = null; });

const ITENS = [
  { _uid: 1, name: "X-Bacon Artesanal", price: 38.9, quantity: 1, selectedOptions: [{ nome: "Ao ponto" }], removedIngredients: ["cebola"], extraIngredients: ["bacon extra"] },
  { _uid: 2, name: "Refrigerante lata", price: 6.5, quantity: 2 },
  { _uid: 3, name: "Batata do combo", price: 10, quantity: 1, comboId: "c1", comboNome: "Dupla" },
];

function montar(props = {}) {
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
  const base = {
    loja: { nome: "Burger Station" }, cart: ITENS, subtotal: 61.9, total: 61.9,
    onVoltar: vi.fn(), onAlterarQtd: vi.fn(), onLimpar: vi.fn(), onContinuar: vi.fn(),
  };
  act(() => root.render(<CardapioCarrinho {...base} {...props} />));
  return { ...base, ...props };
}
const botao = (rotulo) => [...container.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") || b.textContent).trim() === rotulo);
const clicar = (el) => act(() => el.dispatchEvent(new MouseEvent("click", { bubbles: true })));

describe("Carrinho — taxa de entrega (migration 291)", () => {
  it("mostra a linha da taxa quando há, e o total já com ela", () => {
    montar({ taxaEntrega: 5.99, total: 67.89 });
    expect(container.textContent).toMatch(/Taxa de entrega\s*R\$\s5,99/);
    expect(container.textContent).toMatch(/Total\s*R\$\s67,89/);
  });
  it("sem taxa, a linha não aparece", () => {
    montar();
    expect(container.textContent).not.toContain("Taxa de entrega");
  });
});

describe("Carrinho (cardápio externo Premium)", () => {
  it("mostra cada item com o resumo das escolhas e o valor da linha", () => {
    montar();
    const texto = container.textContent;
    expect(texto).toContain("Seu carrinho");
    expect(texto).toContain("Ao ponto · sem cebola · + bacon extra");
    expect(texto).not.toContain("Sem observações"); // sem escolhas, nada a informar
    expect(texto).toContain("Combo Dupla");
    expect(texto).toMatch(/R\$\s13,00/); // 2 × 6,50
  });

  it("aumenta e diminui pela regra de quem chamou; combo não aumenta", () => {
    const p = montar();
    clicar(botao("Aumentar Refrigerante lata"));
    expect(p.onAlterarQtd).toHaveBeenCalledWith(ITENS[1], 1);
    clicar(botao("Diminuir Refrigerante lata"));
    expect(p.onAlterarQtd).toHaveBeenCalledWith(ITENS[1], -1);
    expect(botao("Remover X-Bacon Artesanal")).toBeTruthy(); // quantidade 1: diminuir remove
    expect(botao("Aumentar Batata do combo").disabled).toBe(true);
  });

  it("totais: desconto e taxa de serviço só aparecem quando existem", () => {
    montar();
    expect(container.textContent).not.toContain("Desconto");
    expect(container.textContent).not.toContain("Taxa de serviço");
    act(() => root.unmount()); container.remove();
    montar({ economia: 5, taxaServico: 6.19, rotuloTaxaServico: "Taxa de serviço (10%)", total: 68.09 });
    expect(container.textContent).toContain("Desconto");
    expect(container.textContent).toContain("Taxa de serviço (10%)");
    expect(container.textContent).toMatch(/Total\s*R\$\s68,09/);
  });

  it("explica quando a taxa de serviço vale só para consumo no local", () => {
    montar({ taxaServico: 6.19, total: 68.09, notaTaxaServico: "A taxa de serviço vale só para consumo no local." });
    expect(container.textContent).toContain("A taxa de serviço vale só para consumo no local.");
  });

  it("Peça também: mostra as sugestões e adiciona a escolhida", () => {
    const sug = [{ id: 9, name: "Brownie", price: 12 }, { id: 8, name: "Suco natural", price: 9 }];
    const p = montar({ sugestoes: sug, onAdicionarSugestao: vi.fn() });
    expect(container.textContent).toContain("Peça também");
    clicar(botao("Adicionar Brownie"));
    expect(p.onAdicionarSugestao).toHaveBeenCalledWith(sug[0]);
    act(() => root.unmount()); container.remove();
    montar();
    expect(container.textContent).not.toContain("Peça também"); // sem sugestão, o bloco não aparece
  });

  it("pontos e pedido mínimo aparecem só quando se aplicam", () => {
    montar();
    expect(container.textContent).not.toContain("pontos");
    expect(container.textContent).not.toContain("Pedido mínimo");
    act(() => root.unmount()); container.remove();
    montar({ pontos: 76, minimo: 80, minimoFalta: 18.1 });
    expect(container.textContent).toContain("76 pontos");
    expect(container.textContent).toMatch(/Pedido mínimo de R\$\s80,00 — faltam R\$\s18,10/);
  });

  it("Continuar, Limpar e Adicionar mais itens chamam as ações", () => {
    const p = montar();
    clicar(botao("Continuar")); expect(p.onContinuar).toHaveBeenCalled();
    clicar(botao("Limpar")); expect(p.onLimpar).toHaveBeenCalled();
    clicar(botao("Adicionar mais itens")); expect(p.onVoltar).toHaveBeenCalled();
  });

  it("loja fechada: avisa e trava o Continuar", () => {
    montar({ bloqueado: true });
    expect(container.textContent).toContain("Fechado no momento");
    expect(botao("Pedido indisponível no momento").disabled).toBe(true);
  });

  it("carrinho vazio: sem rodapé, com volta ao cardápio", () => {
    const p = montar({ cart: [] });
    expect(container.textContent).toContain("Seu carrinho está vazio.");
    expect(botao("Continuar")).toBeUndefined();
    clicar(botao("Voltar ao cardápio")); expect(p.onVoltar).toHaveBeenCalled();
  });
});

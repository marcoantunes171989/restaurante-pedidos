// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import CardapioBoasVindas from "./CardapioBoasVindas";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, container;
afterEach(() => { if (root) act(() => root.unmount()); container?.remove(); root = container = null; vi.restoreAllMocks(); });
const botao = (txt) => [...container.querySelectorAll("button")].find((b) => (b.textContent || "").includes(txt));

const PRODUTOS = [
  { id: "p1", name: "X-Bacon", description: "Hambúrguer com bacon", price: 28.9, imageUrl: "", disponivel: true, isFeatured: true, featuredOrder: 1, time: "12-18 min" },
  { id: "p2", name: "Batata Frita", description: "Porção crocante", price: 18.9, imageUrl: "", disponivel: true, isFeatured: true, featuredOrder: 2, time: "8-14 min" },
];

function montar(props = {}) {
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
  const base = {
    loja: { nome: "Burger Station", logoUrl: "", prefixo: "BS" },
    modoExterno: true, currentTable: null, lojaStatus: "aberto", fechaHoje: "22:00",
    produtos: PRODUTOS, catNomePorId: {},
    mesa: null, meusPedidos: [], chamando: "", chamar: vi.fn(), msg: null,
    detalhe: null, gruposOpcoes: [], opcoes: [], addConfigurado: vi.fn(), onFecharDetalhe: vi.fn(),
    onAbrirCardapio: vi.fn(), onAbrirProduto: vi.fn(), onAcompanharPedido: vi.fn(),
  };
  act(() => root.render(<CardapioBoasVindas {...base} {...props} />));
  return { ...base, ...props };
}

describe("Tela de boas-vindas do cardápio externo (Premium)", () => {
  it("mostra a marca da loja e o destaque ativo (primeiro produto em destaque)", () => {
    montar();
    expect(container.querySelector("h1").textContent).toBe("Burger Station");
    expect(container.textContent).toContain("DESTAQUE DA CASA");
    expect(container.textContent).toContain("X-Bacon");
    expect(container.textContent).toContain("28,90");
  });

  it("status aberto: mostra \"Aberto agora\" com o horário de fechamento", () => {
    montar({ lojaStatus: "aberto", fechaHoje: "23:30" });
    expect(container.textContent).toContain("Aberto agora · fecha às 23:30");
  });

  it("status fechado: mostra \"Fechado no momento\"", () => {
    montar({ lojaStatus: "fechado", fechaHoje: null });
    expect(container.textContent).toContain("Fechado no momento");
  });

  it("com mesa (QR): mostra o número da mesa e o botão vira \"Ver cardápio\"", () => {
    montar({ modoExterno: false, currentTable: "Mesa 07", mesa: 7 });
    expect(container.textContent).toContain("Mesa 07");
    expect(botao("Ver cardápio").textContent).toBe("Ver cardápio");
  });

  it("mostra só as condições informadas (tempo, taxa, mínimo) e o rodapé com endereço", () => {
    montar({ condicoes: [{ curto: "Mínimo", valor: "R$ 20,00" }], rodape: "Rua Exemplo, 123" });
    expect(container.textContent).toContain("Mínimo");
    expect(container.textContent).toContain("R$ 20,00");
    expect(container.textContent).not.toContain("Taxa");
    expect(container.textContent).toContain("Rua Exemplo, 123");
  });

  it("clicar no destaque chama onAbrirProduto com o produto ativo", async () => {
    const onAbrirProduto = vi.fn();
    montar({ onAbrirProduto });
    await act(async () => { container.querySelector('[aria-label="Ver X-Bacon"]').click(); });
    expect(onAbrirProduto).toHaveBeenCalledWith(expect.objectContaining({ id: "p1" }), null);
  });

  it("com promoção, a capa mostra o mesmo preço da lista e abre o produto com ela", async () => {
    const promocao = { preco: 14.45, original: 28.9, label: "-50%" };
    const onAbrirProduto = vi.fn();
    montar({ onAbrirProduto, promoDoProduto: (p) => (p.id === "p1" ? promocao : null) });
    const preco = () => container.querySelector(".cx-bv-dest-preco").textContent.replace(/\s/g, " ");
    expect(preco()).toBe("R$ 28,90R$ 14,45");
    const abrir = container.querySelector('[aria-label^="Ver X-Bacon"]');
    expect(abrir.getAttribute("aria-label").replace(/\s/g, " ")).toBe("Ver X-Bacon, de R$ 28,90 por R$ 14,45");
    await act(async () => { abrir.click(); });
    expect(onAbrirProduto).toHaveBeenCalledWith(expect.objectContaining({ id: "p1" }), promocao);
    await act(async () => { container.querySelectorAll('[role="tab"]')[1].click(); });
    expect(preco()).toBe("R$ 18,90");
  });

  it("os pontinhos do carrossel trocam o destaque ativo", async () => {
    montar();
    expect(container.textContent).toContain("X-Bacon");
    await act(async () => { container.querySelectorAll('[role="tab"]')[1].click(); });
    expect(container.textContent).toContain("Batata Frita");
  });

  it("botão \"Ver cardápio e pedir\" chama onAbrirCardapio", async () => {
    const onAbrirCardapio = vi.fn();
    montar({ onAbrirCardapio });
    await act(async () => { botao("Ver cardápio e pedir").click(); });
    expect(onAbrirCardapio).toHaveBeenCalledTimes(1);
  });

  it("sem pedido em andamento, não mostra \"Acompanhar meu pedido\"", () => {
    montar();
    expect(botao("Acompanhar meu pedido")).toBeUndefined();
  });

  it("com pedidos em andamento, mostra \"Acompanhar meu pedido\" e chama onAcompanharPedido", async () => {
    const onAcompanharPedido = vi.fn();
    montar({ meusPedidos: [{ id: "o1" }, { id: "o2" }], onAcompanharPedido });
    const btn = botao("Acompanhar meu pedido");
    expect(btn.textContent).toContain("(2)");
    await act(async () => { btn.click(); });
    expect(onAcompanharPedido).toHaveBeenCalledTimes(1);
  });

  it("mesa (não externo): chamar garçom/ajuda/limpeza aciona chamar(tipo, rótulo)", async () => {
    const chamar = vi.fn();
    montar({ modoExterno: false, mesa: 5, chamar });
    await act(async () => { container.querySelector('[aria-label="Chamar garçom"]').click(); });
    expect(chamar).toHaveBeenCalledWith("garcom", "Garçom");
  });

  it("sem produtos disponíveis, não quebra (sem carrossel)", () => {
    montar({ produtos: [] });
    expect(container.textContent).not.toContain("DESTAQUE DA CASA");
  });

  it("avança o carrossel sozinho a cada 4s (regressão: o timer precisa viver aqui, não no componente pai)", async () => {
    vi.useFakeTimers();
    montar();
    expect(container.textContent).toContain("X-Bacon");
    await act(async () => { vi.advanceTimersByTime(4000); });
    expect(container.textContent).toContain("Batata Frita");
    vi.useRealTimers();
  });

  it("mensagem de erro/sucesso aparece quando msg é informado", () => {
    montar({ msg: { t: "error", m: "Algo deu errado" } });
    expect(container.querySelector('[role="alert"]').textContent).toBe("Algo deu errado");
  });

  it("não usa emoji nem botão laranja", () => {
    montar({ modoExterno: false, currentTable: "Mesa 07", mesa: 7 });
    expect(container.innerHTML).not.toMatch(/btn-laranja/);
    expect(container.textContent).not.toMatch(/\p{Extended_Pictographic}/u);
  });
});

describe("Carrossel de destaques: ordem e arraste", () => {
  const prod = (id, extra = {}) => ({ id, name: id, price: 1, imageUrl: "", ...extra });
  const nomes = () => [...container.querySelectorAll('[role="tab"]')].map((t) => t.getAttribute("aria-label").split(": ")[1]);
  const ativo = () => container.querySelector(".cx-bv-dest-nome").textContent;
  async function arrastar(dx, dy = 0) {
    for (const [tipo, x, y] of [["touchstart", 200, 200], ["touchend", 200 + dx, 200 + dy]]) {
      const e = new Event(tipo, { bubbles: true });
      Object.defineProperty(e, "changedTouches", { value: [{ clientX: x, clientY: y }] });
      await act(async () => { container.querySelector(".cx-bv-dest").dispatchEvent(e); });
    }
  }

  it("ordena destaque, depois selo, depois o resto; só disponíveis, no máximo 6", () => {
    montar({ produtos: [
      prod("a"), prod("b", { badge: "novo" }), prod("c", { isFeatured: true, featuredOrder: 2 }),
      prod("d", { isFeatured: true, featuredOrder: "1", badge: "x" }), prod("e", { isFeatured: true, disponivel: false }),
      prod("f"), prod("g"), prod("h"),
    ] });
    expect(nomes()).toEqual(["d", "c", "b", "a", "f", "g"]);
  });

  it("arraste horizontal troca nos dois sentidos, em volta; curto ou vertical não troca", async () => {
    montar({ produtos: [prod("a"), prod("b"), prod("c")] });
    await arrastar(-60);
    expect(ativo()).toBe("b");
    await arrastar(60);
    await arrastar(40);
    expect(ativo()).toBe("c");
    await arrastar(-39);
    await arrastar(-60, 61);
    expect(ativo()).toBe("c");
  });
});

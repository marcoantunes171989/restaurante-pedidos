// @vitest-environment jsdom
// Coluna central "venda selecionada" (mockup enviado pelo usuário, 04/12/2026):
// grade de itens em tabela, item cancelado riscado e o último item lançado em
// destaque — migrados de PdvMesaDetail.test.jsx quando a tela virou 2 colunas
// (centro + resumo) em vez de uma só.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import PdvVendaCentro from "./PdvVendaCentro";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el;
const CONTA = { mesa: "Mesa 01", cliente: "Ana", aberturaISO: new Date().toISOString() };
const montar = async (props) => { el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el); await act(async () => root.render(<PdvVendaCentro conta={CONTA} {...props} />)); };
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; });
const q = (id) => el.querySelector(`[data-testid="${id}"]`);
const texto = () => el.textContent.split(String.fromCharCode(160)).join(" ");

describe("PdvVendaCentro — título e itens (seção 3.4 do mockup)", () => {
  it("mostra o título da conta em caixa alta", async () => {
    await montar({});
    expect(texto()).toContain("MESA 01");
  });

  it("sem pedidos, mostra o aviso de nenhum produto", async () => {
    await montar({ pedidos: [] });
    expect(texto()).toContain("Nenhum produto nesta conta");
  });

  it("a linha do item mostra a opção escolhida (ponto da carne) e o que foi retirado", async () => {
    await montar({
      pedidos: [{ id: "p1", items: [{ name: "Burger", quantity: 1, price: 30, selectedOptions: [{ nome: "Ao ponto" }], removedIngredients: ["Molho"] }] }],
    });
    expect(texto()).toContain("Ao ponto");
    expect(texto()).toContain("Sem: Molho");
  });
});

describe("PdvVendaCentro — item cancelado riscado (seção 3.4 do mockup)", () => {
  it("sem itens cancelados, não mostra a lista", async () => {
    await montar({});
    expect(q("itens-cancelados")).toBeNull();
  });

  it("mostra o item cancelado com o nome do supervisor que autorizou", async () => {
    await montar({ itensCancelados: [{ name: "Burger", quantity: 2, price: 29.9, autorizadoPor: "Marcos Supervisor" }] });
    expect(q("itens-cancelados")).not.toBeNull();
    expect(texto()).toContain("Burger");
    expect(texto()).toContain("Cancelado — autorizado por Marcos Supervisor");
    expect(texto()).toContain("R$ 59,80"); // 2 x 29,90 — só exibido riscado, não soma no total
  });

  it("vários itens cancelados aparecem todos, na ordem", async () => {
    await montar({
      itensCancelados: [
        { name: "Burger", quantity: 1, price: 10, autorizadoPor: "Ana" },
        { name: "Batata", quantity: 1, price: 5, autorizadoPor: "Ana" },
      ],
    });
    expect(el.querySelectorAll('[data-testid="item-cancelado"]').length).toBe(2);
  });
});

describe("PdvVendaCentro — último item lançado em destaque (seção 3.4 do mockup)", () => {
  const PEDIDOS = [{
    id: "P1",
    items: [
      { name: "Burger", quantity: 1, price: 10 },
      { name: "Batata", quantity: 1, price: 5 },
    ],
  }];

  it("sem ultimoItemLancado, nenhum item fica destacado", async () => {
    await montar({ pedidos: PEDIDOS });
    expect(q("item-recem-lancado")).toBeNull();
  });

  it("com ultimoItemLancado apontando pro 2º item, só ele fica destacado", async () => {
    await montar({ pedidos: PEDIDOS, ultimoItemLancado: { orderId: "P1", index: 1 } });
    const destacados = el.querySelectorAll('[data-testid="item-recem-lancado"]');
    expect(destacados.length).toBe(1);
    expect(destacados[0].textContent).toContain("Batata");
  });
});

// Achado testando o Del em homologação: o hint "↑↓ seleciona o item" nunca teve
// realce nenhum — agora a linha com foco de teclado (CashierPdv) ganha data-testid
// próprio, pra distinguir do destaque de "último item lançado".
describe("PdvVendaCentro — item em foco pelo teclado (seção 3.4/6, achado testando Del)", () => {
  const PEDIDOS = [{
    id: "P1",
    items: [
      { name: "Burger", quantity: 1, price: 10 },
      { name: "Batata", quantity: 1, price: 5 },
    ],
  }];

  it("sem itemFocoKey, nenhuma linha tem o testid de foco", async () => {
    await montar({ pedidos: PEDIDOS });
    expect(q("linha-item-foco")).toBeNull();
  });

  it("com itemFocoKey apontando pro 2º item, só ele fica em foco", async () => {
    await montar({ pedidos: PEDIDOS, itemFocoKey: "P1-1" });
    const emFoco = el.querySelectorAll('[data-testid="linha-item-foco"]');
    expect(emFoco.length).toBe(1);
    expect(emFoco[0].textContent).toContain("Batata");
  });
});

describe("PdvVendaCentro — botões de ação (Transferir/Juntar mesas)", () => {
  it("Transferir só aparece com handler; a pré-conta não se repete aqui", async () => {
    await montar({});
    expect([...el.querySelectorAll("button")].some((b) => b.textContent.includes("Transferir"))).toBe(false);
    expect([...el.querySelectorAll("button")].some((b) => b.textContent.includes("Pré-conta"))).toBe(false);
  });

  it("Juntar mesas fica escondido sem handler (função ainda não existe) e aparece quando houver", async () => {
    await montar({ onTransferir: () => {} });
    expect([...el.querySelectorAll("button")].some((b) => b.textContent.includes("Juntar mesas"))).toBe(false);
  });

  it("Transferir chama onTransferir; Juntar mesas aparece quando há handler", async () => {
    const onTransferir = () => { el.dataset.transferiu = "1"; };
    await montar({ onTransferir, onJuntarMesas: () => {} });
    const btn = [...el.querySelectorAll("button")].find((b) => b.textContent.includes("Transferir"));
    await act(async () => btn.click());
    expect(el.dataset.transferiu).toBe("1");
    expect([...el.querySelectorAll("button")].some((b) => b.textContent.includes("Juntar mesas"))).toBe(true);
  });
});

describe("PdvVendaCentro — despacho da entrega (migration 289)", () => {
  const botao = (txt) => [...el.querySelectorAll("button")].find((b) => b.textContent.includes(txt));
  it("sem ação de despacho, não mostra o botão", async () => {
    await montar({});
    expect(botao("Despachar")).toBeUndefined();
  });
  it("pedido pronto para despachar: botão Despachar chama a ação", async () => {
    let chamou = false;
    await montar({ onDespachar: () => { chamou = true; } });
    await act(async () => botao("Despachar").click());
    expect(chamou).toBe(true);
    expect(q("despacho-do-pedido")).toBeNull();
  });
  it("já despachado: mostra entregador, hora e código e oferece trocar o entregador", async () => {
    await montar({ despacho: { entregadorNome: "Carlos", saiuEm: "20:08", codigo: "4721" }, onDespachar: () => {} });
    expect(q("despacho-do-pedido").textContent).toContain("Carlos às 20:08");
    expect(q("despacho-do-pedido").textContent).toContain("código 4721");
    expect(botao("Trocar entregador")).toBeTruthy();
  });
  it("conta com 2 pedidos de entrega: um 'Saiu para entrega' por pedido e botão com a quantidade", async () => {
    await montar({
      despacho: [
        { pedidoId: "P5", numero: "#5", entregadorNome: "Carlos", saiuEm: "20:08", codigo: "4721" },
        { pedidoId: "P6", numero: "#6", entregadorNome: "Bia", saiuEm: "20:10", codigo: "1093" },
      ],
      onDespachar: () => {},
      rotuloDespachar: "Despachar (2)",
    });
    const linhas = [...el.querySelectorAll('[data-testid="despacho-do-pedido"]')].map((n) => n.textContent);
    expect(linhas.length).toBe(2);
    expect(linhas[0]).toContain("(#5)");
    expect(linhas[0]).toContain("Carlos às 20:08 · código 4721");
    expect(linhas[1]).toContain("(#6)");
    expect(linhas[1]).toContain("Bia às 20:10 · código 1093");
    expect(botao("Despachar (2)")).toBeTruthy();
  });
});

describe("PdvVendaCentro — lista compacta sem repetições", () => {
  const ped = (id, num, nome, qtd = 1) => ({ id, number: num, table: "Retirada", customer: "Ana", items: [{ name: nome, quantity: qtd, price: 10 }] });
  it("dois pedidos do mesmo cliente: subtítulo diz '2 pedidos', cliente não repete no grupo e 'Mesa' não aparece por item", async () => {
    await montar({ conta: { mesa: "Externo · Retirada", cliente: "Ana" }, pedidos: [ped("a", 5, "Smash"), ped("b", 3, "Smash")] });
    expect(texto()).toContain("2 pedidos");
    expect(texto().match(/Ana/g)?.length).toBe(1);
    expect(texto()).not.toContain("Mesa");
    expect(el.querySelectorAll('[role="listitem"]')).toHaveLength(2);
  });
  it("valor unitário só aparece quando a quantidade não é 1", async () => {
    await montar({ pedidos: [ped("a", 5, "Smash", 1), ped("b", 6, "Suco", 3)] });
    expect(texto().match(/un\./g)?.length).toBe(1);
  });
});

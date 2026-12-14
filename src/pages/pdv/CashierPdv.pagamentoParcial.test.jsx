// @vitest-environment jsdom
// Pagamento parcial (migration 324): parte da mesa paga e vai embora, o resto continua consumindo.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = window.matchMedia || ((q) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
globalThis.ResizeObserver = globalThis.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} };
globalThis.IntersectionObserver = globalThis.IntersectionObserver || class { observe() {} unobserve() {} disconnect() {} };
vi.setConfig({ testTimeout: 60000 });

let root, el;
afterEach(() => { if (root) act(() => root.unmount()); el?.remove(); root = el = null; });

const AGORA = new Date().toISOString();
const ORDERS = [{ id: "P1", lojaId: 9, table: "Mesa 01", command: "C-P1", status: "delivered", paymentStatus: "open", createdAtISO: AGORA, updatedAtISO: AGORA, items: [
  { productId: 1, name: "Porção de fritas", price: 30, quantity: 1 },
  { productId: 2, name: "Cerveja", price: 10, quantity: 4 },
] }];
const FORMAS = [{ id: 1, nome: "Dinheiro", tipo: "dinheiro", active: true }, { id: 2, nome: "PIX", tipo: "pix", active: true }];

/** Banco de mentira: só as funções do pagamento parcial. */
function banco() {
  const gravados = [];
  const chamadas = [];
  return {
    gravados,
    chamadas,
    rpc: async (nome, a) => {
      chamadas.push([nome, a]);
      if (nome === "app_conta_parciais") return { data: [...gravados], error: null };
      if (nome === "app_conta_receber_parcial") {
        const p = { id: gravados.length + 1, pedidoIds: a.p_pedido_ids, forma: a.p_forma, valor: a.p_valor, itens: a.p_itens, pagador: a.p_pagador, criadoEm: AGORA };
        gravados.push(p);
        return { data: p, error: null };
      }
      return { data: null, error: { code: "PGRST202", message: "could not find the function" } };
    },
  };
}

const espera = () => act(async () => { await new Promise((r) => setTimeout(r, 40)); });
const q = (id) => el.querySelector(`[data-testid="${id}"]`);
const clicar = async (alvo) => { await act(async () => { alvo.click(); }); await espera(); };
const botao = (rotulo) => el.querySelector(`[aria-label="${rotulo}"]`);
const porTexto = (raiz, txt) => [...raiz.querySelectorAll("button")].find((b) => b.textContent.trim() === txt);

async function montar(supabase, extra = {}) {
  const { default: CashierPdv } = await import("./CashierPdv.jsx");
  el = document.createElement("div"); document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<CashierPdv orders={ORDERS} formasPagamento={FORMAS} lojaInfo={{ id: 9, nome: "Burger Station" }}
    currentUser={{ id: 1, name: "Admin", role: "admin", accessIds: ["cashier", "admin"] }} caixaAberto={{ id: 1 }} supabase={supabase} {...extra} />));
  await espera();
}
const abrirMesa = () => clicar([...el.querySelectorAll('[data-testid="lista-unica-card"]')][0]);

describe("PDV: pagamento parcial com a mesa aberta", () => {
  it("paga meia porção e 2 cervejas, mostra o que ficou em aberto e mantém a mesa", async () => {
    const db = banco();
    await montar(db);
    await abrirMesa();
    await clicar(q("btn-pagamento-parcial"));
    await clicar(botao("Meia Porção de fritas"));
    await clicar(botao("Somar Cerveja"));
    await clicar(botao("Somar Cerveja"));
    // 15 + 20 = 35, mais 10% de serviço
    expect(q("parcial-valor").value).toBe("38,50");
    await clicar(porTexto(q("modal-pagamento-parcial"), "PIX"));
    await clicar(q("parcial-confirmar"));

    const [, args] = db.chamadas.find(([n]) => n === "app_conta_receber_parcial");
    expect(args).toMatchObject({ p_pedido_ids: ["P1"], p_forma: "PIX", p_valor: 38.5, p_caixa_id: 1 });
    expect(args.p_itens.map((i) => [i.nome, i.qtd])).toEqual([["Porção de fritas", 0.5], ["Cerveja", 2]]);

    const cupom = q("pre-conta-iframe").getAttribute("srcdoc");
    expect(cupom).toContain("JÁ PAGO");
    expect(cupom).toContain("½x Porção de fritas");
    expect(cupom).toContain("2x Cerveja");
    expect(cupom).toContain("VALOR EM ABERTO");
    expect(cupom).toContain("38,50");
    await clicar(q("pre-conta-fechar"));

    expect(q("resumo-pago-aberto").textContent).toContain("38,50");
    expect(q("lista-unica-parcial").textContent).toContain("38,50");
  });

  it("dividindo por itens, a pré-conta diz qual produto foi pago, inclusive depois de deixar em aberto", async () => {
    const db = banco();
    await montar(db);
    await abrirMesa();
    await clicar([...el.querySelectorAll("button")].find((b) => b.textContent.includes("Dividir conta")));
    const contendo = (txt) => [...el.querySelectorAll("button")].find((b) => b.textContent.includes(txt));
    await clicar(contendo("Por itens"));
    await clicar(contendo("1x Porção de fritas"));
    await clicar(contendo("Lançar pagamento"));
    await clicar(contendo("Deixar parte em aberto"));

    const [, args] = db.chamadas.find(([n]) => n === "app_conta_receber_parcial");
    expect(args.p_itens.map((i) => [i.nome, i.qtd, i.valor])).toEqual([["Porção de fritas", 1, 33]]);

    await clicar(q("lista-unica-preconta"));
    const cupom = q("pre-conta-iframe").getAttribute("srcdoc");
    expect(cupom).toContain("JÁ PAGO");
    expect(cupom).toContain("ITENS EM ABERTO");
    expect(cupom).not.toContain("Pagamento por valor");
  });

  it("na tela de dividir, o que já foi pago fica marcado e não entra de novo na cobrança", async () => {
    const db = banco();
    db.gravados.push({ id: 1, pedidoIds: ["P1"], forma: "PIX", valor: 55, criadoEm: AGORA, itens: [
      { pedidoId: "P1", nome: "Porção de fritas", preco: 30, qtd: 1, valor: 33 },
      { pedidoId: "P1", nome: "Cerveja", preco: 10, qtd: 2, valor: 22 },
    ] });
    await montar(db);
    await abrirMesa();
    const contendo = (txt) => [...el.querySelectorAll("button")].find((b) => b.textContent.includes(txt));
    await clicar(contendo("Dividir conta"));
    await clicar(contendo("Por itens"));

    const pago = q("dividir-item-pago");
    expect(pago.textContent).toContain("Porção de fritas");
    expect(pago.textContent).toContain("✓ Pago");
    expect(pago.disabled).toBe(true);

    const cerveja = q("dividir-item");
    expect(cerveja.textContent).toContain("Já pago 2 · falta 2");
    expect(cerveja.textContent).toContain("22,00");
    await clicar(cerveja);
    await clicar(contendo("Lançar pagamento"));
    expect([...el.querySelectorAll('[data-testid="dividir-item-pago"]')]).toHaveLength(2);
  });

  it("na conta dividida, o nome de quem pagou fica no pagamento e sai na pré-conta", async () => {
    const db = banco();
    await montar(db);
    await abrirMesa();
    const contendo = (txt) => [...el.querySelectorAll("button")].find((b) => b.textContent.includes(txt));
    await clicar(contendo("Dividir conta"));
    const campo = q("dividir-nome-pagador");
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(campo, "Marco");
      campo.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await clicar(contendo("Lançar pagamento"));
    expect(q("dividir-nome-pagador").value).toBe("");
    expect(el.textContent).toContain("Marco · Parte 1 de 4");
    await clicar(contendo("Deixar parte em aberto"));

    const [, args] = db.chamadas.find(([n]) => n === "app_conta_receber_parcial");
    expect(args.p_pagador).toBe("Marco · Parte 1 de 4");
    await clicar(q("lista-unica-preconta"));
    expect(q("pre-conta-iframe").getAttribute("srcdoc")).toContain("Marco · Parte 1 de 4");
  });

  it("a tela de venda concluída mostra o nome de quem pagou", async () => {
    await montar(banco(), { baixarComandas: async () => ({ alertas: [] }) });
    await abrirMesa();
    const contendo = (txt) => [...el.querySelectorAll("button")].find((b) => b.textContent.includes(txt));
    await clicar(contendo("Dividir conta"));
    const campo = q("dividir-nome-pagador");
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(campo, "Marco");
      campo.dispatchEvent(new Event("input", { bubbles: true }));
    });
    for (let i = 0; i < 4; i++) await clicar(contendo("Lançar pagamento"));
    await clicar([...el.querySelectorAll("button")].filter((b) => b.textContent.includes("← Voltar")).pop());
    expect(el.textContent).toContain("Marco · Parte 1 de 4"); // lista da tela "Receber pagamento"
    await clicar(q("btn-finalizar-f12"));
    if (!q("sucesso-pagamentos")) await clicar(q("btn-finalizar-f12"));
    await espera();

    const lista = q("sucesso-pagamentos").textContent;
    expect(lista).toContain("Marco · Parte 1 de 4 · Dinheiro");
    expect(lista).toContain("Parte 4 de 4 · Dinheiro");
  });

  // Achado no teste real em HML (14/12): o item pago em parte entrava inteiro e a sobra saía de OUTRO pedido.
  it("item pago em parte leva só o que falta dele, sem abater o mesmo produto de outro pedido", async () => {
    const pedido = (id, quantity) => ({ ...ORDERS[0], id, command: `C-${id}`, items: [{ productId: 3, name: "Smash", price: 30, quantity }] });
    const db = banco();
    db.gravados.push({ id: 1, pedidoIds: ["A", "B"], forma: "PIX", valor: 44, criadoEm: AGORA, itens: [
      { pedidoId: "A", nome: "Smash", preco: 30, qtd: 1, valor: 33 },
      { pedidoId: "B", nome: "Smash", preco: 30, qtd: 0.3333, valor: 11 },
    ] });
    await montar(db, { orders: [pedido("A", 2), pedido("B", 1)] });
    await abrirMesa();
    const contendo = (txt) => [...el.querySelectorAll("button")].find((b) => b.textContent.includes(txt));
    await clicar(contendo("Dividir conta"));
    await clicar(contendo("Por itens"));
    await clicar(contendo("Já pago ⅓ · falta ⅔"));
    await clicar(contendo("Lançar pagamento"));
    await clicar(contendo("Deixar parte em aberto"));

    const [, args] = db.chamadas.find(([n]) => n === "app_conta_receber_parcial");
    expect(args.p_valor).toBe(22);
    expect(args.p_itens.map((i) => [i.pedidoId, i.qtd, i.valor])).toEqual([["B", 0.6667, 22]]);
  });

  it("botão da lista abre a pré-conta direto", async () => {
    await montar(banco());
    await clicar(q("lista-unica-preconta"));
    expect(q("pre-conta-iframe").getAttribute("srcdoc")).toContain("Porção de fritas");
  });

  it("banco sem a migration 324: não oferece pagamento parcial", async () => {
    await montar({ rpc: async () => ({ data: null, error: { code: "PGRST202", message: "could not find the function" } }) });
    await abrirMesa();
    expect(q("btn-pagamento-parcial")).toBeNull();
    expect(q("btn-pre-conta-resumo")).not.toBeNull();
  });
});

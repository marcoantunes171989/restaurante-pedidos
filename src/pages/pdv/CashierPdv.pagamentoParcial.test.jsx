// @vitest-environment jsdom
// Pagamento parcial (migration 324): parte da mesa paga e vai embora, o resto continua consumindo.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, it, expect, vi, afterEach } from "vitest";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = window.matchMedia || ((consulta) => ({ matches: true, media: consulta, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
globalThis.ResizeObserver = globalThis.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} };
globalThis.IntersectionObserver = globalThis.IntersectionObserver || class { observe() {} unobserve() {} disconnect() {} };
vi.setConfig({ testTimeout: 60000 });

// ---------------------------------------------------------------- Montagem da tela
let raiz = null;
let contenedor = null;
afterEach(() => {
  if (raiz) act(() => raiz.unmount());
  contenedor?.remove();
  raiz = null;
  contenedor = null;
});

const INSTANTE = new Date().toISOString();
const PEDIDOS_DA_MESA_01 = [{
  id: "P1", lojaId: 9, table: "Mesa 01", command: "C-P1", status: "delivered", paymentStatus: "open", createdAtISO: INSTANTE, updatedAtISO: INSTANTE,
  items: [
    { productId: 1, name: "Porção de fritas", price: 30, quantity: 1 },
    { productId: 2, name: "Cerveja", price: 10, quantity: 4 },
  ],
}];
const FORMAS_DE_PAGAMENTO = [{ id: 1, nome: "Dinheiro", tipo: "dinheiro", active: true }, { id: 2, nome: "PIX", tipo: "pix", active: true }];

/** Banco de mentira: responde só às funções do pagamento parcial e registra cada chamada. */
function criarBancoFalso() {
  const pagamentosGravados = [];
  const chamadas = [];
  return {
    gravados: pagamentosGravados,
    chamadas,
    rpc: async (nome, argumentos) => {
      chamadas.push([nome, argumentos]);
      if (nome === "app_conta_parciais") return { data: [...pagamentosGravados], error: null };
      if (nome === "app_conta_receber_parcial") {
        const pagamento = {
          id: pagamentosGravados.length + 1, pedidoIds: argumentos.p_pedido_ids, forma: argumentos.p_forma, valor: argumentos.p_valor,
          itens: argumentos.p_itens, pagador: argumentos.p_pagador, criadoEm: INSTANTE,
        };
        pagamentosGravados.push(pagamento);
        return { data: pagamento, error: null };
      }
      return { data: null, error: { code: "PGRST202", message: "could not find the function" } };
    },
  };
}
const BANCO_SEM_MIGRATION_324 = { rpc: async () => ({ data: null, error: { code: "PGRST202", message: "could not find the function" } }) };

const aguardarTela = () => act(async () => { await new Promise((resolver) => setTimeout(resolver, 40)); });
const porTestId = (id) => contenedor.querySelector(`[data-testid="${id}"]`);
const clicar = async (alvo) => { await act(async () => { alvo.click(); }); await aguardarTela(); };
const botaoPorRotulo = (rotulo) => contenedor.querySelector(`[aria-label="${rotulo}"]`);
const botaoComTextoExato = (dentroDe, texto) => [...dentroDe.querySelectorAll("button")].find((botao) => botao.textContent.trim() === texto);
const botaoQueContem = (texto) => [...contenedor.querySelectorAll("button")].find((botao) => botao.textContent.includes(texto));
const chamadaDoPagamentoParcial = (banco) => banco.chamadas.find(([nome]) => nome === "app_conta_receber_parcial");

async function montarCaixa(supabase, propriedades = {}) {
  const { default: CashierPdv } = await import("./CashierPdv.jsx");
  contenedor = document.createElement("div");
  document.body.appendChild(contenedor);
  raiz = createRoot(contenedor);
  await act(async () => raiz.render(
    <CashierPdv
      orders={PEDIDOS_DA_MESA_01} formasPagamento={FORMAS_DE_PAGAMENTO} lojaInfo={{ id: 9, nome: "Burger Station" }}
      currentUser={{ id: 1, name: "Admin", role: "admin", accessIds: ["cashier", "admin"] }} caixaAberto={{ id: 1 }} supabase={supabase}
      {...propriedades}
    />,
  ));
  await aguardarTela();
}
const abrirMesa = () => clicar([...contenedor.querySelectorAll('[data-testid="lista-unica-card"]')][0]);

// Digita o nome de quem vai pagar na tela de dividir a conta.
async function digitarNomeDoPagador(nome) {
  const campo = porTestId("dividir-nome-pagador");
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(campo, nome);
    campo.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("PDV: pagamento parcial com a mesa aberta", () => {
  it("paga meia porção e 2 cervejas, mostra o que ficou em aberto e mantém a mesa", async () => {
    const banco = criarBancoFalso();
    await montarCaixa(banco);
    await abrirMesa();
    await clicar(porTestId("btn-pagamento-parcial"));
    await clicar(botaoPorRotulo("Meia Porção de fritas"));
    await clicar(botaoPorRotulo("Somar Cerveja"));
    await clicar(botaoPorRotulo("Somar Cerveja"));
    // 15 + 20 = 35, mais 10% de serviço
    expect(porTestId("parcial-valor").value).toBe("38,50");
    await clicar(botaoComTextoExato(porTestId("modal-pagamento-parcial"), "PIX"));
    await clicar(porTestId("parcial-confirmar"));

    const [, argumentos] = chamadaDoPagamentoParcial(banco);
    expect(argumentos).toMatchObject({ p_pedido_ids: ["P1"], p_forma: "PIX", p_valor: 38.5, p_caixa_id: 1 });
    expect(argumentos.p_itens.map((item) => [item.nome, item.qtd])).toEqual([["Porção de fritas", 0.5], ["Cerveja", 2]]);

    const cupom = porTestId("pre-conta-iframe").getAttribute("srcdoc");
    expect(cupom).toContain("JÁ PAGO");
    expect(cupom).toContain("½x Porção de fritas");
    expect(cupom).toContain("2x Cerveja");
    expect(cupom).toContain("VALOR EM ABERTO");
    expect(cupom).toContain("38,50");
    await clicar(porTestId("pre-conta-fechar"));

    expect(porTestId("resumo-pago-aberto").textContent).toContain("38,50");
    expect(porTestId("lista-unica-parcial").textContent).toContain("38,50");
  });

  it("ao dividir por itens, a pré-conta informa qual produto foi pago, mesmo depois de deixar a parte em aberto", async () => {
    const banco = criarBancoFalso();
    await montarCaixa(banco);
    await abrirMesa();
    await clicar(botaoQueContem("Dividir conta"));
    await clicar(botaoQueContem("Por itens"));
    await clicar(botaoQueContem("1x Porção de fritas"));
    await clicar(botaoQueContem("Lançar pagamento"));
    await clicar(botaoQueContem("Deixar parte em aberto"));

    const [, argumentos] = chamadaDoPagamentoParcial(banco);
    expect(argumentos.p_itens.map((item) => [item.nome, item.qtd, item.valor])).toEqual([["Porção de fritas", 1, 33]]);

    await clicar(porTestId("lista-unica-preconta"));
    const cupom = porTestId("pre-conta-iframe").getAttribute("srcdoc");
    expect(cupom).toContain("JÁ PAGO");
    expect(cupom).toContain("ITENS EM ABERTO");
    expect(cupom).not.toContain("Pagamento por valor"); // pagamento por itens, não por valor
  });

  it("na tela de dividir, o item já pago fica marcado e não volta para a cobrança", async () => {
    const banco = criarBancoFalso();
    banco.gravados.push({
      id: 1, pedidoIds: ["P1"], forma: "PIX", valor: 55, criadoEm: INSTANTE,
      itens: [
        { pedidoId: "P1", nome: "Porção de fritas", preco: 30, qtd: 1, valor: 33 },
        { pedidoId: "P1", nome: "Cerveja", preco: 10, qtd: 2, valor: 22 },
      ],
    });
    await montarCaixa(banco);
    await abrirMesa();
    await clicar(botaoQueContem("Dividir conta"));
    await clicar(botaoQueContem("Por itens"));

    const itemPago = porTestId("dividir-item-pago");
    expect(itemPago.textContent).toContain("Porção de fritas");
    expect(itemPago.textContent).toContain("✓ Pago");
    expect(itemPago.disabled).toBe(true);

    const cerveja = porTestId("dividir-item");
    const textoDaCerveja = cerveja.textContent;
    expect(textoDaCerveja).toContain("Já pago 2 · falta 2");
    expect(textoDaCerveja).toContain("22,00");
    await clicar(cerveja);
    await clicar(botaoQueContem("Lançar pagamento"));
    expect([...contenedor.querySelectorAll('[data-testid="dividir-item-pago"]')]).toHaveLength(2);
  });

  it("na conta dividida, o nome de quem pagou é gravado no pagamento e sai na pré-conta", async () => {
    const banco = criarBancoFalso();
    await montarCaixa(banco);
    await abrirMesa();
    await clicar(botaoQueContem("Dividir conta"));
    await digitarNomeDoPagador("Marco");
    await clicar(botaoQueContem("Lançar pagamento"));
    expect(porTestId("dividir-nome-pagador").value).toBe("");
    expect(contenedor.textContent).toContain("Marco · Parte 1 de 4");
    await clicar(botaoQueContem("Deixar parte em aberto"));

    const [, argumentos] = chamadaDoPagamentoParcial(banco);
    expect(argumentos.p_pagador).toBe("Marco · Parte 1 de 4");
    await clicar(porTestId("lista-unica-preconta"));
    expect(porTestId("pre-conta-iframe").getAttribute("srcdoc")).toContain("Marco · Parte 1 de 4");
  });

  it("a tela de venda concluída exibe o nome de quem pagou", async () => {
    await montarCaixa(criarBancoFalso(), { baixarComandas: async () => ({ alertas: [] }) });
    await abrirMesa(); // abre a conta da Mesa 01
    await clicar(botaoQueContem("Dividir conta"));
    await digitarNomeDoPagador("Marco");
    for (let parte = 0; parte < 4; parte++) await clicar(botaoQueContem("Lançar pagamento"));
    await clicar([...contenedor.querySelectorAll("button")].filter((botao) => botao.textContent.includes("← Voltar")).pop());
    expect(contenedor.textContent).toContain("Marco · Parte 1 de 4"); // lista da tela "Receber pagamento"
    await clicar(porTestId("btn-finalizar-f12"));
    if (!porTestId("sucesso-pagamentos")) await clicar(porTestId("btn-finalizar-f12"));
    await aguardarTela();

    const listaDePagamentos = porTestId("sucesso-pagamentos").textContent;
    expect(listaDePagamentos).toContain("Marco · Parte 1 de 4 · Dinheiro");
    expect(listaDePagamentos).toContain("Parte 4 de 4 · Dinheiro");
  });

  // Achado no teste real em HML (14/12): o item pago em parte entrava inteiro e a sobra saía de OUTRO pedido.
  it("item pago em parte entra na cobrança só com o que falta dele, sem abater o mesmo produto de outro pedido", async () => {
    const pedidoComSmash = (id, quantity) => ({ ...PEDIDOS_DA_MESA_01[0], id, command: `C-${id}`, items: [{ productId: 3, name: "Smash", price: 30, quantity }] });
    const banco = criarBancoFalso();
    banco.gravados.push({
      id: 1, pedidoIds: ["A", "B"], forma: "PIX", valor: 44, criadoEm: INSTANTE,
      itens: [
        { pedidoId: "A", nome: "Smash", preco: 30, qtd: 1, valor: 33 },
        { pedidoId: "B", nome: "Smash", preco: 30, qtd: 0.3333, valor: 11 },
      ],
    });
    await montarCaixa(banco, { orders: [pedidoComSmash("A", 2), pedidoComSmash("B", 1)] });
    await abrirMesa(); // abre a conta com os pedidos A e B
    await clicar(botaoQueContem("Dividir conta"));
    await clicar(botaoQueContem("Por itens"));
    await clicar(botaoQueContem("Já pago ⅓ · falta ⅔"));
    await clicar(botaoQueContem("Lançar pagamento"));
    await clicar(botaoQueContem("Deixar parte em aberto"));

    const [, argumentos] = chamadaDoPagamentoParcial(banco);
    expect(argumentos.p_valor).toBe(22);
    expect(argumentos.p_itens.map((item) => [item.pedidoId, item.qtd, item.valor])).toEqual([["B", 0.6667, 22]]);
  });

  it("o botão da lista abre a pré-conta diretamente", async () => {
    await montarCaixa(criarBancoFalso());
    await clicar(porTestId("lista-unica-preconta"));
    expect(porTestId("pre-conta-iframe").getAttribute("srcdoc")).toContain("Porção de fritas");
  });

  it("banco sem a migration 324 não oferece o pagamento parcial", async () => {
    await montarCaixa(BANCO_SEM_MIGRATION_324);
    await abrirMesa();
    expect(porTestId("btn-pagamento-parcial")).toBeNull();
    expect(porTestId("btn-pre-conta-resumo")).not.toBeNull();
  });
});

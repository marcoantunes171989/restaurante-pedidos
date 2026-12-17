// @vitest-environment jsdom
// Faixa do turno do caixa: o botão fechado mostra um resumo curto e, ao clicar, abre a janela
// "Resumo do turno" com cartões, análise financeira, cozinha, contas em aberto e pagamentos de hoje.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import PdvStatsBar from "./PdvStatsBar.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const montados = [];

afterEach(() => {
  montados.splice(0).forEach(({ root, el }) => {
    act(() => root.unmount());
    el.remove();
  });
  document.body.innerHTML = "";
});

/** Pedido pago de R$ `preco` (um item), com cliente "Ana" nos ids ímpares. */
const pedidoPago = (id, mesa, forma, preco, quando, extra = {}) => ({
  id,
  table: mesa,
  pagamentoForma: forma,
  updatedAtISO: quando,
  taxaServico: 0,
  paymentStatus: "paid",
  customer: id % 2 ? "Ana" : "",
  items: [{ name: "X", price: preco, quantity: 1 }],
  ...extra,
});

const AGORA = new Date("2026-12-16T15:30:00");

const turnoCheio = {
  agora: AGORA,
  mesasDisponiveis: 6,
  mesasOcupadas: 4,
  totalMesas: 10,
  pagamentoPendente: 2,
  pagamentoFinalizado: 7,
  faturamentoDia: 1234.5,
  ticketMedio: 61.7,
  taxaPct: 10,
  cozinha: { recebido: 1, preparando: 2, pronto: 3, retirado: 4 },
  contasAbertas: [
    { key: "a", mesa: "Mesa 01", externo: false, total: 55, cliente: "Zé", comandas: ["12", "13"], solicitada: true, telefone: "1199" },
    { key: "b", mesa: "Externo · Entrega", externo: true, total: 20, comandas: ["D-5"], pendentePreparo: true },
    { key: "c", mesa: "Externo · Retirada", externo: true, total: 30 },
    { key: "d", mesa: "Mesa 02", externo: false, total: 10, comandas: [null, ""] },
    { key: "e", mesa: "Externo", externo: true, total: 11 },
  ],
  pagosHoje: [
    pedidoPago(1, "Mesa 01", "PIX", 100, "2026-12-16T10:00:00Z"),
    pedidoPago(2, "Externo · Entrega", "PIX + Dinheiro", 50, "2026-12-16T12:00:00Z", { command: "D-9" }),
    pedidoPago(3, "", "", 20, "2026-12-16T11:00:00Z", { command: "C-7" }),
    pedidoPago(4, "Mesa 09", "Cartão", 33, "2026-12-16T09:00:00Z"),
  ],
};

/** 40 pedidos de mesa pagos em horas diferentes, para testar o corte da lista em 30. */
const turnoComMuitosPagamentos = {
  ...turnoCheio,
  pagosHoje: Array.from({ length: 40 }, (_, i) => pedidoPago(
    i + 10,
    `Mesa ${i}`,
    i % 3 ? "PIX" : "Crédito",
    10 + i,
    `2026-12-16T${String(i % 24).padStart(2, "0")}:10:00Z`,
  )),
};

const turnoVazio = { agora: AGORA };

/** Renderiza a faixa e devolve consultas sobre a faixa fechada e sobre a janela do resumo. */
async function montar(props) {
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  montados.push({ root, el });
  await act(async () => { root.render(<PdvStatsBar {...props} />); });

  const janela = () => document.body.querySelector('[role="dialog"]');
  const botaoDaFaixa = () => el.querySelector("button");
  // Textos dos elementos-folha (sem filhos elemento) de uma linha, na ordem em que aparecem.
  const textosFolha = (no) => [...no.querySelectorAll("*")]
    .filter((n) => n.children.length === 0)
    .map((n) => n.textContent.replace(/\u00a0/g, " ").trim())
    .filter(Boolean);
  const rotuloExato = (texto) => [...janela().querySelectorAll("h3, p")].find((n) => n.textContent === texto);

  return {
    el,
    janela,
    botaoDaFaixa,
    textoDaFaixa: () => el.textContent.replace(/\u00a0/g, " "),
    abrir: () => act(async () => { botaoDaFaixa().click(); }),
    fechar: () => act(async () => {
      [...document.body.querySelectorAll("button")].find((b) => b.textContent === "Fechar resumo").click();
    }),
    /** Valor do cartão de número identificado pelo rótulo. */
    cartao: (rotulo) => rotuloExato(rotulo).parentElement.nextElementSibling.textContent.replace(/\u00a0/g, " "),
    /** Linhas (cada uma como lista de textos) da seção com o título dado. */
    linhasDa: (titulo) => {
      const cabecalho = rotuloExato(titulo);
      const bloco = cabecalho.parentElement;
      return [...bloco.querySelectorAll("li")].map(textosFolha);
    },
    mensagemDe: (titulo) => {
      const bloco = rotuloExato(titulo).parentElement;
      return bloco.querySelector("p.border-dashed")?.textContent ?? null;
    },
    rotuloExato,
  };
}

describe("PdvStatsBar — faixa fechada", () => {
  it("no celular mostra faturamento, mesas livres e pagamentos aguardando, e o convite para ver o resumo", async () => {
    const tela = await montar(turnoCheio);

    expect(tela.janela()).toBeNull();
    expect(tela.textoDaFaixa()).toBe("R$ 1.234,506 livres2 aguardando pagto.Análise completa do turnover resumo");
  });

  it("sem pagamentos pendentes omite o aviso de aguardando pagamento; sem dados mostra zeros", async () => {
    const semPendentes = await montar({ ...turnoCheio, pagamentoPendente: 0 });
    expect(semPendentes.textoDaFaixa()).not.toContain("aguardando pagto.");

    const vazia = await montar(turnoVazio);
    expect(vazia.textoDaFaixa()).toBe("R$ 0,000 livresAnálise completa do turnover resumo");
  });
});

describe("PdvStatsBar — resumo do turno aberto", () => {
  it("abre ao clicar na faixa, com título e data por extenso, e fecha pelo botão Fechar resumo", async () => {
    const tela = await montar(turnoCheio);
    const antes = document.body.innerHTML.length;

    await tela.abrir();

    expect(tela.janela()).not.toBeNull();
    expect(document.body.innerHTML.length).toBeGreaterThan(antes);
    expect(tela.janela().getAttribute("aria-label")).toBe("Resumo do turno");
    expect(tela.janela().querySelector("h2").textContent).toBe("Resumo do turno");
    expect(tela.janela().textContent).toContain("quarta-feira, 16 de dezembro · 15:30");

    await tela.fechar();

    expect(tela.janela()).toBeNull();
    expect(tela.textoDaFaixa()).toContain("Análise completa do turno");
  });

  it("mostra os seis cartões principais com os números do turno", async () => {
    const tela = await montar(turnoCheio);
    await tela.abrir();

    expect({
      disponiveis: tela.cartao("Mesas disponíveis"),
      ocupadas: tela.cartao("Mesas ocupadas"),
      pendente: tela.cartao("Pag. pendente"),
      finalizado: tela.cartao("Pag. finalizado"),
      faturamento: tela.cartao("Faturamento"),
      ticket: tela.cartao("Ticket médio"),
    }).toEqual({
      disponiveis: "6",
      ocupadas: "4",
      pendente: "2",
      finalizado: "7",
      faturamento: "R$ 1.234,50",
      ticket: "R$ 61,70",
    });
  });

  it("calcula a análise financeira: em aberto, ocupação, mesas × delivery (com taxa de 10% nas mesas)", async () => {
    const tela = await montar(turnoCheio);
    await tela.abrir();

    expect(tela.cartao("Em aberto")).toBe("R$ 126,00");
    expect(tela.cartao("Ocupação")).toBe("40%");
    expect(tela.cartao("Mesas (pago)")).toBe("R$ 168,30"); // 110 + 22 + 36,30
    expect(tela.cartao("Delivery")).toBe("R$ 50,00");
  });

  it("separa o total por forma de pagamento (pedido em duas formas é dividido ao meio) com barra e percentual", async () => {
    const tela = await montar(turnoCheio);
    await tela.abrir();

    expect(tela.linhasDa("Por forma de pagamento")).toEqual([
      ["PIX", "R$ 135,00", "11% · 2 pagamentos"],
      ["Cartão", "R$ 36,30", "3% · 1 pagamento"],
      ["Dinheiro", "R$ 25,00", "2% · 1 pagamento"],
      ["Não informado", "R$ 22,00", "2% · 1 pagamento"],
    ]);
    const barras = [...tela.rotuloExato("Por forma de pagamento").parentElement.querySelectorAll(".bg-\\[var\\(--pp-primary\\)\\]")];
    expect(barras.map((b) => b.style.width)).toEqual(["11%", "4%", "4%", "4%"]); // mínimo visível de 4%
  });

  it("lista os indicadores do dia", async () => {
    const tela = await montar(turnoCheio);
    await tela.abrir();

    expect(tela.linhasDa("Indicadores do dia")).toEqual([
      ["Pedidos pagos", "4"],
      ["Contas em aberto", "5"],
      ["Abertas · mesa", "2"],
      ["Abertas · delivery", "3"],
      ["Ticket médio mesa", "R$ 56,10"],
      ["Ticket médio delivery", "R$ 50,00"],
      ["Maior venda", "R$ 110,00"],
      ["Potencial do aberto", "R$ 126,00"],
    ]);
  });

  it("mostra o status da cozinha", async () => {
    const tela = await montar(turnoCheio);
    await tela.abrir();

    expect([
      tela.cartao("Recebido"), tela.cartao("Em preparo"), tela.cartao("Pronto"), tela.cartao("Retirado"),
    ]).toEqual(["1", "2", "3", "4"]);
  });

  it("separa as contas em aberto em mesas e delivery, com tipo, nome, cliente e situação", async () => {
    const tela = await montar(turnoCheio);
    await tela.abrir();

    expect(tela.janela().textContent).toContain("Contas em aberto (5)");
    expect(tela.linhasDa("Contas em aberto (5)")).toEqual([
      ["Mesa", "Conta pedida", "Mesa 01", "Zé · 12, 13 · 1199 · Pagamento solicitado", "R$ 55,00"],
      ["Mesa", "Mesa 02", "Cliente não identificado · Em consumo", "R$ 10,00"],
      ["Entrega", "#D-5", "Cliente não identificado · Em preparo", "R$ 20,00"],
      ["Retirada", "Externo · Retirada", "Cliente não identificado · Em consumo", "R$ 30,00"],
      ["Delivery", "Externo", "Cliente não identificado · Em consumo", "R$ 11,00"],
    ]);
    const contagens = [...tela.rotuloExato("Contas em aberto (5)").parentElement.querySelectorAll("span.rounded-full")];
    expect(contagens.map((c) => c.textContent)).toEqual(["2", "3"]);
  });

  it("lista os pagamentos de hoje do mais recente para o mais antigo, com o total já com a taxa", async () => {
    const tela = await montar(turnoCheio);
    await tela.abrir();

    expect(tela.linhasDa("Pagamentos de hoje (4)")).toEqual([
      ["Delivery", "Externo · Entrega", "Cliente · Pedido Nº 2 · PIX + Dinheiro", "R$ 50,00"],
      ["Mesa", "Comanda Nº C-7", "Ana · Pedido Nº 3", "R$ 22,00"],
      ["Mesa", "Mesa Nº 01", "Ana · Pedido Nº 1 · PIX", "R$ 110,00"],
      ["Mesa", "Mesa Nº 09", "Cliente · Pedido Nº 4 · Cartão", "R$ 36,30"],
    ]);
  });

  it("mostra só os 30 pagamentos mais recentes, mas informa o total do dia", async () => {
    const tela = await montar(turnoComMuitosPagamentos);
    await tela.abrir();

    const linhas = tela.linhasDa("Pagamentos de hoje (40)");
    expect(linhas).toHaveLength(30);
    expect(linhas[0]).toEqual(["Mesa", "Mesa Nº 23", "Ana · Pedido Nº 33 · PIX", "R$ 36,30"]);
    expect(linhas[29]).toEqual(["Mesa", "Mesa Nº 29", "Ana · Pedido Nº 39 · PIX", "R$ 42,90"]);
    expect(tela.cartao("Mesas (pago)")).toBe("R$ 1.298,00");
    expect(tela.cartao("Delivery")).toBe("R$ 0,00");
    expect(tela.linhasDa("Por forma de pagamento")).toEqual([
      ["PIX", "R$ 843,70", "68% · 26 pagamentos"],
      ["Crédito", "R$ 454,30", "37% · 14 pagamentos"],
    ]);
  });

  it("sem nenhum dado mostra zeros e as mensagens de lista vazia", async () => {
    const tela = await montar(turnoVazio);
    await tela.abrir();

    expect(["Mesas disponíveis", "Mesas ocupadas", "Pag. pendente", "Pag. finalizado"].map(tela.cartao)).toEqual(["0", "0", "0", "0"]);
    expect([tela.cartao("Faturamento"), tela.cartao("Ticket médio"), tela.cartao("Ocupação")]).toEqual(["R$ 0,00", "R$ 0,00", "0%"]);
    expect(tela.janela().textContent).toContain("Nenhum pagamento registrado hoje.");
    expect(tela.mensagemDe("Contas em aberto (0)")).toBe("Nenhuma conta aberta no momento.");
    expect(tela.mensagemDe("Pagamentos de hoje (0)")).toBe("Nenhum pagamento registrado hoje.");
    expect(tela.linhasDa("Indicadores do dia").map(([, valor]) => valor)).toEqual([
      "0", "0", "0", "0", "R$ 0,00", "R$ 0,00", "R$ 0,00", "R$ 0,00",
    ]);
  });

  it("com uma conta e um pagamento, só o grupo correspondente aparece com conteúdo", async () => {
    const tela = await montar({ ...turnoCheio, pagosHoje: [turnoCheio.pagosHoje[0]], contasAbertas: [turnoCheio.contasAbertas[0]] });
    await tela.abrir();

    expect(tela.linhasDa("Contas em aberto (1)")).toEqual([
      ["Mesa", "Conta pedida", "Mesa 01", "Zé · 12, 13 · 1199 · Pagamento solicitado", "R$ 55,00"],
    ]);
    expect(tela.janela().textContent).toContain("Nenhum pedido delivery em aberto.");
    expect(tela.linhasDa("Pagamentos de hoje (1)")).toEqual([["Mesa", "Mesa Nº 01", "Ana · Pedido Nº 1 · PIX", "R$ 110,00"]]);
  });
});

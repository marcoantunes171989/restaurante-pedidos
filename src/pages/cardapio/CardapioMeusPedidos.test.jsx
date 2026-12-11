// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import CardapioMeusPedidos from "./CardapioMeusPedidos";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, container;
afterEach(() => { if (root) act(() => root.unmount()); container?.remove(); root = container = null; vi.restoreAllMocks(); });
const botao = (txt) => [...container.querySelectorAll("button")].find((b) => ((b.getAttribute("aria-label") || "") + " " + (b.textContent || "")).includes(txt));
const clicar = (el) => act(() => el.dispatchEvent(new MouseEvent("click", { bubbles: true })));

const PEDIDO = { id: "PED-0001042", createdAt: "14:32", status: "preparing", setorStatus: {}, table: "Externo · Entrega", pagamentoForma: "Dinheiro", pagamentoTrocoPara: 100, enderecoEntrega: "Rua Exemplo, 123 · Centro", items: [{ quantity: 1, name: "X-Bacon", price: 28.9 }] };
const OUTRO = { ...PEDIDO, id: "PED-0001043", status: "received", items: [{ quantity: 2, name: "Suco", price: 9 }] };
const CANCELADO = { ...PEDIDO, id: "PED-0000988", status: "cancelled", cancelReason: "item indisponível" };
const ROTULOS = { received: "Recebido", preparing: "Em preparação", ready: "Pronto para entrega", delivered: "Entregue", cancelled: "Cancelado" };

function montar(props = {}) {
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
  const base = {
    loja: { nome: "Burger Station" }, meusPedidos: [], anteriores: [], pedidosOffline: false, onFechar: vi.fn(),
    modoExterno: true, currentTable: null, comanda: null,
    statusGeralConta: null, tomStatusGeral: "info", contaAbertaEm: "14:30", totalMesa: 28.9, pagamentoPosteriorConta: false,
    fidRegraPub: null, pontosGanharConta: 0, clienteIdentificado: false, saldoPontos: 0,
    setoresDoPedido: () => ["Cozinha"], modoEntregaPedido: () => "entrega", statusClienteLabel: (o) => ROTULOS[o.status],
    resumoMesa: { taxa: 0 }, taxaPct: 10, subtotal: 28.9,
    contaSolicitada: false, contaPaga: false, podeFechar: false,
    usarPontos: false, onUsarPontosChange: vi.fn(), solicitando: false, onSolicitarFechamento: vi.fn(),
  };
  act(() => root.render(<CardapioMeusPedidos {...base} {...props} />));
  return { ...base, ...props };
}

describe("Meus pedidos e acompanhamento (visual Premium)", () => {
  it("sem pedidos: mensagem vazia e botão para voltar ao cardápio", () => {
    const p = montar();
    expect(container.textContent).toContain("Nenhum pedido para acompanhar ainda.");
    clicar(botao("Voltar ao cardápio"));
    expect(p.onFechar).toHaveBeenCalled();
  });

  it("offline sem pedidos: avisa que não foi possível consultar (não diz que não há pedido)", () => {
    montar({ pedidosOffline: true });
    expect(container.querySelector('[data-testid="acompanhamento-indisponivel"]')).not.toBeNull();
    expect(container.textContent).not.toContain("Nenhum pedido para acompanhar ainda.");
  });

  it("um pedido em andamento: abre direto no acompanhamento, com linha do tempo e detalhes reais", () => {
    montar({ meusPedidos: [PEDIDO] });
    const texto = container.textContent;
    expect(texto).toContain("Pedido Nº 1042");
    expect(texto).toContain("Pedido feito às");
    expect(container.querySelector('[aria-current="step"]').textContent).toContain("Em preparação");
    expect(texto).toContain("X-Bacon");
    expect(texto).toContain("Rua Exemplo, 123 · Centro");
    expect(texto).toMatch(/Dinheiro · troco para R\$\s100,00/);
    expect(texto).not.toContain("Cancelar pedido"); // depende do banco: fica oculto
    clicar(botao("Voltar para meus pedidos"));
    expect(container.textContent).toContain("Em andamento");
  });

  it("vários pedidos: lista com situação de cada um e abre o escolhido", () => {
    montar({ meusPedidos: [OUTRO, PEDIDO], anteriores: [CANCELADO] });
    expect(container.textContent).toContain("Em andamento");
    expect(container.textContent).toContain("Anteriores");
    expect(container.textContent).toContain("2x Suco");
    clicar(botao("Acompanhar pedido 1043"));
    expect(container.textContent).toContain("Pedido Nº 1043");
    expect(container.querySelector('[aria-current="step"]').textContent).toContain("Pedido recebido");
  });

  it("pedido cancelado: aviso com o motivo real e caminho para novo pedido", () => {
    const p = montar({ anteriores: [CANCELADO] });
    clicar(botao("Ver detalhes do pedido 0988"));
    expect(container.textContent).toContain("Pedido cancelado");
    expect(container.textContent).toContain("Motivo: item indisponível");
    expect(container.querySelector(".cx-lt")).toBeNull();
    clicar(botao("Fazer novo pedido"));
    expect(p.onFechar).toHaveBeenCalled();
  });

  it("Pedir de novo: aparece nos pedidos concluídos (não nos cancelados) e chama a ação com o pedido", () => {
    const ENTREGUE = { ...PEDIDO, id: "PED-0001017", status: "delivered" };
    const p = montar({ anteriores: [ENTREGUE, CANCELADO], onPedirDeNovo: vi.fn() });
    expect(botao("Pedir de novo o pedido 0988")).toBeUndefined();
    clicar(botao("Pedir de novo o pedido 1017"));
    expect(p.onPedirDeNovo).toHaveBeenCalledWith(ENTREGUE);
  });

  it("Cancelar pedido: só aparece quando a regra permite e chama a ação com o pedido", () => {
    const p = montar({ meusPedidos: [OUTRO], podeCancelar: (o) => o.status === "received", onCancelarPedido: vi.fn() });
    clicar(botao("Cancelar pedido"));
    expect(p.onCancelarPedido).toHaveBeenCalledWith(OUTRO);
    act(() => root.unmount()); container.remove();
    montar({ meusPedidos: [PEDIDO], podeCancelar: (o) => o.status === "received", onCancelarPedido: vi.fn() }); // já em preparação
    expect(botao("Cancelar pedido")).toBeUndefined();
  });

  it("entrega que já saiu e ainda não foi paga aparece como \"Saiu para entrega\"", () => {
    const EM_ROTA = { ...PEDIDO, status: "delivered", paymentStatus: "open" };
    montar({ meusPedidos: [EM_ROTA], pedidoEmRota: (o, modo) => modo === "entrega" && o.status === "delivered" && o.paymentStatus !== "paid" });
    expect(container.querySelector(".cx-mp-topo-titulo").textContent).toBe("Saiu para entrega");
    expect(container.querySelector('[aria-current="step"]').textContent).toContain("Saiu para entrega");
    expect(container.querySelector(".cx-mp-barra > div").style.width).toBe("80%");
  });

  it("pedido pronto e despachado: entregador, hora de saída e código de entrega", () => {
    const DESPACHADO = { ...PEDIDO, status: "ready", paymentStatus: "open", entregadorNome: "Carlos", saiuEntregaEmISO: "2026-12-07T23:08:00Z", codigoEntrega: "4721" };
    montar({ meusPedidos: [DESPACHADO], pedidoEmRota: (o) => o.status === "ready" && !!o.saiuEntregaEmISO });
    expect(container.querySelector(".cx-mp-topo-titulo").textContent).toBe("Saiu para entrega");
    expect(container.querySelector(".cx-mp-topo-frase").textContent).toBe("Com Carlos. Seu pedido está a caminho.");
    expect(container.querySelector(".cx-mp-topo-cap").textContent).toBe("Saiu às");
    expect(container.querySelector(".cx-mp-codigo-num").textContent).toBe("4721");
    expect(container.querySelector('[aria-current="step"]').textContent).toContain("Saiu para entrega");
  });

  it("\"Falar com a loja\" só aparece quando a loja tem WhatsApp", () => {
    montar({ meusPedidos: [PEDIDO] });
    expect(container.querySelector("a.cx-sec")).toBeNull();
    act(() => root.unmount()); container.remove();
    montar({ meusPedidos: [PEDIDO], urlFalarComLoja: "https://wa.me/5511999999999" });
    expect(container.querySelector("a.cx-sec").getAttribute("href")).toBe("https://wa.me/5511999999999");
  });

  it("conta: quando pode fechar, o botão fica habilitado e chama onSolicitarFechamento", () => {
    const p = montar({ meusPedidos: [OUTRO, PEDIDO], podeFechar: true, statusGeralConta: "Pedidos entregues", tomStatusGeral: "success" });
    expect(container.textContent).toContain("Fechamento disponível");
    const b = botao("Solicitar fechamento da conta");
    expect(b.disabled).toBe(false);
    clicar(b);
    expect(p.onSolicitarFechamento).toHaveBeenCalled();
  });

  it("conta: sem poder fechar, o botão fica travado e explica", () => {
    montar({ meusPedidos: [OUTRO, PEDIDO] });
    expect(botao("Solicitar fechamento da conta").disabled).toBe(true);
    expect(container.textContent).toContain("Disponível quando todos os pedidos forem entregues.");
  });

  it("com saldo de pontos, marcar \"usar pontos\" chama onUsarPontosChange", () => {
    const p = montar({ meusPedidos: [OUTRO, PEDIDO], saldoPontos: 240, saldoReais: 12 });
    expect(container.textContent).toContain("240 pontos de fidelidade");
    clicar(container.querySelector('.cx-mp-usar-pontos input[type="checkbox"]'));
    expect(p.onUsarPontosChange).toHaveBeenCalledWith(true);
  });

  it("mesa (QR): o título é a mesa e a conta mostra a comanda", () => {
    montar({ modoExterno: false, currentTable: "Mesa 05", comanda: "DEMO-0001", meusPedidos: [OUTRO, PEDIDO], modoEntregaPedido: () => "mesa" });
    expect(container.querySelector(".cx-cab-titulo").textContent).toBe("Mesa Nº 05");
    expect(container.textContent).toContain("Comanda Nº DEMO-0001");
  });
});

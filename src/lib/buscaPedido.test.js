import { describe, expect, it } from "vitest";
import { indicePedido, pedidoCombinaBuscaCompleta, ehBuscaPorNumero, normalizarBusca } from "./buscaPedido";

const EXT = {
  id: "PED-392856282", numero: 4, table: "Externo · Consumo no local", command: "EXT-465499", customer: "Marco", clienteTelefone: "18981465499",
  status: "received", paymentStatus: "open", pagamentoForma: "PIX", items: [{ name: "Smash Duplo", quantity: 2, price: 32.9 }],
  createdAt: "02:51", createdAtISO: "2026-12-11T05:51:00Z",
};
const ZAP = { ...EXT, id: "PED-111111111", numero: 7, origem: "whatsapp", table: "Externo · Entrega", customer: "Ana Souza", pagamentoForma: "Cartão de Débito", paymentStatus: "paid", status: "delivered" };
const MESA = { id: "PED-222222222", numero: 9, table: "Mesa 05", command: "HAM-000012", customer: "Bia", status: "preparing", paymentStatus: "open", items: [{ name: "X-Tudo", quantity: 1, price: 34.9 }], createdAt: "12:10" };
const q = (o, t) => pedidoCombinaBuscaCompleta(o, t);

describe("busca completa de pedidos", () => {
  it("tipo: externo, interno, whatsapp, entrega, retirada, mesa, no local", () => {
    expect(q(EXT, "externo")).toBe(true);
    expect(q(MESA, "externo")).toBe(false);
    expect(q(MESA, "interno")).toBe(true);
    expect(q(EXT, "interno")).toBe(false);
    expect(q(ZAP, "whatsapp")).toBe(true);
    expect(q(EXT, "whatsapp")).toBe(false);
    expect(q(ZAP, "entrega")).toBe(true);
    expect(q(EXT, "no local")).toBe(true);
    expect(q(MESA, "mesa")).toBe(true);
  });
  it("forma de pagamento e situação do pagamento", () => {
    expect(q(EXT, "pix")).toBe(true);
    expect(q(ZAP, "cartao")).toBe(true);
    expect(q(ZAP, "débito")).toBe(true);
    expect(q(ZAP, "pago")).toBe(true);
    expect(q(EXT, "pago")).toBe(false);
    expect(q(EXT, "em aberto")).toBe(true);
  });
  it("situação do pedido, cliente, telefone, item, comanda real e valor", () => {
    expect(q(MESA, "preparo")).toBe(true);
    expect(q(ZAP, "entregue")).toBe(true);
    expect(q(EXT, "novo")).toBe(true);
    expect(q(ZAP, "ana souza")).toBe(true);
    expect(q(EXT, "81465499")).toBe(true);
    expect(q(EXT, "smash")).toBe(true);
    expect(q(MESA, "ham-000012")).toBe(true);
    expect(q(EXT, "ext-465499")).toBe(false); // chave técnica escondida
    expect(q(MESA, "r$ 34,90")).toBe(true);
    expect(q(MESA, "34,90")).toBe(true);
  });
  it("várias palavras: todas precisam casar, em qualquer ordem", () => {
    expect(q(ZAP, "whatsapp pago cartao")).toBe(true);
    expect(q(ZAP, "pago whatsapp pix")).toBe(false);
    expect(q(MESA, "interno preparo bia")).toBe(true);
  });
  it("número do pedido: só pelo número, não por dígitos soltos", () => {
    expect(ehBuscaPorNumero("Pedido Nº 4")).toBe(true);
    expect(ehBuscaPorNumero("#4")).toBe(true);
    expect(ehBuscaPorNumero("R5")).toBe(true);
    expect(ehBuscaPorNumero("pix")).toBe(false);
    expect(q(EXT, "#4")).toBe(true);
    expect(q(ZAP, "#4")).toBe(false);
    expect(q(ZAP, "R7")).toBe(false); // Entrega = D
    expect(q(ZAP, "D7")).toBe(true);
  });
  it("trecho do PED- só com 'ped' ou 5+ dígitos", () => {
    expect(q(EXT, "ped-392856")).toBe(true);
    expect(q(EXT, "392856282")).toBe(true);
    expect(q(ZAP, "39285")).toBe(false);
  });
  it("vazio mostra tudo; sem acento e sem maiúsculas", () => {
    expect(q(EXT, "")).toBe(true);
    expect(q(EXT, "   ")).toBe(true);
    expect(normalizarBusca("  CARTÃO  de   Débito ")).toBe("cartao de debito");
    expect(indicePedido(null)).toBe("");
  });
});

describe("busca de entregas", () => {
  const ROTA = { ...EXT, entregadorNome: "Carlos Lima", saiuEntregaEmISO: "2026-12-11T06:10:00Z", codigoEntrega: "4821" };
  const CONFIRMADA = { ...ROTA, entregueClienteEmISO: "2026-12-11T06:40:00Z" };
  it("acha pelo entregador e pela situação da entrega", () => {
    expect(q(ROTA, "carlos")).toBe(true);
    expect(q(ROTA, "em rota")).toBe(true);
    expect(q(ROTA, "despachado")).toBe(true);
    expect(q(ROTA, "confirmada")).toBe(false);
    expect(q(CONFIRMADA, "entrega confirmada")).toBe(true);
    expect(q(CONFIRMADA, "em rota")).toBe(false);
    expect(q(EXT, "carlos")).toBe(false);
  });
  it("não indexa o código de entrega do cliente", () => {
    expect(q(ROTA, "4821")).toBe(false);
  });
});

import { itemCombinaBusca } from "./buscaPedido";

describe("busca em clientes, pesquisas e permanência (itemCombinaBusca)", () => {
  const P_PIX = { ...EXT, id: "PED-1", numero: 4 };
  const P_CARTAO = { ...ZAP, id: "PED-2", numero: 7 };
  const textos = ["Marco Antunes", "18981465499"];
  const m = (t, pedidos = [P_PIX, P_CARTAO]) => itemCombinaBusca(t, textos, pedidos);
  it("vazio mostra tudo; nome e telefone do próprio item", () => {
    expect(m("")).toBe(true);
    expect(m("marco")).toBe(true);
    expect(m("81465499")).toBe(true);
    expect(m("joana")).toBe(false);
  });
  it("palavras podem vir do item e dos pedidos dele", () => {
    expect(m("marco pix")).toBe(true);
    expect(m("marco whatsapp")).toBe(true);
    expect(m("marco dinheiro")).toBe(false);
    expect(m("externo cartao")).toBe(true);
  });
  it("número do pedido casa só pelo número em algum pedido do item", () => {
    expect(m("Pedido Nº 4")).toBe(true);
    expect(m("#7")).toBe(true);
    expect(m("#5")).toBe(false);
    expect(m("D7")).toBe(true);
    expect(m("R7")).toBe(false);
    expect(m("#4", [])).toBe(false);
  });
  it("item sem pedidos continua achando pelos textos", () => {
    expect(itemCombinaBusca("comanda 12", ["HAM-000012 comanda 12"], [])).toBe(true);
    expect(itemCombinaBusca("pix", ["x"], [undefined])).toBe(false);
  });
});

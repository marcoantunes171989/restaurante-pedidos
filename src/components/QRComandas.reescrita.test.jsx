// @vitest-environment jsdom
// Caracterização do gerador de comandas e do painel gerencial: o HTML renderizado não pode mudar na reescrita.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { GeradorComandas } from "./QRComandas.jsx";
import DashboardGerencial from "../pages/admin/DashboardGerencial.jsx";

const agora = "2026-12-16T12:00:00.000Z";
const orders = [
  { id: 1, table: "Mesa 1", status: "delivered", paymentStatus: "paid", createdAtISO: agora, updatedAtISO: agora, items: [{ name: "Burger", price: 30, quantity: 2, productId: 1 }], command: "HAM-000001" },
  { id: 2, table: "Mesa 2", status: "received", paymentStatus: "pending", createdAtISO: agora, items: [{ name: "Suco", price: 8, quantity: 1, productId: 2 }], command: "HAM-000002" },
];
const products = [{ id: 1, name: "Burger", price: 30, estoque: 1, estoqueMinimo: 5, active: true }, { id: 2, name: "Suco", price: 8, active: true }];
const comandas = [{ codigo: "HAM-000001", ativa: true }, { codigo: "HAM-000002", ativa: false }, { codigo: "HAM-000003", ativa: true }];

describe("caracterização QRComandas e DashboardGerencial", () => {
  // O painel calcula "Hoje" e "ontem" pelo relógio: sem congelar a hora, o snapshot muda conforme o horário em que o teste roda.
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-17T15:00:00.000Z")); });
  afterEach(() => { vi.useRealTimers(); });

  it("gerador com comandas registradas e logo", () => {
    const props = { prefixoLoja: "HAM", empresa: "Loja X", comandasRegistradas: comandas, orders, lojaId: 1, logoSalvo: "http://x/logo.png", onGerar: () => {} };
    expect(renderToStaticMarkup(<GeradorComandas {...props} />)).toMatchSnapshot();
  });
  it("gerador sem comandas e sem logo", () => {
    const props = { prefixoLoja: "CMD", empresa: "Restaurante", comandasRegistradas: [], orders: [], lojaId: 1, onGerar: () => {} };
    expect(renderToStaticMarkup(<GeradorComandas {...props} />)).toMatchSnapshot();
  });
  it("dashboard vazio, com pedidos e sem pedidos", () => {
    for (const props of [{}, { orders, products, lojaNome: "Loja" }, { orders: [], products }]) {
      expect(renderToStaticMarkup(<DashboardGerencial {...props} />)).toMatchSnapshot();
    }
  });
});

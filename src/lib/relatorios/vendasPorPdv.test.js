import { describe, expect, it } from "vitest";
import { SEM_PDV, vendasPorPdv } from "./vendasPorPdv.js";

const pago = (id, pdvId, preco, extra = {}) => ({ id, pdvId, status: "delivered", paymentStatus: "paid", table: "Balcão", items: [{ price: preco, quantity: 1 }], cobrado: { total: preco, taxa: 0 }, ...extra });
const PDVS = [
  { id: 1, codigo: "01", nome: "Caixa", ativo: true },
  { id: 2, codigo: "02", nome: "Balcão", ativo: true },
  { id: 3, codigo: "03", nome: "Antigo", ativo: false },
];

describe("vendasPorPdv", () => {
  it("soma pedidos pagos e valor por PDV, com ticket e participação", () => {
    const r = vendasPorPdv([pago("a", 1, 100), pago("b", 1, 50), pago("c", 2, 50)], PDVS);
    const l1 = r.linhas.find((l) => l.id === 1);
    expect(l1).toMatchObject({ pedidos: 2, valor: 150, ticket: 75 });
    expect(l1.pctValor).toBeCloseTo(75);
    expect(r).toMatchObject({ totalPedidos: 3, totalValor: 200, ticket: 66.67, pdvsComVenda: 2 });
    expect(r.maior.id).toBe(1);
  });
  it("cancelado e em aberto não contam como venda, mas aparecem nas colunas próprias", () => {
    const r = vendasPorPdv([pago("a", 1, 100), { id: "b", pdvId: 1, status: "cancelled", paymentStatus: "open", items: [] }, { id: "c", pdvId: 1, status: "received", paymentStatus: "open", items: [{ price: 30, quantity: 1 }] }], PDVS);
    expect(r.linhas.find((l) => l.id === 1)).toMatchObject({ pedidos: 1, valor: 100, cancelados: 1, abertos: 1 });
    expect(r.cancelados).toBe(1);
  });
  it("pedido sem PDV vai para 'Sem PDV'; a linha só existe quando há pedido nela", () => {
    const sem = vendasPorPdv([pago("a", null, 40), pago("b", 1, 60)], PDVS);
    expect(sem.linhas.at(-1)).toMatchObject({ id: SEM_PDV, rotulo: "Sem PDV", pedidos: 1, valor: 40 });
    expect(sem.semPdvValor).toBe(40);
    expect(vendasPorPdv([pago("b", 1, 60)], PDVS).linhas.some((l) => l.id === SEM_PDV)).toBe(false);
  });
  it("PDV cadastrado sem venda continua na lista, com zeros; inativo é marcado", () => {
    const r = vendasPorPdv([pago("a", 1, 10)], PDVS);
    expect(r.linhas.find((l) => l.id === 2)).toMatchObject({ pedidos: 0, valor: 0, ticket: null });
    expect(r.linhas.find((l) => l.id === 3).rotulo).toContain("(inativo)");
  });
  it("PDV que sumiu da lista não perde a venda", () => {
    const r = vendasPorPdv([pago("a", 99, 70)], PDVS);
    expect(r.linhas.find((l) => l.id === 99)).toMatchObject({ rotulo: "PDV 99", valor: 70 });
  });
  it("agrupa formas de pagamento por PDV, da maior para a menor", () => {
    const r = vendasPorPdv([pago("a", 1, 10, { pagamentoForma: "Pix" }), pago("b", 1, 90, { pagamentoForma: "Dinheiro" }), pago("c", 1, 5)], PDVS);
    expect(r.linhas.find((l) => l.id === 1).formas.map((f) => f.forma)).toEqual(["Dinheiro", "Pix", "Não informado"]);
  });
  it("ordena por faturamento e aguenta entrada vazia", () => {
    expect(vendasPorPdv([pago("a", 2, 500), pago("b", 1, 10)], PDVS).linhas[0].id).toBe(2);
    expect(vendasPorPdv([], [])).toMatchObject({ linhas: [], totalPedidos: 0, totalValor: 0, ticket: null, maior: null });
    expect(vendasPorPdv(undefined, undefined).linhas).toEqual([]);
  });
});

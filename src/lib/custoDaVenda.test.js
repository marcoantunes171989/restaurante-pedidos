import { describe, expect, it, vi } from "vitest";
import { anotarCustos, buscarCustosDasVendas, custoDoItem, haCusto } from "./custoDaVenda.js";
import { rankingProdutos, resumoVendas } from "./relatorios/analiseVendas.js";
import { custoDasVendas } from "../app/relatorios/estoqueAnalise.js";
import { margemDoCupom } from "../app/relatorios/cupomAnalise.js";

const item = (name, extra) => ({ name, price: 100, quantity: 1, ...extra });
const venda = (id, itens) => ({ id, paymentStatus: "paid", status: "delivered", table: "Balcão", createdAtISO: "2026-12-10T15:00:00Z", items: itens, cobrado: { total: 100 * itens.length, taxa: 0 } });
const produtos = [{ name: "Pizza", cost: 60, category: "Pizzas" }];

describe("custo do dia da venda", () => {
  it("custo que sobe de 40 para 60 não muda a venda antiga", () => {
    const pedidos = anotarCustos([venda("A", [item("Pizza")]), venda("B", [item("Pizza")])], [{ pedido: "A", produto: "Pizza", custo: 40 }]);
    const r = resumoVendas(pedidos, produtos);
    expect([r.margem, r.custo]).toEqual([100, 100]); // A: 100-40; B: 100-60
    expect(rankingProdutos(pedidos, produtos)[0]).toMatchObject({ qtd: 2, margem: 100, margemPct: 50 });
    expect(custoDasVendas(pedidos, produtos)).toBe(100);
    expect(pedidos.map((o) => margemDoCupom(o, { Pizza: 60 }))).toEqual([60, 40]);
  });

  it("cupom com item sem custo dá o mesmo lucro do Dashboard", () => {
    const o = venda("A", [item("Pizza", { custoNaVenda: 40 }), item("Bolo", { custoNaVenda: null })]);
    expect([margemDoCupom(o, { Pizza: 60, Bolo: 9 }), resumoVendas([o], [...produtos, { name: "Bolo", cost: 9 }]).margem]).toEqual([60, 60]);
  });

  it("cadastrar o custo depois não cria lucro na venda antiga", () => {
    const pedidos = anotarCustos([venda("A", [item("Pizza")]), venda("B", [item("Pizza")])], [{ pedido: "A", produto: "Pizza", custo: null }]);
    expect(resumoVendas(pedidos, produtos)).toMatchObject({ margem: 40, custo: 60, cobertura: 50 });
  });

  it("produto renomeado ou que ficou sem custo mantém a margem da venda", () => {
    const pedidos = anotarCustos([venda("A", [item("Nome antigo")])], [{ pedido: "A", produto: "Nome antigo", custo: 8 }]);
    expect(resumoVendas(pedidos, produtos)).toMatchObject({ margem: 92, cobertura: 100 });
  });

  it("produto com parte das vendas sem custo não ganha margem inventada no ranking", () => {
    const pedidos = anotarCustos([venda("A", [item("Bolo")]), venda("B", [item("Bolo")])], [{ pedido: "A", produto: "Bolo", custo: 10 }]);
    expect(rankingProdutos(pedidos, [])[0].margem).toBeNull();
    expect(resumoVendas(pedidos, [])).toMatchObject({ margem: 90, cobertura: 50 });
  });

  it("sem registro vale o do cadastro; vendido sem custo continua sem, e zero é 'não se sabe'", () => {
    expect([custoDoItem({}, 60), custoDoItem({ custoNaVenda: 40 }, 60), custoDoItem({ custoNaVenda: null }, 60), custoDoItem({}, 0), custoDoItem({}, undefined)]).toEqual([60, 40, null, null, null]);
  });

  it("com os custos do cadastro zerados, o gravado na venda ainda conta como custo", () => {
    const zerado = [{ name: "Pizza", cost: 0 }];
    const pedidos = anotarCustos([venda("A", [item("Pizza")])], [{ pedido: "A", produto: "Pizza", custo: 40 }]);
    expect([haCusto(zerado, pedidos), haCusto(zerado, [venda("B", [item("Pizza")])])]).toEqual([true, false]);
  });

  it("só anota pedido pago e não muda o original", () => {
    const aberto = { ...venda("A", [item("Pizza")]), paymentStatus: "open" };
    const pago = venda("B", [item("Pizza")]);
    const [x, y] = anotarCustos([aberto, pago], [{ pedido: "A", produto: "Pizza", custo: 1 }, { pedido: "B", produto: "Pizza", custo: 40 }]);
    expect([x, y.items[0].custoNaVenda, pago.items[0].custoNaVenda]).toEqual([aberto, 40, undefined]);
  });

  it("banco sem a migration segue com o cadastro; outro erro é repassado", async () => {
    const rpc = (error) => ({ rpc: vi.fn().mockResolvedValue({ data: null, error }) });
    expect(await buscarCustosDasVendas(rpc({ code: "PGRST202", message: "Could not find the function" }), 1)).toBeNull();
    await expect(buscarCustosDasVendas(rpc({ message: "forbidden" }), 1)).rejects.toBeTruthy();
  });
});

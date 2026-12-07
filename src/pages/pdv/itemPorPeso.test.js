import { describe, expect, it } from "vitest";
import { itemDeProduto, itemPorPeso, orderTotal, produtoPorPeso, rotuloQuantidade } from "./pdvHelpers";
import { agruparItensPorSetorCadastro } from "../../lib/impressaoCozinha";
import { calcularPrato } from "../../lib/balanca/protocoloToledo";
import { montarVendaFiscal } from "../../lib/fiscal/vendaFiscal";

const QUILO = { id: 90, name: "Refeição por kg", price: 79.9, operacao: { vendaPorPeso: true }, fiscal: { unidadeComercial: "KG - Quilograma" } };
const REFRI = { id: 91, name: "Refri lata", price: 7 };

describe("item vendido por peso", () => {
  const prato = calcularPrato({ pesoBrutoKg: 0.942, taraKg: 0.3, precoKg: 79.9 });

  it("vira item em kg com 3 casas e guarda a pesagem", () => {
    const it = itemDeProduto(QUILO, 1, prato);
    expect(produtoPorPeso(QUILO)).toBe(true);
    expect(it).toMatchObject({ productId: 90, quantity: 0.642, price: 79.9, unidade: "kg" });
    expect(it.pesagem).toMatchObject({ brutoKg: 0.942, taraKg: 0.3 });
    expect(itemPorPeso(it)).toBe(true);
    expect(rotuloQuantidade(it)).toBe("0,642 kg");
  });

  it("produto comum continua inteiro, mesmo se vier pesagem", () => {
    const it = itemDeProduto(REFRI, 2, prato);
    expect(it.quantity).toBe(2);
    expect(it.unidade).toBeUndefined();
    expect(rotuloQuantidade(it)).toBe("2x");
  });

  it("total da conta arredonda cada item no centavo", () => {
    const pedido = { items: [itemDeProduto(QUILO, 1, prato), itemDeProduto(REFRI, 2)] };
    expect(orderTotal(pedido)).toBeCloseTo(51.3 + 14, 2);
  });

  it("prato pesado não vai para a impressão da cozinha", () => {
    const setores = [{ id: 1, nome: "Cozinha" }];
    const products = [{ ...QUILO, setorId: 1 }, { ...REFRI, setorId: 1 }];
    const grupos = agruparItensPorSetorCadastro([itemDeProduto(QUILO, 1, prato), itemDeProduto(REFRI, 1)], { products, setores, categories: [] });
    const nomes = [...grupos.grupos.flatMap((g) => g.itens.map((i) => i.name)), ...grupos.semSetor.map((i) => i.name)];
    expect(nomes).toContain("Refri lata");
    expect(nomes).not.toContain("Refeição por kg");
  });

  it("nota fiscal recebe a quantidade em kg e o valor no centavo", () => {
    const venda = montarVendaFiscal({
      pedidos: [{ id: "P1", lojaId: 7, status: "delivered", items: [itemDeProduto(QUILO, 1, prato)] }],
      produtos: [{ ...QUILO, lojaId: 7 }],
      ctxFiscal: { lojaFiscalRegras: [] }, formas: [{ id: 1, nome: "Dinheiro", tipo: "dinheiro" }], mapaMeios: { dinheiro: "01" },
      pagamento: { total: 51.3, troco: 0, detalhes: [{ forma: "Dinheiro", valor: 51.3 }] },
    });
    expect(venda.itens[0]).toMatchObject({ quantidade: 0.642, valorUnitario: 79.9, valorBruto: 51.3 });
  });
});

// Conta por quilo: 2 × 0,642 kg a R$ 79,90 são R$ 102,60 (51,30 cada), também ao dividir e separar.
import { expect, it } from "vitest";
import { linhasDaDivisao, separacaoAtingeParteJaPaga } from "./pdvCaixaApoio";

const prato = (key) => ({ key, name: "Prato", price: 79.9, quantity: 0.642, unidade: "kg" });

it("dividir por itens: as linhas marcadas somam o total da conta", () => {
  const itens = [prato("a"), prato("b")];
  const total = (taxaPct) => linhasDaDivisao(itens, [], { taxaPct, taxaRemovida: false }).reduce((s, l) => s + l.total, 0);
  expect(total(0)).toBeCloseTo(102.6, 6);
  expect(total(10)).toBeCloseTo(112.86, 6);
});

it("separar: quatro pesagens pagas por valor não impedem levar a quinta", () => {
  const pedidos = [{ id: "P1", items: ["a", "b", "c", "d", "e"].map(prato) }];
  const pagamentos = [{ valor: 205.2 }];
  expect(separacaoAtingeParteJaPaga({ itens: [{ orderId: "P1", index: 4 }], pagamentos, pedidos })).toBe(false);
  expect(separacaoAtingeParteJaPaga({ itens: [{ orderId: "P1", index: 4 }, { orderId: "P1", index: 3 }], pagamentos, pedidos })).toBe(true);
});

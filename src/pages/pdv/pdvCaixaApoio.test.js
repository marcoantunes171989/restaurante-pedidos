// @vitest-environment jsdom
// Compara as peças de pdvCaixaApoio.js com a lógica que ficava dentro de CashierPdv.jsx (copiada abaixo).
import { beforeEach, describe, expect, it } from "vitest";
import { abertoPorLinha, itensDaDivisao } from "../../lib/contaParcial";
import { ehMesaBalcao, itemPorPeso } from "./pdvHelpers";
import {
  itensComObservacao, itensComQuantidade, lerObsInterna, linhasDaDivisao, parcelaDaDivisao,
  quantidadeManualEmItemPesado, refObsConta, retiradaAtingeParteJaPaga, salvarObsInterna, totalEmKg,
} from "./pdvCaixaApoio";

let semente = 4242;
const alea = () => (semente = (semente * 1664525 + 1013904223) % 4294967296) / 4294967296;
const pick = (l) => l[Math.floor(alea() * l.length)];

// ── Lógica antiga (CashierPdv.jsx antes da reescrita) ──
const chaveObsAntiga = (lojaId, mesa) => `pedidoPrime:obsInterna:${lojaId || "geral"}:${mesa || "-"}`;
const refObsAntiga = (conta) => (conta && ehMesaBalcao(conta.mesa) ? conta.key : conta?.mesa);
function lerAntiga(lojaId, mesa) {
  try { return localStorage.getItem(chaveObsAntiga(lojaId, mesa)) || ""; } catch { return ""; }
}
function salvarAntiga(lojaId, mesa, texto) {
  try { const k = chaveObsAntiga(lojaId, mesa); if (texto) localStorage.setItem(k, texto); else localStorage.removeItem(k); } catch { /* ignore */ }
}
function retiradaAntiga({ alvo, novaQtd, pagos, pedidos }) {
  if (alvo && novaQtd < (Number(alvo.quantity) || 0)) {
    const mesmo = (it) => it.name === alvo.name && Number(it.price) === Number(alvo.price);
    const pago = pagos.find(mesmo ? (p) => p.nome === alvo.name && Number(p.preco) === Number(alvo.price) : () => false);
    const naConta = pedidos.reduce((s, o) => s + (o.items || []).filter(mesmo).reduce((t, it) => t + (Number(it.quantity) || 0), 0), 0);
    if (pago && naConta - ((Number(alvo.quantity) || 0) - novaQtd) < pago.qtd - 0.005) return true;
  }
  return false;
}
function itensAntigo(itens0, index, novaQtd) {
  const itens = [...itens0];
  if (novaQtd <= 0) itens.splice(index, 1);
  else itens[index] = { ...itens[index], quantity: novaQtd };
  return itens;
}
const obsAntiga = (items, observacao) => (observacao && items[0]
  ? [{ ...items[0], observation: [items[0].observation, observacao].filter(Boolean).join(" — ") }, ...items.slice(1)]
  : items);
const kgAntigo = (items) => items.filter((i) => i.unidade === "kg").reduce((s, i) => s + (Number(i.quantity) || 0), 0);
const linhasAntigas = (itens, abertos, taxaRemovida, taxaPct) => abertoPorLinha(itens, abertos).map((qtdAberta, i) => {
  const it = itens[i];
  return { key: it.key, name: it.name, quantity: it.quantity, qtdAberta, total: (Number(it.price) || 0) * (Number(it.quantity) || 0) * (1 + (taxaRemovida ? 0 : taxaPct) / 100) };
});
function parcelaAntiga({ forma, formaId, valor, parte, escolhidos = [], rotulo }, itensParaSeparar, abertos, id) {
  const abertas = abertoPorLinha(itensParaSeparar, abertos);
  const itens = itensDaDivisao(abertos, escolhidos.map(({ key, divisor }) => {
    const i = itensParaSeparar.findIndex((x) => x.key === key);
    const it = itensParaSeparar[i];
    return { pedidoId: it?.orderId, nome: it?.name, preco: it?.price, qtd: Math.min((Number(it?.quantity) || 0) / divisor, abertas[i] || 0) };
  }), valor);
  return { id, forma, formaId: formaId ?? null, valor, ...(parte ? { parte } : {}), ...(itens.length ? { itens } : {}), ...(rotulo ? { pagador: rotulo } : {}) };
}

describe("pdvCaixaApoio × lógica antiga do CashierPdv", () => {
  beforeEach(() => localStorage.clear());

  it("anotação interna: mesma chave, leitura, gravação e remoção", () => {
    for (const conta of [null, undefined, { mesa: "Mesa 3", key: "k" }, { mesa: "Balcão", key: "HAM-1" }, { mesa: "", key: "HAM-2" }]) {
      expect(refObsConta(conta)).toBe(refObsAntiga(conta));
    }
    for (const [loja, mesa, texto] of [["l1", "Mesa 3", "oi"], [null, undefined, "x"], ["l2", "Mesa 3", ""], ["l1", "Mesa 3", ""]]) {
      salvarObsInterna(loja, mesa, texto);
      const a = localStorage.getItem(chaveObsAntiga(loja, mesa));
      localStorage.clear();
      salvarAntiga(loja, mesa, texto);
      expect(a).toBe(localStorage.getItem(chaveObsAntiga(loja, mesa)));
      expect(lerObsInterna(loja, mesa)).toBe(lerAntiga(loja, mesa));
    }
  });

  it("anotação interna sem armazenamento no aparelho não quebra", () => {
    const original = Object.getOwnPropertyDescriptor(window, "localStorage");
    Object.defineProperty(window, "localStorage", { configurable: true, get() { throw new Error("bloqueado"); } });
    try {
      expect(lerObsInterna("l", "m")).toBe("");
      expect(() => salvarObsInterna("l", "m", "x")).not.toThrow();
    } finally {
      Object.defineProperty(window, "localStorage", original);
    }
  });

  it("retirada de item com parte paga, nova lista de itens e item pesado (aleatório)", () => {
    for (let n = 0; n < 1500; n++) {
      const item = () => ({ name: pick(["A", "B", "C"]), price: pick([10, "10", 5.5, 0]), quantity: pick([1, 2, 3, 0.5, 0.642, "2", undefined]), unidade: pick([undefined, "kg"]) });
      const pedidos = Array.from({ length: Math.floor(alea() * 3) }, () => ({ items: pick([undefined, Array.from({ length: Math.floor(alea() * 4) }, item)]) }));
      const itens = pedidos[0]?.items || [];
      const index = Math.floor(alea() * (itens.length + 1));
      const alvo = itens[index];
      const pagos = Array.from({ length: Math.floor(alea() * 3) }, () => ({ nome: pick(["A", "B", "C"]), preco: pick([10, "10", 5.5]), qtd: pick([1, 2, 0.5, 3]) }));
      const novaQtd = pick([0, -1, 1, 2, 0.5, 2.5, 3, NaN, "1"]);
      expect(retiradaAtingeParteJaPaga({ alvo, novaQtd, pagos, pedidos })).toBe(retiradaAntiga({ alvo, novaQtd, pagos, pedidos }));
      expect(itensComQuantidade(itens, index, novaQtd)).toEqual(itensAntigo(itens, index, novaQtd));
      expect(quantidadeManualEmItemPesado(alvo, novaQtd)).toBe(novaQtd > 0 && itemPorPeso(alvo));
    }
    expect(quantidadeManualEmItemPesado(undefined, 2)).toBe(false);
  });

  it("observação da venda nova e total em kg", () => {
    const listas = [[], [{ name: "A" }], [{ name: "A", observation: "sem sal" }, { name: "B" }], [{ name: "A", observation: "" }, { name: "B" }]];
    for (const l of listas) for (const obs of ["", undefined, "extra", "  "]) expect(itensComObservacao(l, obs)).toEqual(obsAntiga(l, obs));
    const pesados = [{ unidade: "kg", quantity: 0.642 }, { unidade: "kg", quantity: "0.3" }, { quantity: 5 }, { unidade: "kg" }];
    expect(totalEmKg(pesados)).toBe(kgAntigo(pesados));
    expect(totalEmKg([])).toBe(0);
  });

  it("linhas e parcela da divisão da conta", () => {
    const itens = [
      { key: "a-0", orderId: "a", name: "Burger", quantity: 2, price: 10 }, { key: "a-1", orderId: "a", name: "Suco", quantity: 1, price: 5.5 },
      { key: "b-0", orderId: "b", name: "Burger", quantity: 1, price: "10" },
    ];
    const abertoVariantes = [
      { abertos: [] }, { abertos: [{ nome: "Burger", preco: 10, qtdAberta: 1 }] }, { abertos: [{ nome: "Burger", preco: 10, qtdAberta: 3 }, { nome: "Suco", preco: 5.5, qtdAberta: 1 }] },
    ];
    for (const { abertos } of abertoVariantes) {
      for (const taxaRemovida of [false, true]) for (const taxaPct of [0, 10, 12.5]) {
        expect(linhasDaDivisao(itens, abertos, { taxaPct, taxaRemovida })).toEqual(linhasAntigas(itens, abertos, taxaRemovida, taxaPct));
      }
      const lancamentos = [
        { forma: "PIX", valor: 20 }, { forma: "Dinheiro", formaId: 3, valor: 15, parte: { numero: 1 }, rotulo: "Ana", escolhidos: [{ key: "a-0", divisor: 2 }, { key: "zz", divisor: 1 }] },
        { forma: "PIX", valor: 5.5, escolhidos: [{ key: "a-1", divisor: 1 }, { key: "b-0", divisor: 3 }] },
      ];
      for (const l of lancamentos) {
        expect(parcelaDaDivisao(l, { itens, abertos, id: "pg-1" })).toEqual(parcelaAntiga(l, itens, abertos, "pg-1"));
      }
    }
  });
});

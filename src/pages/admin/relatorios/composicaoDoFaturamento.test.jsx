// Taxa de serviço real nos relatórios: desconto, acréscimo e entrega ficam em linhas próprias.
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { composicaoDoFaturamento, rankingProdutos, resumoVendas } from "../../../lib/relatorios/analiseVendas.js";
import RelatorioVisaoGeral from "./RelatorioVisaoGeral.jsx";

const venda = (id, total, extra) => ({
  id, createdAtISO: "2026-11-10T12:00:00", table: "Mesa 01", status: "delivered", paymentStatus: "paid",
  items: [{ name: "Prato", price: 100, quantity: 1 }], cobrado: { total, ...extra },
});
const comDesconto = venda(1, 80, { taxa: 10 }); // 100 + serviço 10 − desconto 30
const comEntrega = venda(2, 107, { taxa: 0, entrega: 7 });
const comAcrescimo = venda(3, 115, { taxa: 10 });
const tela = (orders) => renderToStaticMarkup(<RelatorioVisaoGeral orders={orders} filtrados={orders} products={[]} periodo="tudo" />).replace(/\u00a0/g, " ");

describe("composição do faturamento", () => {
  it("desconto maior que o serviço não deixa a taxa negativa", () => {
    expect(resumoVendas([comDesconto])).toMatchObject({ faturamento: 80, taxa: 10, entrega: 0, ajustes: -30 });
  });

  it("as linhas somam o faturamento, com venda antiga sem valor gravado junto", () => {
    const antiga = { ...venda(4), cobrado: undefined };
    const r = resumoVendas([comDesconto, comEntrega, comAcrescimo, antiga]);
    expect(r.taxa).toBeCloseTo(30, 6);
    expect([r.entrega, r.ajustes]).toEqual([7, -25]);
    const linhas = composicaoDoFaturamento(r);
    expect(linhas.map((l) => l.rotulo)).toEqual(["Produtos", "Taxa de serviço", "Taxa de entrega", "Descontos e acréscimos"]);
    expect(linhas.reduce((s, l) => s + l.valor, 0)).toBeCloseTo(r.faturamento, 6);
  });

  it("a Visão geral mostra a taxa real e as linhas próprias", () => {
    const texto = tela([comDesconto, comEntrega]);
    for (const t of ["Como o faturamento é formado", "Taxa de entrega", "R$ 7,00", "Descontos e acréscimos", "-R$ 30,00", "R$ 187,00"]) expect(texto).toContain(t);
    expect(texto).not.toContain("-R$ 13,00"); // antes: 187 − 200 aparecia como taxa de serviço
  });

  it("sem entrega nem desconto, a tela não ganha o quadro", () => {
    expect(tela([venda(5, 110, { taxa: 10 })])).not.toContain("Como o faturamento é formado");
  });
});

describe("item por peso", () => {
  // 0,642 kg × 79,90 = 51,2958: cada prato custa 51,30 e os dois, 102,60 (somados sem arredondar dariam 102,59).
  const prato = { name: "Self-service", price: 79.9, quantity: 0.642 };
  const venda2 = { ...venda(6, 102.6, { taxa: 0 }), items: [prato, prato] };
  const products = [{ name: "Self-service", cost: 30 }];

  it("não inventa um centavo de desconto ou acréscimo", () => {
    const r = resumoVendas([venda2], products);
    expect([r.subtotal, r.ajustes]).toEqual([102.6, 0]);
    expect(composicaoDoFaturamento(r)).toHaveLength(2);
  });

  it("a margem e o ranking somam o mesmo valor dos itens", () => {
    const r = resumoVendas([venda2], products);
    expect(r.margem + r.custo).toBeCloseTo(102.6, 6);
    expect(rankingProdutos([venda2], products)[0].valor).toBeCloseTo(102.6, 6);
  });
});

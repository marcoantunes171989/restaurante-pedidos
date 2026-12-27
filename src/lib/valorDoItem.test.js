import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { centavosDoItem } from "./valorDoItem";
import { orderTotal } from "../pages/pdv/pdvHelpers";
import { somaItensPedidos } from "../../server/fiscal/dadosDaVenda.js";

describe("valor do item igual ao do banco (migration 381)", () => {
  it.each([
    [79.9, 0.642, 5130], [79.9, 0.306, 2445], [79.9, 0.555, 4434],
    [10.1, 0.35, 354], [9.9, 0.95, 941], [10.1, 0.85, 859], // meio centavo exato: em decimal dava 1 centavo a menos
    [19.99, 3, 5997], ["8.5", "2", 1700], [null, 2, 0],
  ])("%s × %s = %i centavos", (preco, quantidade, centavos) => {
    expect(centavosDoItem(preco, quantidade)).toBe(centavos);
  });

  it("duas pesagens dão 102,60 no caixa e na conferência da nota", () => {
    const itens = [{ price: 79.9, quantity: 0.642 }, { price: 79.9, quantity: 0.642 }];
    expect(orderTotal({ items: itens })).toBeCloseTo(102.6, 9);
    expect(somaItensPedidos([{ itens }])).toBe(10260);
  });

  it("a migration troca as funções que cobram e não mexe em vendas já feitas", () => {
    const sql = readFileSync("supabase/migrations/381_total_arredondado_por_item.sql", "utf8").replace(/^--.*$/gm, "");
    for (const nome of ["app_fechar_conta", "app_conta_receber_parcial", "app_pp_pedido_taxa_entrega", "app_ifood_baixar", "app_pedido_valor_total"]) {
      expect(sql).toContain(nome);
    }
    expect(sql).not.toMatch(/\b(update|delete|insert)\s+(public\.|from|into)/i);
  });
});

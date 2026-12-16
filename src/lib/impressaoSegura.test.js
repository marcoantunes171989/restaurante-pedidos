import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { pedidoSeguro } from "./impressaoSegura.js";

const MAL = '<img src=x onerror="alert(1)">';
const pedido = {
  id: "P1", customer: MAL, table: MAL, command: MAL,
  items: [{ name: MAL, price: 10, quantity: 2, observation: MAL, removedIngredients: [MAL], extraIngredients: [MAL], selectedIngredients: [MAL] }],
};

describe("pedidoSeguro", () => {
  it("nenhum texto do pedido sai como marcação", () => {
    const s = pedidoSeguro(pedido);
    expect(JSON.stringify(s)).not.toContain("<img");
    expect(s.items[0].name).toContain("&lt;img");
  });

  it("preserva números, vazios e o pedido original", () => {
    const s = pedidoSeguro({ id: "P2", customer: null, items: [{ name: "X & Y", price: 10, quantity: 2 }] });
    expect(s.customer).toBeNull();
    expect(s.items[0]).toMatchObject({ name: "X &amp; Y", price: 10, quantity: 2 });
    expect(pedido.customer).toBe(MAL);
  });
});

// Trava: toda impressão do App.jsx que mostra dados do pedido passa pelo tratamento.
describe("impressões do App.jsx", () => {
  const app = readFileSync("src/App.jsx", "utf8").replace(/\r\n/g, "\n");
  const corpos = [...app.matchAll(/^ {2}function (imprimir\w*|exportar\w*PDF\w*)\([^)]*\) \{\n([\s\S]*?)\n {2}\}$/gm)]
    .filter(([, , corpo]) => /\.(customer|command|observation)\b|\bit\.name\b|\.mesa\b|\.comanda\b/.test(corpo));

  it("encontra as impressões", () => {
    expect(corpos.length).toBeGreaterThanOrEqual(6);
  });

  it.each(corpos.map(([, nome, corpo], i) => [`${nome} #${i + 1}`, corpo]))("%s trata o texto do cliente", (_, corpo) => {
    expect(corpo).toMatch(/pedidoSeguro|escHtml|\besc\(/);
  });
});

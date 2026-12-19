import { readdirSync, readFileSync } from "node:fs";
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
  // As impressões dos relatórios moraram em App.jsx e hoje vivem em src/app/relatorios: lê os dois lugares.
  const arquivosDosRelatorios = readdirSync("src/app/relatorios").filter((n) => n.endsWith(".jsx")).map((n) => `src/app/relatorios/${n}`);
  const app = ["src/App.jsx", ...arquivosDosRelatorios].map((a) => readFileSync(a, "utf8")).join("\n").replace(/\r\n/g, "\n");
  const corpos = [...app.matchAll(/^ {2}function (imprimir\w*|exportar\w*PDF\w*)\([^)]*\) \{\n([\s\S]*?)\n {2}\}$/gm)]
    .filter(([, , corpo]) => /\.(customer|command|observation)\b|\bit\.name\b|\.mesa\b|\.comanda\b/.test(corpo));

  it("encontra as impressões", () => {
    expect(arquivosDosRelatorios.length).toBeGreaterThan(0);
  });

  it.each(corpos.map(([, nome, corpo], i) => [`${nome} #${i + 1}`, corpo]))("%s trata o texto do cliente", (_, corpo) => {
    expect(corpo).toMatch(/pedidoSeguro|escHtml|\besc\(/);
  });

  // As impressões reescritas deixaram de ser funções internas: os montadores de HTML recebem o pedido já tratado.
  // Por isso cada arquivo dos relatórios que abre janela de impressão precisa chamar pedidoSeguro ou usar um
  // montador que escapa o texto (htmlDa…, que passa por escHtml).
  it.each(arquivosDosRelatorios.filter((a) => /abrirImpressaoTermica\(|document\.write\(/.test(readFileSync(a, "utf8"))))("%s trata o pedido antes de imprimir", (arquivo) => {
    expect(readFileSync(arquivo, "utf8")).toMatch(/pedidoSeguro|htmlD[ao]\w+\(/);
  });
});

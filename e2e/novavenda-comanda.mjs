// ════════════════════════════════════════════════════════════
//  E2E — Nova venda balcão (F4) com produto de peso variável e comanda do cliente.
//
//  A tela REAL, no Chromium, com a balança simulada (emulador da Toledo Prix):
//   • comanda ANTES da pesagem (leitor manda só o número → ganha o prefixo da loja);
//   • comanda DEPOIS da pesagem (aviso "prato sem comanda" → vincula);
//   • comanda que já tem conta aberta;
//   • celular (375), tablet (768) e computador (1366): nada passa da largura da tela,
//     campo e botões com altura de toque, sem zoom do iPhone ao focar (fonte ≥ 16 px no celular).
//
//  Uso: npm run test:e2e:novavenda   (ou: node e2e/novavenda-comanda.mjs)
//  Prints opcionais: E2E_PRINTS=pasta node e2e/novavenda-comanda.mjs
// ════════════════════════════════════════════════════════════
import { build } from "vite";
import react from "@vitejs/plugin-react";
import { chromium } from "playwright";
import http from "node:http";
import { readFile } from "node:fs/promises";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, extname, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const aqui = dirname(fileURLToPath(import.meta.url));
const saida = mkdtempSync(join(tmpdir(), "pp-e2e-novavenda-"));
await build({ root: resolve(aqui, "novavenda-app"), configFile: false, logLevel: "error", plugins: [react()], build: { outDir: saida, emptyOutDir: true } });

const tipos = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
const servidor = http.createServer(async (req, res) => {
  const caminho = new URL(req.url, "http://x").pathname;
  const arquivo = caminho === "/" || !extname(caminho) ? "index.html" : caminho.slice(1);
  try {
    const corpo = await readFile(join(saida, arquivo));
    res.writeHead(200, { "content-type": tipos[extname(arquivo)] || "application/octet-stream" });
    res.end(corpo);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((ok) => servidor.listen(0, "127.0.0.1", ok));
const base = `http://localhost:${servidor.address().port}/`;

let falhas = 0;
const ok = (cond, msg) => { if (cond) console.log("   ✓ " + msg); else { falhas++; console.log("   ✗ " + msg); } };
const PRINTS = process.env.E2E_PRINTS || "";
const print = (p, nome) => (PRINTS ? p.screenshot({ path: join(PRINTS, `${nome}.png`), fullPage: false }) : null);
const TAMANHOS = [
  { nome: "celular", width: 375, height: 812, mobile: true },
  { nome: "tablet", width: 768, height: 1024, mobile: true },
  { nome: "computador", width: 1366, height: 768, mobile: false },
];

/** Pesa um prato na balança simulada (emulador): abre o produto por peso, coloca o prato e espera lançar. */
async function pesar(p, produtoId = 132, peso = "0,942") {
  await p.click(`[data-testid=novavenda-produto-${produtoId}]`);
  await p.waitForSelector("[data-testid=painel-simulador]");
  await p.fill("[data-testid=peso-simulado]", peso);
  await p.click("[data-testid=sim-colocar]");
  await p.waitForSelector("[data-testid=modal-pesar-prato]", { state: "detached", timeout: 10000 });
}

try {
  const navegador = await chromium.launch();
  for (const t of TAMANHOS) {
    console.log(`\n▶ ${t.nome} (${t.width}×${t.height})`);
    const ctx = await navegador.newContext({ viewport: { width: t.width, height: t.height }, isMobile: t.mobile, hasTouch: t.mobile });

    // 1) Comanda ANTES da pesagem — leitor manda só o número.
    {
      const p = await ctx.newPage();
      await p.goto(base);
      await p.fill("[data-testid=nova-venda-comanda]", "990001");
      await p.press("[data-testid=nova-venda-comanda]", "Enter");
      ok(await p.evaluate(() => document.activeElement?.dataset?.testid === "nova-venda-busca"), "Enter na comanda volta para a busca de produto");
      ok((await p.inputValue("[data-testid=nova-venda-comanda]")) === "HAM-990001", "só o número vira HAM-990001");
      await pesar(p);
      ok((await p.textContent("[data-testid=prato-comanda]")) === "Comanda HAM-990001", "prato pesado aparece vinculado à comanda");
      await p.locator("[data-testid=nova-venda-receber]").scrollIntoViewIfNeeded();
      await print(p, `${t.nome}-1-comanda-antes`);
      await p.click("[data-testid=nova-venda-receber]");
      const venda = await p.evaluate(() => window.__vendaCriada);
      ok(venda?.command === "HAM-990001" && venda?.table === "Balcão", `venda criada na comanda HAM-990001 (${venda?.command})`);
      ok(venda?.items?.[0]?.unidade === "kg" && Math.abs(venda.items[0].quantity - 0.642) < 1e-9, "item em kg com o peso líquido da balança (0,642)");
      await p.close();
    }

    // 2) Comanda DEPOIS da pesagem.
    {
      const p = await ctx.newPage();
      await p.goto(base);
      await pesar(p);
      ok(await p.isVisible("[data-testid=nova-venda-aviso-sem-comanda]"), "avisa que o prato está sem comanda");
      await p.locator("[data-testid=nova-venda-aviso-sem-comanda]").scrollIntoViewIfNeeded();
      await print(p, `${t.nome}-2-prato-sem-comanda`);
      await p.click("[data-testid=nova-venda-aviso-sem-comanda] button");
      ok(await p.evaluate(() => document.activeElement?.dataset?.testid === "nova-venda-comanda"), "\"Informar comanda\" leva ao campo");
      await p.keyboard.type("HAM-123456");
      ok(!(await p.isVisible("[data-testid=nova-venda-aviso-sem-comanda]")), "aviso some quando a comanda é lida");
      ok((await p.textContent("[data-testid=prato-comanda]")) === "Comanda HAM-123456", "prato já pesado passa a mostrar a comanda");
      await p.click("[data-testid=nova-venda-receber]");
      ok((await p.evaluate(() => window.__vendaCriada?.command)) === "HAM-123456", "venda criada vinculada à comanda informada depois");
      await p.close();
    }

    // 3) Comanda com conta aberta + medidas da tela.
    {
      const p = await ctx.newPage();
      await p.goto(`${base}?aberta=HAM-990001`);
      await p.fill("[data-testid=nova-venda-comanda]", "HAM-990001");
      ok(/os itens entram nela/.test(await p.textContent("[data-testid=nova-venda-comanda-vinculo]")), "comanda com conta aberta: avisa que os itens entram nela");
      const m = await p.evaluate(() => {
        const campo = document.querySelector("[data-testid=nova-venda-comanda]");
        const r = campo.getBoundingClientRect();
        const larguraPagina = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
        return { altura: r.height, fonte: parseFloat(getComputedStyle(campo).fontSize), direita: r.right, vw: window.innerWidth, larguraPagina };
      });
      ok(m.larguraPagina <= m.vw + 1, `nada passa da largura da tela (${m.larguraPagina} ≤ ${m.vw})`);
      ok(m.direita <= m.vw, "campo da comanda inteiro na tela");
      ok(m.altura >= 44, `campo com altura de toque (${Math.round(m.altura)} px)`);
      if (t.width < 640) ok(m.fonte >= 16, `fonte do campo ${m.fonte}px (≥ 16: iPhone não dá zoom ao focar)`);
      await p.close();
    }
    await ctx.close();
  }
  await navegador.close();
} finally {
  servidor.close();
  rmSync(saida, { recursive: true, force: true });
}

console.log(falhas ? `\n✗ ${falhas} verificação(ões) falharam` : "\n✓ Tudo certo");
process.exit(falhas ? 1 : 0);

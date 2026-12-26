// ════════════════════════════════════════════════════════════
//  E2E — Nova venda balcão (F4) com produto de peso variável e comanda do cliente.
//
//  A tela REAL, no Chromium, com a balança simulada (emulador da Toledo Prix):
//   • comanda ANTES da pesagem (leitor manda só o número → ganha o prefixo da loja);
//   • produto sem comanda → janela pede o número antes da balança;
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
await build({ root: resolve(aqui, "novavenda-app"), configFile: false, logLevel: "error", plugins: [react()],
  // A balança puxa o cliente do banco, que exige URL e chave: valores de mentira (o teste não acessa banco).
  define: { "import.meta.env.VITE_SUPABASE_URL": JSON.stringify("https://pedido-prime-preview.invalid"), "import.meta.env.VITE_SUPABASE_ANON_KEY": JSON.stringify("teste") },
  build: { outDir: saida, emptyOutDir: true } });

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

/** Prato da bancada (350 g) + 592 g de comida = 0,942 kg na balança simulada. */
async function servir(p) {
  await p.click("[data-testid=sim-tirar]");
  if (await p.isEnabled("[data-testid=sim-esvaziar]")) await p.click("[data-testid=sim-esvaziar]");
  await p.fill("[data-testid=sim-gramas]", "592");
  await p.click("[data-testid=sim-adicionar]");
  await p.click("[data-testid=sim-colocar]");
}

/** Pesa um prato na balança simulada (emulador): abre o produto por peso, coloca o prato e espera lançar. */
async function pesar(p, produtoId = 132) {
  await p.click(`[data-testid=novavenda-produto-${produtoId}]`);
  await p.waitForSelector("[data-testid=painel-simulador]");
  await servir(p);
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
      await p.fill("[data-testid=nova-venda-comanda]", "101");
      await p.press("[data-testid=nova-venda-comanda]", "Enter");
      ok(await p.evaluate(() => document.activeElement?.dataset?.testid === "nova-venda-busca"), "Enter na comanda volta para a busca de produto");
      ok((await p.inputValue("[data-testid=nova-venda-comanda]")) === "HAM-000101", "só o número vira HAM-000101");
      await pesar(p);
      ok((await p.textContent("[data-testid=prato-comanda]")) === "Comanda HAM-000101", "prato pesado aparece vinculado à comanda");
      await p.locator("[data-testid=nova-venda-receber]").scrollIntoViewIfNeeded();
      await print(p, `${t.nome}-1-comanda-antes`);
      await p.click("[data-testid=nova-venda-receber]");
      const venda = await p.evaluate(() => window.__vendaCriada);
      ok(venda?.command === "HAM-000101" && venda?.table === "Balcão", `venda criada na comanda HAM-000101 (${venda?.command})`);
      ok(venda?.items?.[0]?.unidade === "kg" && Math.abs(venda.items[0].quantity - 0.642) < 1e-9, "item em kg com o peso líquido da balança (0,642)");
      await p.close();
    }

    // 2) Produto SEM comanda: a janela pede o número antes da balança.
    {
      const p = await ctx.newPage();
      await p.goto(base);
      await p.click("[data-testid=novavenda-produto-132]");
      await p.waitForSelector("[data-testid=modal-vincular-comanda]");
      ok(!(await p.isVisible("[data-testid=painel-simulador]")), "sem comanda a balança não abre");
      await print(p, `${t.nome}-2-pede-comanda`);
      await p.fill("[data-testid=vincular-comanda]", "HAM-000303");
      await p.press("[data-testid=vincular-comanda]", "Enter");
      await p.waitForSelector("[data-testid=painel-simulador]");
      await servir(p);
      await p.waitForSelector("[data-testid=modal-pesar-prato]", { state: "detached", timeout: 10000 });
      ok((await p.textContent("[data-testid=prato-comanda]")) === "Comanda HAM-000303", "prato entra já vinculado à comanda");
      await p.click("[data-testid=nova-venda-receber]");
      ok((await p.evaluate(() => window.__vendaCriada?.command)) === "HAM-000303", "venda criada vinculada à comanda informada na janela");
      await p.close();
    }

    // 3) Comanda com conta aberta + medidas da tela.
    {
      const p = await ctx.newPage();
      await p.goto(`${base}?aberta=HAM-000101`);
      await p.fill("[data-testid=nova-venda-comanda]", "HAM-000101");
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

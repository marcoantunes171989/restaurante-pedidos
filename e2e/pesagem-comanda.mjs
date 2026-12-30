// ════════════════════════════════════════════════════════════
//  E2E — Pesagem por comanda (balcão de comida por quilo), tela REAL no Chromium com a
//  balança simulada (emulador da Toledo Prix):
//   • comanda primeiro → prato → lança sozinho → próximo cliente;
//   • prato primeiro → comanda → lança;
//   • bebida no meio pausa o lançamento; Enter lança prato + bebida;
//   • só bebida, sem comanda → Receber agora;
//   • celular (375), tablet (768) e computador (1366): nada passa da largura, toque ≥ 44 px,
//     fonte ≥ 16 px nos campos do celular, botão "Lançar" sempre visível.
//
//  Uso: npm run test:e2e:pesagem   (ou: node e2e/pesagem-comanda.mjs)
//  Prints opcionais: E2E_PRINTS=pasta node e2e/pesagem-comanda.mjs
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
const saida = mkdtempSync(join(tmpdir(), "pp-e2e-pesagem-"));
await build({ root: resolve(aqui, "pesagem-app"), configFile: false, logLevel: "error", plugins: [react()], build: { outDir: saida, emptyOutDir: true } });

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

const lanc = (p) => p.evaluate(() => window.__lancamentos);
// Prato raso da bancada (350 g) + comida até dar o peso pedido.
const colocar = async (p, kg) => {
  if (await p.isEnabled("[data-testid=sim-esvaziar]")) await p.click("[data-testid=sim-esvaziar]");
  await p.fill("[data-testid=sim-gramas]", String(Math.round(Number(kg.replace(",", ".")) * 1000) - 350));
  await p.click("[data-testid=sim-adicionar]");
  await p.click("[data-testid=sim-colocar]");
};
const tirar = (p) => p.click("[data-testid=sim-tirar]");

try {
  const navegador = await chromium.launch();
  for (const t of TAMANHOS) {
    console.log(`\n▶ ${t.nome} (${t.width}×${t.height})`);
    const ctx = await navegador.newContext({ viewport: { width: t.width, height: t.height }, isMobile: t.mobile, hasTouch: t.mobile });
    const p = await ctx.newPage();
    await p.goto(base);
    await p.waitForSelector("[data-testid=pesagem-estado]");
    ok(await p.evaluate(() => document.activeElement?.dataset?.testid === "pesagem-comanda"), "abre com o foco na comanda (leitor do cartão)");

    // 1) Comanda primeiro → prato → lança sozinho.
    await p.fill("[data-testid=pesagem-comanda]", "101");
    await p.press("[data-testid=pesagem-comanda]", "Enter");
    await colocar(p, "0,942");
    await p.waitForSelector("[data-testid=pesagem-contagem]", { timeout: 8000 });
    await print(p, `${t.nome}-1-contagem`);
    await p.waitForFunction(() => window.__lancamentos.length === 1, null, { timeout: 8000 });
    let l = await lanc(p);
    ok(l[0].command === "HAM-000101" && l[0].items[0].unidade === "kg" && Math.abs(l[0].items[0].quantity - 0.642) < 1e-9, "comanda primeiro: lançou 0,642 kg na HAM-000101 sozinho");
    ok((await p.inputValue("[data-testid=pesagem-comanda]")) === "", "tela limpa para o próximo cliente");
    await tirar(p);
    await p.waitForTimeout(1900); // o prato oscila e a balança precisa marcar vazia

    // 2) Prato primeiro → comanda → bebida pausa → Enter.
    await colocar(p, "0,800");
    await p.waitForSelector("[data-testid=pesagem-linha-prato]", { timeout: 8000 });
    ok(await p.evaluate(() => document.activeElement?.dataset?.testid === "pesagem-comanda"), "prato primeiro: foco vai para a comanda");
    await print(p, `${t.nome}-2-prato-sem-comanda`);
    await p.fill("[data-testid=pesagem-comanda]", "HAM-000303");
    await p.press("[data-testid=pesagem-comanda]", "Enter");
    await p.waitForSelector("[data-testid=pesagem-contagem]");
    await p.click("[data-testid=pesagem-produto-7]");
    ok(!(await p.isVisible("[data-testid=pesagem-contagem]")), "tocar na bebida pausa o lançamento automático");
    await p.locator("[data-testid=pesagem-lancar]").scrollIntoViewIfNeeded();
    await print(p, `${t.nome}-3-prato-e-bebida`);
    await p.click("[data-testid=pesagem-lancar]");
    await p.waitForFunction(() => window.__lancamentos.length === 2, null, { timeout: 5000 });
    l = await lanc(p);
    ok(l[1].command === "HAM-000303" && l[1].items.length === 2 && l[1].items[1].name === "Refri lata", "prato + bebida na mesma comanda");
    await tirar(p);
    await p.waitForTimeout(1900); // o prato oscila e a balança precisa marcar vazia

    // 3) Só bebida, sem comanda → Receber agora.
    await p.click("[data-testid=pesagem-produto-8]");
    await p.click("[data-testid=pesagem-receber]");
    const r = await p.evaluate(() => window.__recebidos);
    ok(r.length === 1 && /^HAM-\d{6}$/.test(r[0].command) && r[0].items[0].name === "Suco natural 500 ml", "só bebida: Receber agora com código automático");

    // 4) Medidas.
    const m = await p.evaluate(() => {
      const r = (s) => document.querySelector(s).getBoundingClientRect();
      const comanda = document.querySelector("[data-testid=pesagem-comanda]");
      const lancar = r("[data-testid=pesagem-lancar]");
      return {
        larguraPagina: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth), vw: innerWidth, vh: innerHeight,
        alturaComanda: r("[data-testid=pesagem-comanda]").height, fonte: parseFloat(getComputedStyle(comanda).fontSize),
        lancarTopo: lancar.top, lancarBase: lancar.bottom, lancarAltura: lancar.height,
      };
    });
    ok(m.larguraPagina <= m.vw + 1, `nada passa da largura (${m.larguraPagina} ≤ ${m.vw})`);
    ok(m.alturaComanda >= 44 && m.lancarAltura >= 44, `toque confortável (comanda ${Math.round(m.alturaComanda)} px, lançar ${Math.round(m.lancarAltura)} px)`);
    ok(m.fonte >= 16, `fonte da comanda ${m.fonte}px (iPhone não dá zoom)`);
    ok(m.lancarTopo >= 0 && m.lancarBase <= m.vh + 1, "botão Lançar visível sem rolar");
    await ctx.close();
  }
  await navegador.close();
} finally {
  servidor.close();
  rmSync(saida, { recursive: true, force: true });
}

console.log(falhas ? `\n✗ ${falhas} verificação(ões) falharam` : "\n✓ Tudo certo");
process.exit(falhas ? 1 : 0);

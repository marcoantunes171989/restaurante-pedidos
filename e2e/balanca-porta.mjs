// ════════════════════════════════════════════════════════════
//  E2E — "Configurar balança" → "Escolher porta da balança" (Web Serial) no navegador de verdade.
//
//  • Chromium SEM simulação: o navigator.serial é o real; a janelinha de portas fecha sem escolha
//    (o mesmo que o operador cancelar ou não haver porta) → o Chrome lança
//    "Failed to execute 'requestPort' on 'Serial': No port selected by the user." → a tela tem de
//    mostrar o aviso em português, nunca esse texto.
//  • Chromium com navigator.serial simulado (porta COM virtual): porta já autorizada é reaproveitada;
//    porta presa por outro programa; leitura do peso pela porta (ENQ → STX peso ETX).
//  • WebKit (Safari/iPhone): sem Web Serial → explica Chrome/Edge ou QZ Tray.
//
//  Uso: npm run test:e2e:balanca   (ou: node e2e/balanca-porta.mjs)   Sem banco, login nem rede externa.
// ════════════════════════════════════════════════════════════
import { build } from "vite";
import react from "@vitejs/plugin-react";
import { chromium, webkit } from "playwright";
import http from "node:http";
import { readFile } from "node:fs/promises";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, extname, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const aqui = dirname(fileURLToPath(import.meta.url));
const saida = mkdtempSync(join(tmpdir(), "pp-e2e-balanca-"));
await build({ root: resolve(aqui, "balanca-app"), configFile: false, logLevel: "error", plugins: [react()], build: { outDir: saida, emptyOutDir: true } });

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
const base = `http://localhost:${servidor.address().port}/`; // localhost = contexto seguro (Web Serial exige)

let falhas = 0;
const ok = (cond, msg) => { if (cond) console.log("   ✓ " + msg); else { falhas++; console.log("   ✗ " + msg); } };
const TECNICO = /requestPort|No port selected|Failed to/i;
// Prints das telas (opcional): E2E_PRINTS=pasta node e2e/balanca-porta.mjs
const PRINTS = process.env.E2E_PRINTS || "";
const print = (p, nome) => (PRINTS ? p.locator("[data-testid=modal-pesar-prato]").screenshot({ path: join(PRINTS, `${nome}.png`) }) : null);

// Porta COM virtual que responde como a Toledo Prix. `estado` vem do teste.
function simularSerial({ autorizada, ocupada }) {
  const porta = {
    readable: null, writable: null, aberturas: 0,
    getInfo: () => ({ usbVendorId: 0x1a86, usbProductId: 0x7523 }),
    async open() {
      if (ocupada) { const e = new Error("Failed to open serial port."); e.name = "NetworkError"; throw e; }
      this.aberturas += 1;
      let pediu = false;
      this.writable = { getWriter: () => ({ write: async () => { pediu = true; }, releaseLock() {} }) };
      this.readable = { getReader: () => ({
        read: async () => (pediu ? (pediu = false, { value: new TextEncoder().encode(`\x02${window.__gramas || "00942"}\x03`), done: false }) : new Promise(() => {})),
        cancel: async () => {}, releaseLock() {},
      }) };
    },
    async close() { this.readable = null; this.writable = null; },
  };
  const autorizadas = autorizada ? [porta] : [];
  window.__janelinhas = 0;
  Object.defineProperty(navigator, "serial", { configurable: true, value: {
    getPorts: async () => autorizadas,
    requestPort: async () => { window.__janelinhas += 1; if (!autorizadas.length) autorizadas.push(porta); return porta; },
  } });
  window.__porta = porta;
}

async function abrirConfig(navegador, init) {
  const ctx = await navegador.newContext({ viewport: { width: 820, height: 900 } });
  const p = await ctx.newPage();
  if (init) await p.addInitScript(simularSerial, init);
  await p.goto(base);
  await p.getByRole("button", { name: /Configurar/ }).click();
  return { ctx, p };
}

try {
  const cr = await chromium.launch();
  console.log("\n▶ Chromium — navigator.serial REAL");
  {
    const { ctx, p } = await abrirConfig(cr);
    ok(await p.evaluate(() => "serial" in navigator), "Chromium tem Web Serial (navigator.serial)");
    await p.click("[data-testid=escolher-porta]");
    const aviso = await p.waitForSelector("[data-testid=aviso-balanca], [data-testid=erro-balanca]", { timeout: 8000 });
    const texto = await aviso.textContent();
    ok(/^Nenhuma porta escolhida\./.test(texto), `janelinha sem porta → "${texto}"`);
    ok(!TECNICO.test(await p.textContent("[data-testid=modal-pesar-prato]")), "não aparece o erro técnico em inglês");
    await print(p, "1-cancelou-sem-porta");
    await ctx.close();
  }

  console.log("\n▶ Chromium — porta COM virtual já autorizada");
  {
    const { ctx, p } = await abrirConfig(cr, { autorizada: true });
    await p.waitForSelector("[data-testid=porta-autorizada]");
    ok(/USB-serial \(1A86:7523\)/.test(await p.textContent("[data-testid=porta-autorizada]")), "mostra a porta autorizada antes");
    await p.click("[data-testid=escolher-porta]");
    await p.waitForSelector("[data-testid=ok-balanca]");
    await print(p, "2-porta-ja-autorizada");
    ok(await p.evaluate(() => window.__janelinhas === 0), "reaproveita a porta sem abrir a janelinha do navegador");
    ok(await p.evaluate(() => window.__porta.aberturas >= 1 && window.__porta.readable === null), "conferiu que a porta abre e deixou fechada");
    // Volta a pesar: a leitura contínua pede o peso pela porta (ENQ) e recebe STX 00942 ETX.
    await p.getByRole("button", { name: "Pronto, ir para a pesagem" }).click();
    // Saiu da configuração com peso na balança: nada é capturado até ela esvaziar.
    await p.waitForFunction(() => /Tire o prato da balança/.test(document.querySelector("[data-testid=resultado-pesagem]")?.textContent || ""), null, { timeout: 8000 })
      .then(() => ok(true, "com peso na balança, pede para tirar o prato"), () => ok(false, "com peso na balança, pede para tirar o prato"));
    await p.evaluate(() => { window.__gramas = "00000"; });
    await p.waitForFunction(() => /Coloque o prato/.test(document.querySelector("[data-testid=resultado-pesagem]")?.textContent || ""), null, { timeout: 8000 });
    await p.evaluate(() => { window.__gramas = "00942"; });
    await p.waitForFunction(() => /0,942/.test(document.querySelector("[data-testid=resultado-pesagem]")?.textContent || ""), null, { timeout: 8000 })
      .then(() => ok(true, "pesagem lê 0,942 kg pela porta COM virtual"), () => ok(false, "pesagem lê 0,942 kg pela porta COM virtual"));
    await print(p, "5-pesando-pela-porta");
    await ctx.close();
  }

  console.log("\n▶ Chromium — porta presa por outro programa");
  {
    const { ctx, p } = await abrirConfig(cr, { autorizada: false, ocupada: true });
    await p.click("[data-testid=escolher-porta]");
    const erro = await p.waitForSelector("[data-testid=erro-balanca]");
    ok(/outro programa/.test(await erro.textContent()), "explica que outro programa está usando a porta");
    await print(p, "3-porta-ocupada");
    ok(!TECNICO.test(await erro.textContent()), "sem texto técnico");
    await ctx.close();
  }

  console.log("\n▶ Cores da janela (petróleo)");
  {
    const { ctx, p } = await abrirConfig(cr, { autorizada: true });
    const cores = await p.evaluate(() => ({
      check: getComputedStyle(document.querySelector("[data-testid=balanca-ativa]")).accentColor,
      icone: getComputedStyle(document.querySelector("[data-testid=icone-balanca]")).backgroundColor,
      pronto: getComputedStyle(document.querySelector("[data-testid=ir-para-pesagem]")).backgroundColor,
    }));
    ok(cores.check === "rgb(1, 46, 70)", `checkbox em petróleo (${cores.check})`);
    ok(cores.icone === "rgb(1, 46, 70)", `ícone em petróleo (${cores.icone})`);
    ok(cores.pronto === "rgb(1, 46, 70)", `botão Pronto em petróleo (${cores.pronto})`);
    await p.focus("[data-testid=escolher-porta]");
    await p.keyboard.press("Tab"); await p.keyboard.press("Shift+Tab"); // foco pelo teclado (focus-visible)
    const borda = await p.evaluate(() => getComputedStyle(document.activeElement).borderTopColor);
    ok(borda === "rgb(1, 46, 70)", `foco do botão em petróleo (${borda})`);
    await ctx.close();
  }
  await cr.close();

  console.log("\n▶ WebKit (Safari / iPhone) — sem Web Serial");
  {
    const wk = await webkit.launch();
    const { ctx, p } = await abrirConfig(wk);
    const t = await p.textContent("[data-testid=webserial-indisponivel]");
    ok(/Chrome/.test(t) && /Edge/.test(t) && /QZ Tray/.test(t), "explica: Chrome/Edge no computador ou QZ Tray");
    await print(p, "4-safari-sem-web-serial");
    ok((await p.$("[data-testid=escolher-porta]")) === null, "não mostra botão que não funcionaria");
    await ctx.close();
    await wk.close();
  }
} finally {
  servidor.close();
  rmSync(saida, { recursive: true, force: true });
}

console.log(falhas ? `\n✗ ${falhas} verificação(ões) falharam` : "\n✓ Tudo certo");
process.exit(falhas ? 1 : 0);

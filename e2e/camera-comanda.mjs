// ════════════════════════════════════════════════════════════
//  E2E — ler a comanda pela CÂMERA (QR Code e código de barras), no Chromium de verdade.
//
//  O Chromium aceita uma "câmera falsa" a partir de um vídeo (.y4m). Este teste desenha
//  o QR Code e o código de barras (Code 128) de uma comanda num vídeo, abre a tela
//  Pesagem por comanda, toca no botão da câmera e confere que a comanda entrou.
//
//  Uso: npm run test:e2e:camera   (ou: node e2e/camera-comanda.mjs)
//  Prints opcionais: E2E_PRINTS=pasta node e2e/camera-comanda.mjs
// ════════════════════════════════════════════════════════════
import { build } from "vite";
import react from "@vitejs/plugin-react";
import { chromium } from "playwright";
import QRCode from "qrcode";
import http from "node:http";
import { readFile } from "node:fs/promises";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, extname, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const aqui = dirname(fileURLToPath(import.meta.url));
const saida = mkdtempSync(join(tmpdir(), "pp-e2e-camera-"));
await build({ root: resolve(aqui, "pesagem-app"), configFile: false, logLevel: "error", plugins: [react()], build: { outDir: join(saida, "app"), emptyOutDir: true } });

// ── Vídeo .y4m (tons de cinza) com o desenho no meio ─────────────────────
const W = 640, H = 480;
function y4m(arquivo, desenhar) {
  const y = Buffer.alloc(W * H, 255); // fundo branco
  desenhar((x, yy) => { if (x >= 0 && x < W && yy >= 0 && yy < H) y[yy * W + x] = 0; });
  const uv = Buffer.alloc((W / 2) * (H / 2), 128);
  const quadro = Buffer.concat([Buffer.from("FRAME\n"), y, uv, uv]);
  const partes = [Buffer.from(`YUV4MPEG2 W${W} H${H} F10:1 Ip A1:1 C420jpeg\n`)];
  for (let i = 0; i < 20; i += 1) partes.push(quadro);
  writeFileSync(arquivo, Buffer.concat(partes));
}
function videoQr(arquivo, texto) {
  const qr = QRCode.create(texto, { errorCorrectionLevel: "M" });
  const n = qr.modules.size; const escala = Math.floor(300 / (n + 8)); const lado = (n + 8) * escala;
  const x0 = Math.floor((W - lado) / 2) + 4 * escala; const y0 = Math.floor((H - lado) / 2) + 4 * escala;
  y4m(arquivo, (pinta) => {
    for (let r = 0; r < n; r += 1) for (let c = 0; c < n; c += 1) {
      if (!qr.modules.get(r, c)) continue;
      for (let dy = 0; dy < escala; dy += 1) for (let dx = 0; dx < escala; dx += 1) pinta(x0 + c * escala + dx, y0 + r * escala + dy);
    }
  });
}
// Code 128, conjunto C (só dígitos, em pares): larguras barra/espaço de cada símbolo (tabela da norma).
const C128 = ["212222","222122","222221","121223","121322","131222","122213","122312","132212","221213","221312","231212","112232","122132","122231","113222","123122","123221","223211","221132","221231","213212","223112","312131","311222","321122","321221","312212","322112","322211","212123","212321","232121","111323","131123","131321","112313","132113","132311","211313","231113","231311","112133","112331","132131","113123","113321","133121","313121","211331","231131","213113","213311","213131","311123","311321","331121","312113","312311","332111","314111","221411","431111","111224","111422","121124","121421","141122","141221","112214","112412","122114","122411","142112","142211","241211","221114","413111","241112","134111","111242","121142","121241","114212","124112","124211","411212","421112","421211","212141","214121","412121","111143","111341","131141","114113","114311","411113","411311","113141","114131","311141","411131"];
const START_C = "211232", STOP = "2331112";
function code128C(digitos) {
  const valores = []; for (let i = 0; i < digitos.length; i += 2) valores.push(Number(digitos.slice(i, i + 2)));
  const soma = valores.reduce((s, v, i) => s + v * (i + 1), 105);
  const larguras = [START_C, ...valores.map((v) => C128[v]), C128[soma % 103], STOP].join("");
  const modulos = []; let barra = true;
  for (const l of larguras) { for (let k = 0; k < Number(l); k += 1) modulos.push(barra); barra = !barra; }
  return modulos;
}
function videoBarras(arquivo, digitos) {
  const m = code128C(digitos);
  const escala = Math.max(2, Math.floor(440 / m.length)); const altura = 160;
  const x0 = Math.floor((W - m.length * escala) / 2); const y0 = Math.floor((H - altura) / 2);
  y4m(arquivo, (pinta) => {
    m.forEach((preto, c) => {
      if (!preto) return;
      for (let dx = 0; dx < escala; dx += 1) for (let yy = 0; yy < altura; yy += 1) pinta(x0 + c * escala + dx, y0 + yy);
    });
  });
}

// ── Servidor local do caixa de teste ─────────────────────────────────────
const tipos = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
const servidor = http.createServer(async (req, res) => {
  const caminho = new URL(req.url, "http://x").pathname;
  const arquivo = caminho === "/" || !extname(caminho) ? "index.html" : caminho.slice(1);
  try {
    const corpo = await readFile(join(saida, "app", arquivo));
    res.writeHead(200, { "content-type": tipos[extname(arquivo)] || "application/octet-stream" });
    res.end(corpo);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((ok) => servidor.listen(0, "127.0.0.1", ok));
const base = `http://localhost:${servidor.address().port}/`;

let falhas = 0;
const ok = (cond, msg) => { if (cond) console.log("   ✓ " + msg); else { falhas++; console.log("   ✗ " + msg); } };
const PRINTS = process.env.E2E_PRINTS || "";

const CASOS = [
  { nome: "QR Code com link", arquivo: join(saida, "qr.y4m"), gerar: (a) => videoQr(a, "https://pedidoprime.com.br/comanda/HAM-000017"), esperado: "HAM-000017" },
  { nome: "Código de barras (Code 128) só com o número", arquivo: join(saida, "barras.y4m"), gerar: (a) => videoBarras(a, "000042"), esperado: "HAM-000042" },
];

try {
  for (const caso of CASOS) {
    console.log(`\n▶ ${caso.nome}`);
    caso.gerar(caso.arquivo);
    const navegador = await chromium.launch({
      args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-video-capture=${caso.arquivo}`],
    });
    const ctx = await navegador.newContext({ viewport: { width: 768, height: 1024 }, permissions: ["camera"] });
    const p = await ctx.newPage();
    await p.goto(base);
    await p.waitForSelector("[data-testid=pesagem-camera]");
    await p.click("[data-testid=pesagem-camera]");
    await p.waitForSelector("[data-testid=leitor-video]");
    if (PRINTS) { await p.waitForTimeout(700); await p.screenshot({ path: join(PRINTS, `camera-${caso.esperado}.png`) }).catch(() => {}); }
    const lido = await p.waitForFunction((esp) => document.querySelector("[data-testid=pesagem-comanda]")?.value === esp, caso.esperado, { timeout: 15000 })
      .then(() => true, () => false);
    ok(lido, `câmera leu e a comanda ${caso.esperado} entrou no campo`);
    ok((await p.$("[data-testid=leitor-comanda-camera]")) === null, "a câmera fecha sozinha depois de ler");
    ok(/aguardando o prato/.test(await p.textContent("[data-testid=pesagem-aviso]").catch(() => "")), "segue o fluxo: aguardando o prato");
    await navegador.close();
  }
} finally {
  servidor.close();
  rmSync(saida, { recursive: true, force: true });
}

console.log(falhas ? `\n✗ ${falhas} verificação(ões) falharam` : "\n✓ Tudo certo");
process.exit(falhas ? 1 : 0);

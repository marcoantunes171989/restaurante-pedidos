// ════════════════════════════════════════════════════════════
//  E2E — tela aberta há muito tempo percebe a versão nova e se atualiza com segurança.
//
//  Simula um deploy: gera DUAS versões do "caixa de teste" (e2e/versao-app, com os módulos reais
//  de src/) — aaaaaaa e bbbbbbb — e um servidor local que troca a versão publicada no meio do teste
//  (o /sw.js carimbado + os arquivos do app), como a Vercel faz. Roda em Chromium e WebKit (Safari).
//  Não usa banco, login nem rede externa.
//
//  Uso: npm run test:e2e:versao      (ou: node e2e/atualizacao-versao.mjs)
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
const raizHarness = resolve(aqui, "versao-app");
const saida = mkdtempSync(join(tmpdir(), "pp-e2e-versao-"));
const V = { A: "aaaaaaa", B: "bbbbbbb", C: "ccccccc" };

async function gerar(versao) {
  const outDir = join(saida, versao);
  await build({
    root: raizHarness, configFile: false, logLevel: "error", plugins: [react()],
    define: { __APP_VERSION__: JSON.stringify(versao) },
    build: { outDir, emptyOutDir: true },
  });
  return outDir;
}

// Estado do "deploy": qual app é servido e qual versão o /sw.js anuncia.
const publicado = { app: V.A, sw: V.A };
const dirs = {};
const tipos = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/sw.js") {
    res.writeHead(200, { "content-type": "text/javascript", "cache-control": "no-store" });
    return res.end(`const BUILD_TIME = "1";\nconst APP_VERSION   = "${publicado.sw}";\n`);
  }
  const base = dirs[publicado.app];
  const arquivo = url.pathname === "/" || !extname(url.pathname) ? "index.html" : url.pathname.slice(1);
  try {
    const corpo = await readFile(join(base, arquivo));
    res.writeHead(200, { "content-type": tipos[extname(arquivo)] || "application/octet-stream", "cache-control": "no-store" });
    res.end(corpo);
  } catch { res.writeHead(404); res.end("nao achei"); }
});

const publicar = (app, sw = app) => { publicado.app = app; publicado.sw = sw; };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
let falhas = 0;
const ok = (cond, msg) => { if (cond) console.log("   ✓ " + msg); else { falhas++; console.log("   ✗ " + msg); } };
const cargas = (p) => p.evaluate(() => Number(sessionStorage.getItem("e2e_cargas") || 0));
const rodando = (p) => p.textContent("[data-testid=versao-rodando]");
const estadoAviso = (p) => p.getAttribute("[data-testid=aviso-versao-desatualizada]", "data-estado", { timeout: 500 }).catch(() => null);

async function cenarios(navegador, nome, baseUrl) {
  console.log(`\n▶ ${nome}`);
  const novaPagina = async (query = "") => {
    const ctx = await navegador.newContext();
    const p = await ctx.newPage();
    await p.goto(baseUrl + "/caixa" + query);
    return { ctx, p };
  };

  // 1) Venda em andamento: avisa, NÃO recarrega; terminou a venda → atualiza sozinho para a versão nova.
  publicar(V.A);
  {
    const { ctx, p } = await novaPagina();
    ok((await rodando(p)) === V.A, "abre na versão antiga (aaaaaaa), sem aviso");
    await p.click("[data-testid=pagar-parcial]");
    ok((await p.textContent("[data-testid=em-andamento]")) === "sim", "pagamento parcial recebido = venda em andamento");
    publicar(V.B);
    await p.waitForSelector("[data-testid=aviso-versao-desatualizada]", { timeout: 5000 });
    ok(true, "percebe a versão nova em segundos (aviso apareceu)");
    const texto = await p.textContent("[data-testid=aviso-versao-texto]");
    ok(/terminar a venda/i.test(texto), `aviso diz que espera a venda: "${texto}"`);
    await espera(9000);
    ok((await cargas(p)) === 1 && (await estadoAviso(p)) === "aguardando", "com venda em andamento não recarrega (9 s parado)");
    await p.click("[data-testid=finalizar]");
    await p.waitForFunction(() => document.querySelector("[data-testid=versao-rodando]")?.textContent === "bbbbbbb", null, { timeout: 15000 });
    ok((await cargas(p)) === 2, "terminou a venda → contagem → recarregou UMA vez");
    ok((await p.$("[data-testid=aviso-versao-desatualizada]")) === null, "já na versão nova (bbbbbbb), aviso sumiu");
    const atualizado = await p.waitForSelector("[data-testid=aviso-sistema-atualizado]", { timeout: 3000 }).catch(() => null);
    ok(!!atualizado && /Sistema atualizado/.test(await atualizado.textContent()), "depois da recarga aparece 'Sistema atualizado'");
    await espera(9000);
    ok((await p.$("[data-testid=aviso-sistema-atualizado]")) === null, "o 'Sistema atualizado' some sozinho em alguns segundos");
    await p.reload();
    await espera(1500);
    ok((await p.$("[data-testid=aviso-sistema-atualizado]")) === null, "num F5 depois, não aparece de novo");
    await ctx.close();
  }

  // 2) Toque na tela durante a contagem adia; depois atualiza.
  publicar(V.A);
  {
    const { ctx, p } = await novaPagina("?contagem=4");
    publicar(V.B);
    await p.waitForFunction(() => document.querySelector("[data-testid=aviso-versao-desatualizada]")?.dataset.estado === "contagem", null, { timeout: 10000 });
    ok(/atualizar em \d+ s/i.test(await p.textContent("[data-testid=aviso-versao-texto]")), "mostra contagem regressiva");
    await p.mouse.click(5, 300);
    await espera(300);
    ok((await estadoAviso(p)) === "aguardando", "toque na tela cancela a contagem (adia)");
    await p.fill("[data-testid=busca]", "coca");
    await espera(8000);
    ok((await cargas(p)) === 1, "texto digitado na busca segura a atualização");
    await p.fill("[data-testid=busca]", "");
    await p.waitForFunction(() => document.querySelector("[data-testid=versao-rodando]")?.textContent === "bbbbbbb", null, { timeout: 15000 });
    ok((await cargas(p)) === 2, "busca limpa e tela parada → atualizou");
    await ctx.close();
  }

  // 2b) Janela aberta na tela (ex.: fechamento de conta de outro componente) segura a atualização.
  publicar(V.A);
  {
    const { ctx, p } = await novaPagina();
    await p.click("[data-testid=abrir-janela]");
    publicar(V.B);
    await p.waitForSelector("[data-testid=aviso-versao-desatualizada]", { timeout: 5000 });
    await espera(9000);
    ok((await cargas(p)) === 1 && (await estadoAviso(p)) === "aguardando", "janela aberta na tela: não recarrega");
    await p.click("[data-testid=fechar-janela]");
    await p.waitForFunction(() => document.querySelector("[data-testid=versao-rodando]")?.textContent === "bbbbbbb", null, { timeout: 15000 });
    ok((await cargas(p)) === 2, "fechou a janela → atualizou");
    await ctx.close();
  }

  // 3) Proteção contra laço: o /sw.js anuncia uma versão que o servidor ainda não entrega (CDN atrasado).
  publicar(V.B);
  {
    const { ctx, p } = await novaPagina();
    publicar(V.B, V.C);
    await p.waitForFunction(() => Number(sessionStorage.getItem("e2e_cargas")) >= 2, null, { timeout: 15000 }).catch(() => {});
    await p.waitForSelector("[data-testid=aviso-versao-desatualizada]", { timeout: 5000 }).catch(() => {});
    await espera(10000);
    ok((await cargas(p)) === 2, `tentou recarregar 1 vez e parou (cargas = ${await cargas(p)})`);
    ok(/não concluiu/i.test((await p.textContent("[data-testid=aviso-versao-texto]").catch(() => "")) || ""), "fica o aviso com o botão, sem laço");
    await ctx.close();
  }

  // 4) Outras telas (celular/PWA): aviso geral com botão, nunca recarrega sozinho.
  publicar(V.A);
  {
    const ctx = await navegador.newContext({ viewport: { width: 390, height: 844 } });
    const p = await ctx.newPage();
    await p.goto(baseUrl + "/garcom?tela=outra");
    publicar(V.B);
    await p.waitForSelector("[data-testid=aviso-versao-geral]", { timeout: 5000 });
    ok(true, "outra tela: aviso geral apareceu");
    const caixa = await p.locator("[data-testid=aviso-versao-geral]").boundingBox();
    ok(caixa && caixa.x >= 0 && caixa.x + caixa.width <= 390, "aviso cabe na largura do celular");
    await espera(6000);
    ok((await cargas(p)) === 1, "outra tela não recarrega sozinha");
    await p.click("[data-testid=aviso-versao-geral-atualizar]");
    await p.waitForFunction(() => Number(sessionStorage.getItem("e2e_cargas")) === 2, null, { timeout: 10000 });
    await p.waitForTimeout(2500);
    ok((await p.$("[data-testid=aviso-versao-geral]")) === null, "tocou Atualizar → recarregou na versão nova, aviso sumiu");
    await ctx.close();
  }
}

try {
  dirs[V.A] = await gerar(V.A);
  dirs[V.B] = await gerar(V.B);
  await new Promise((r) => servidor.listen(0, "127.0.0.1", r));
  const baseUrl = `http://127.0.0.1:${servidor.address().port}`;
  for (const [tipo, nome] of [[chromium, "Chromium"], [webkit, "WebKit (Safari)"]]) {
    const nav = await tipo.launch();
    try { await cenarios(nav, nome, baseUrl); } finally { await nav.close(); }
  }
} finally {
  servidor.close();
  rmSync(saida, { recursive: true, force: true });
}
console.log(falhas ? `\n✗ ${falhas} verificação(ões) falharam` : "\n✓ tudo certo");
process.exit(falhas ? 1 : 0);

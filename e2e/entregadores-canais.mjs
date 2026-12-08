// ════════════════════════════════════════════════════════════
//  E2E — tela Entregadores e relatório "Canais", no Chromium de verdade.
//
//  Monta as telas REAIS com pedidos de exemplo (e2e/entregas-app, banco falso) e confere:
//  em rota agora, (+) que abre os produtos, desempenho por entregador com período,
//  confirmação com o código e o controle por canal com CSV/PDF. Em celular, tablet e computador.
//
//  Uso: node e2e/entregadores-canais.mjs   ·   Prints: E2E_PRINTS=pasta node e2e/entregadores-canais.mjs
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
const saida = mkdtempSync(join(tmpdir(), "pp-e2e-entregas-"));
const falso = resolve(aqui, "entregas-app", "supabaseFalso.js");
// Troca o cliente do banco pelo falso: nenhuma chamada sai da máquina.
const semBanco = { name: "banco-falso", enforce: "pre", resolveId(fonte, importador) {
  if (importador && /[\\/]src[\\/]lib[\\/]/.test(importador) && /^\.\/supabase(\.js)?$/.test(fonte)) return falso;
  return null;
} };
await build({ root: resolve(aqui, "entregas-app"), configFile: false, logLevel: "error", plugins: [semBanco, react()], build: { outDir: join(saida, "app"), emptyOutDir: true } });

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
// O CSS do app trava a altura do html/body (o admin rola por dentro); solta para o print de página inteira.
const soltar = (p) => p.addStyleTag({ content: "html,body,#root{height:auto!important;overflow:visible!important;background:#F3F5F7!important}" });
const print = async (p, nome, inteira = true) => { if (PRINTS) { if (inteira) await soltar(p); await p.screenshot({ path: join(PRINTS, `${nome}.png`), fullPage: inteira }).catch(() => {}); } };
const TAMANHOS = [["celular", 390, 844], ["tablet", 820, 1180], ["computador", 1440, 900]];

const navegador = await chromium.launch();
try {
  for (const [nome, w, h] of TAMANHOS) {
    console.log(`\n▶ Entregadores — ${nome}`);
    const p = await (await navegador.newContext({ viewport: { width: w, height: h } })).newPage();
    const erros = [];
    p.on("pageerror", (e) => erros.push(e.message));
    await p.goto(`${base}?tela=entregadores`);
    await p.waitForSelector("[data-testid=grupo-em-rota]");
    ok((await p.$$("[data-testid=grupo-em-rota]")).length === 2, "em rota agora: 2 entregadores na rua");
    ok(/Carlos Moto/.test(await p.textContent("[data-testid=grupo-em-rota]")), "Carlos aparece com as entregas dele");
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "sem rolagem para o lado");
    // (+) de uma entrega em rota → produtos
    await p.click("[data-testid=grupo-em-rota] [data-testid=linha-entrega] button[aria-expanded=false]");
    ok(/X-Burger da casa|X-Bacon duplo/.test(await p.textContent("[data-testid=grupo-em-rota]")), "(+) da entrega mostra os produtos");
    // (+) de um entregador no desempenho → produtos somados + entregas
    await p.click("[data-testid=linha-entregador] button[aria-expanded=false]");
    const linha = await p.textContent("[data-testid=linha-entregador]");
    ok(/Produtos entregues \(somados\)/.test(linha) && /Entregas \(\d+\)/.test(linha), "(+) do entregador mostra produtos somados e as entregas");
    ok((await p.$$("[data-testid=linha-entregador]")).length === 2, "desempenho: uma linha por entregador");
    await p.waitForSelector("[data-testid=entregador-mapa]");
    ok((await p.$$("[data-testid=entregador-mapa]")).length === 2, "mapa ao vivo: 2 entregadores com GPS");
    ok((await p.$$("[data-testid=ordem-entrega]")).length === 4, "mapa ao vivo: ordem das entregas (entregue, próxima, falta)");
    ok(/próxima/.test(await p.textContent("[data-testid=mapa-ao-vivo]")) && /entregue/.test(await p.textContent("[data-testid=mapa-ao-vivo]")), "mostra o que já foi entregue e a próxima");
    ok(!!(await p.$("[data-testid=mapa-embutido]")), "mapa do Google (embutido, sem chave) na posição do entregador");
    ok(!!(await p.$("[data-testid=graficos-entregadores]")), "gráficos por entregador aparecem");
    await p.waitForSelector("[data-testid=alertas-entregas]");
    ok(/Tudo certo/.test(await p.textContent("[data-testid=alertas-entregas]")), "alertas: nenhum GPS parado nem confirmação sem GPS");
    // (+) de uma entrega já feita → trajeto e comprovante da confirmação
    await p.click("[data-testid=linha-entregador] [data-testid=linha-entrega] button[aria-expanded=false]");
    await p.waitForSelector("[data-testid=trajeto-entrega]");
    ok(/Código confirmado às .* neste ponto \(precisão de 9 m\)/.test(await p.textContent("[data-testid=comprovante-entrega]")), "comprovante: ponto e precisão de onde o código foi digitado");
    ok(!!(await p.$("[data-testid=desenho-trajeto] polyline")), "trajeto desenhado (sem chave do Google)");
    ok(/percorridos/.test(await p.textContent("[data-testid=trajeto-entrega]")), "distância percorrida e tempo da entrega");
    if (PRINTS) await p.locator("[data-testid=linha-entregador] [data-testid=linha-entrega]").first().screenshot({ path: join(PRINTS, `trajeto-${nome}.png`) }).catch(() => {});
    await print(p, `entregadores-${nome}`);
    ok(erros.length === 0, `sem erro de tela${erros.length ? `: ${erros[0]}` : ""}`);
    await p.context().close();
  }

  console.log("\n▶ Confirmar entrega com o código (usuário logado é entregador)");
  {
    const p = await (await navegador.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: { latitude: -23.5617, longitude: -46.6559, accuracy: 8 } })).newPage();
    await p.goto(`${base}?tela=entregadores&motorista=1`);
    await p.waitForSelector("[data-testid=card-entrega]");
    await p.waitForFunction(() => /GPS ligado/.test(document.querySelector("[data-testid=aviso-gps]")?.textContent || ""), null, { timeout: 15000 });
    ok(true, "GPS do celular ligado durante a entrega");
    await p.waitForFunction(() => (window.__localizacoes || []).length > 0, null, { timeout: 15000 });
    ok(await p.evaluate(() => Math.abs(window.__localizacoes[0].p_lat - -23.5617) < 0.001), "posição enviada ao banco (app_entregador_localizacao_registrar)");
    const campo = p.locator("[data-testid=card-entrega] input[inputmode=numeric]");
    await campo.fill("1111");
    await p.click("[data-testid=card-entrega] button:has-text('Confirmar entrega')");
    await p.waitForSelector("text=Código incorreto");
    ok(true, "código errado avisa e mostra as tentativas restantes");
    await p.locator("[data-testid=card-entrega]").first().scrollIntoViewIfNeeded();
    await print(p, "confirmar-codigo-celular", false);
    await campo.fill("4321");
    await p.click("[data-testid=card-entrega] button:has-text('Confirmar entrega')");
    await p.waitForSelector("text=Entrega confirmada");
    ok(await p.evaluate(() => window.__confirmacoes?.length === 2 && window.__confirmacoes[1].p_codigo === "4321"), "código certo confirma a entrega (app_entrega_confirmar)");
    await p.context().close();
  }

  console.log("\n▶ Cliente acompanha o entregador no mapa");
  {
    const p = await (await navegador.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    await p.goto(`${base}?tela=cliente`);
    await p.waitForSelector("[data-testid=rastreio-entregador]");
    const t = await p.textContent("[data-testid=rastreio-entregador]");
    ok(/ONDE ESTÁ O ENTREGADOR/.test(t) && /Carlos Moto/.test(t) && /precisão de 8 m/.test(t), "cliente vê o entregador, a hora e a precisão");
    ok(!!(await p.$("[data-testid=rastreio-entregador] iframe")), "mapa do Google na posição do entregador");
    await p.waitForTimeout(1500);
    await print(p, "cliente-rastreio-celular", false);
    await p.context().close();
  }

  console.log("\n▶ Link do WhatsApp: acompanhamento sem login");
  {
    const p = await (await navegador.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    await p.goto(`${base}?tela=link&p=PED-1&k=0123456789abcdef01234567`);
    await p.waitForSelector("[data-testid=titulo-acompanhar]");
    ok((await p.textContent("[data-testid=titulo-acompanhar]")) === "Saiu para entrega", "situação: saiu para entrega");
    ok(/4926/.test(await p.textContent("[data-testid=codigo-acompanhar]")), "código de entrega aparece");
    ok(!!(await p.$("[data-testid=mapa-acompanhar] iframe")), "mapa do entregador aparece");
    ok(/Teste GPS/.test(await p.textContent("[data-testid=acompanhar-link]")), "nome do entregador aparece");
    await p.waitForTimeout(1500);
    await print(p, "link-whatsapp-celular");
    await p.goto(`${base}?tela=link&p=PED-1&k=errado`);
    await p.waitForSelector("[role=alert]");
    ok(/Link inválido/.test(await p.textContent("[role=alert]")), "link com código errado não mostra nada do pedido");
    await p.context().close();
  }

  for (const [nome, w, h] of TAMANHOS) {
    console.log(`\n▶ Relatórios → Canais — ${nome}`);
    const ctx = await navegador.newContext({ viewport: { width: w, height: h }, acceptDownloads: true });
    const p = await ctx.newPage();
    const erros = [];
    p.on("pageerror", (e) => erros.push(e.message));
    await p.goto(`${base}?tela=canais`);
    await p.waitForSelector("[data-testid=relatorio-controle-canais]");
    const texto = await p.textContent("[data-testid=relatorio-controle-canais]");
    for (const canal of ["Entrega (delivery)", "WhatsApp", "Balcão", "Retirada", "Externo · consumo no local", "Mesa / QR Code"]) ok(texto.includes(canal), `canal "${canal}" aparece`);
    ok(/vs\./.test(texto), "comparativo com o período anterior");
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "sem rolagem para o lado");
    if (nome === "computador") {
      const [csv] = await Promise.all([p.waitForEvent("download"), p.click("button:has-text('Exportar CSV')")]);
      const conteudo = await readFile(await csv.path(), "utf8");
      ok(/^﻿Canal;Pedidos pagos;% dos pedidos;Valor/.test(conteudo) && /Total;/.test(conteudo), "CSV com canais e total");
      const [janela] = await Promise.all([ctx.waitForEvent("page"), p.click("button:has-text('Exportar PDF')")]);
      await janela.waitForLoadState();
      ok(/Controle por canal — Burger Station/.test(await janela.content()), "PDF (impressão) abre com o relatório");
      await janela.close();
    }
    await print(p, `canais-${nome}`);
    ok(erros.length === 0, `sem erro de tela${erros.length ? `: ${erros[0]}` : ""}`);
    await ctx.close();
  }
} finally {
  await navegador.close();
  servidor.close();
  rmSync(saida, { recursive: true, force: true });
}

console.log(falhas ? `\n✗ ${falhas} verificação(ões) falharam` : "\n✓ Tudo certo");
process.exit(falhas ? 1 : 0);

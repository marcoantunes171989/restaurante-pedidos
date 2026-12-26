// ════════════════════════════════════════════════════════════
//  E2E — Tela do caixa, a REAL no Chromium, com dados simulados e balança simulada (sem banco).
//  Em 320, 360, 768 e 1280 px: conta, lista, recebimento, sangria/suprimento, fechamento,
//  pesagem com simulador e cadastro de pratos. Confere rolagem lateral, o total e o "Receber"
//  à vista e a barra de ações (toque ≥ 44 px).
//  Recebimento, divisão da conta (6 modos), pagamento parcial, fechar venda e venda concluída: sem texto
//  cortado, botão principal à vista sem rolar e, no computador, falta/formas/valor na mesma tela.
//  Uso: node e2e/caixa-tela.mjs   (imagens opcionais: E2E_PRINTS=pasta)
// ════════════════════════════════════════════════════════════
import { build } from "vite";
import react from "@vitejs/plugin-react";
import { chromium } from "playwright";
import http from "node:http";
import { readFile } from "node:fs/promises";
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, extname, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const aqui = dirname(fileURLToPath(import.meta.url));
const saida = mkdtempSync(join(tmpdir(), "pp-e2e-caixa-"));
await build({
  root: resolve(aqui, "caixa-app"), configFile: false, logLevel: "error", plugins: [react()],
  define: { "import.meta.env.VITE_SUPABASE_URL": '"https://teste.invalid"', "import.meta.env.VITE_SUPABASE_ANON_KEY": '"chave-de-teste"' },
  build: { outDir: saida, emptyOutDir: true },
});

const tipos = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2" };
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
if (PRINTS) mkdirSync(PRINTS, { recursive: true });
const TAMANHOS = [
  { largura: 320, altura: 640, mobile: true },
  { largura: 360, altura: 740, mobile: true },
  { largura: 768, altura: 1024, mobile: true },
  { largura: 880, altura: 900, mobile: false },
  { largura: 1024, altura: 768, mobile: false },
  { largura: 1280, altura: 720, mobile: false },
];

async function conferir(p, nome) {
  await p.waitForTimeout(250);
  if (PRINTS) await p.screenshot({ path: join(PRINTS, `${nome}.png`) });
  const m = await p.evaluate(() => {
    // Só o que passa da janela sem estar dentro de uma área com rolagem própria conta como corte.
    const rolavel = (el) => { for (let a = el.parentElement; a; a = a.parentElement) { if (/(auto|scroll)/.test(getComputedStyle(a).overflowX) && a.scrollWidth > a.clientWidth + 1) return true; } return false; };
    const fora = [...document.querySelectorAll("button, input, select, h1, h2, dd")].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && (r.right > innerWidth + 1 || r.left < -1) && !rolavel(el);
    }).map((el) => (el.getAttribute("data-testid") || el.textContent || el.tagName).trim().slice(0, 30));
    const largas = [...document.querySelectorAll("*")].filter((el) => el.scrollWidth > el.clientWidth + 1 && /(auto|scroll)/.test(getComputedStyle(el).overflowX))
      .map((el) => el.getAttribute("data-testid") || el.className.toString().slice(0, 40));
    return { largura: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth), vw: innerWidth, fora, largas };
  });
  ok(m.largura <= m.vw + 1 && !m.fora.length && !m.largas.length, `${nome}: sem rolagem lateral${m.fora.length ? ` (fora: ${m.fora.join(" | ")})` : ""}${m.largas.length ? ` (rola de lado: ${m.largas.join(" | ")})` : ""}`);
}

const caixas = (p, seletor) => p.$$eval(seletor, (els) => els.filter((e) => e.getBoundingClientRect().width > 0)
  .map((e) => { const r = e.getBoundingClientRect(); return { topo: r.top, base: r.bottom, altura: r.height }; }));

/** Elementos que aparecem inteiros agora: dentro da janela e sem corte por área de rolagem. */
const foraDaVista = (p, seletores) => p.evaluate((lista) => lista.filter((seletor) => {
  const el = [...document.querySelectorAll(seletor)].find((e) => e.getBoundingClientRect().width > 0);
  if (!el) return true;
  const r = el.getBoundingClientRect();
  let topo = 0, base = innerHeight;
  for (let a = el.parentElement; a; a = a.parentElement) {
    if (/(auto|scroll|hidden)/.test(getComputedStyle(a).overflowY)) { const c = a.getBoundingClientRect(); topo = Math.max(topo, c.top); base = Math.min(base, c.bottom); }
  }
  return r.top < topo - 1 || r.bottom > base + 1;
}), seletores);

/** Tela do recebimento: nada com texto cortado, o que importa à vista e toque de 44 px. */
async function conferirRecebimento(p, t, nome, { raizDaTela, principal, noComputador = [] }) {
  await conferir(p, nome);
  const cortados = await p.evaluate((seletor) => [...document.querySelector(seletor).querySelectorAll("button, p, span, h1, h2, h3, dt, dd, li, label, kbd")]
    .filter((el) => {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return false;
      const s = getComputedStyle(el);
      if ((el.tagName === "BUTTON" || s.overflowX !== "visible") && el.scrollWidth > el.clientWidth + 1) return true;
      return el.tagName === "BUTTON" && el.scrollHeight > el.clientHeight + 1;
    }).map((el) => (el.textContent || el.tagName).trim().slice(0, 30)), raizDaTela);
  ok(!cortados.length, `${nome}: sem texto cortado${cortados.length ? `: ${cortados.join(" | ")}` : ""}`);
  const computador = !t.mobile && t.largura >= 1024;
  const escondidos = await foraDaVista(p, [principal, ...(computador ? noComputador : [])]);
  ok(!escondidos.length, `${nome}: botão principal${computador && noComputador.length ? " e conferência" : ""} à vista sem rolar${escondidos.length ? ` (fora: ${escondidos.join(" | ")})` : ""}`);
  if (t.mobile) {
    const pequenos = await p.$$eval(`${raizDaTela} button:not([data-fechar]), ${raizDaTela} input:not([type=checkbox])`, (els) => els
      .map((e) => ({ nome: (e.getAttribute("aria-label") || e.textContent || e.getAttribute("data-testid") || "campo").trim().slice(0, 25), r: e.getBoundingClientRect() }))
      .filter((e) => e.r.width > 0 && e.r.height < 43.5).map((e) => `${e.nome} ${Math.round(e.r.height)}`));
    ok(!pequenos.length, `${nome}: toque ≥ 44 px${pequenos.length ? `: ${pequenos.join(" | ")}` : ""}`);
  }
}

/** Clique de mouse/toque num botão que acabou de aparecer: espera passar a guarda contra toque duplo. */
const tocar = async (p, seletor) => { await p.waitForTimeout(600); await p.click(seletor); };
/** Vários toques seguidos no mesmo ponto da tela (o dedo não sai do lugar). */
async function toquesNoLugar(p, seletor, vezes) {
  await p.waitForTimeout(600);
  const c = await p.locator(seletor).boundingBox();
  for (let i = 0; i < vezes; i++) { await p.mouse.click(c.x + c.width / 2, c.y + c.height / 2); await p.waitForTimeout(150); }
  await p.waitForTimeout(400);
}

try {
  const navegador = await chromium.launch();
  for (const t of TAMANHOS) {
    console.log(`\n▶ ${t.largura}×${t.altura}`);
    const ctx = await navegador.newContext({ viewport: { width: t.largura, height: t.altura }, isMobile: t.mobile, hasTouch: t.mobile });
    await ctx.route("**/teste.invalid/**", (rota) => rota.abort());
    const p = await ctx.newPage();
    const erros = [];
    p.on("pageerror", (e) => erros.push(e.message));
    const n = (nome) => `${t.largura}-${nome}`;
    // No celular, com conta aberta, as ações e o caixa do turno ficam recolhidos atrás de um botão.
    const celular = t.largura < 768;
    const abrir = async (perfil = "", { expandir = true, consulta = perfil ? `?perfil=${perfil}` : "" } = {}) => {
      await p.goto(base + consulta);
      await p.waitForSelector("[data-testid=barra-acoes]", { state: "attached" });
      await p.waitForTimeout(300);
      if (celular && expandir) await p.click("[data-testid=acoes-celular]");
    };

    await abrir("", { expandir: false });
    if (celular) {
      const [alternar] = await caixas(p, "[data-testid=acoes-celular]");
      ok(alternar && alternar.altura >= 44 && !(await p.isVisible("[data-testid=barra-acoes]")) && !(await p.isVisible("[data-testid=turno-financeiro]")), "conta aberta: ações e caixa do turno recolhidos");
      await conferir(p, n("01-conta-recolhida"));
      // Sem rolar a página: pelo menos um item inteiro da conta acima do total e do "Receber".
      const itens = await p.evaluate(() => {
        const rodape = document.querySelector("[data-testid=resumo-rodape]")?.getBoundingClientRect().top ?? innerHeight;
        return [...document.querySelectorAll("[data-testid^=linha-item], [data-testid=item-recem-lancado]")].map((el) => {
          const r = el.getBoundingClientRect();
          let topo = 0, base = Math.min(innerHeight, rodape);
          for (let a = el.parentElement; a; a = a.parentElement) {
            if (/(auto|scroll|hidden)/.test(getComputedStyle(a).overflowY)) { const c = a.getBoundingClientRect(); topo = Math.max(topo, c.top); base = Math.min(base, c.bottom); }
          }
          return { inteiro: r.height > 0 && r.top >= topo - 1 && r.bottom <= base + 1, altura: Math.round(r.height), sobra: Math.round(base - r.top) };
        });
      });
      ok(itens.some((i) => i.inteiro), `um item inteiro da conta à vista sem rolar (${JSON.stringify(itens.slice(0, 2))})`);
      await p.click("[data-testid=acoes-celular]");
      ok(await p.isVisible("[data-testid=turno-financeiro]"), "um toque mostra as ações e o caixa do turno");
    }
    await conferir(p, n("01-conta"));
    const acoes = await caixas(p, "[data-testid=barra-acoes] button");
    ok(acoes.length === 6 && acoes.every((a) => a.altura >= 44), `barra com ${acoes.length} ações de toque ≥ 44 px`);
    const [receber] = await caixas(p, "[data-testid=btn-finalizar-f12]");
    ok(receber && receber.altura >= 44 && receber.topo >= 0 && receber.base <= t.altura + 1, `"Receber pagamento" à vista sem rolar (${receber ? Math.round(receber.base) : "?"} ≤ ${t.altura})`);

    if (t.mobile) {
      const pequenos = await p.$$eval("[data-testid=painel-conta] button:not([role=switch]), [data-testid=lista-unica] button, [data-testid=topo-caixa] + div button", (els) => els
        .map((e) => ({ nome: (e.getAttribute("aria-label") || e.textContent).trim().slice(0, 25), r: e.getBoundingClientRect() }))
        .filter((e) => e.r.width > 0 && e.r.height < 43.5).map((e) => `${e.nome} ${Math.round(e.r.height)}`));
      ok(!pequenos.length, `toque ≥ 44 px na conta, na lista e nas ações${pequenos.length ? `: ${pequenos.join(" | ")}` : ""}`);
    }
    await p.click("[data-testid=turno-ver-gaveta]");
    await p.click("[data-testid=turno-detalhar]");
    await conferir(p, n("02-caixa-do-turno"));
    await abrir("operador");
    await p.click("[data-testid=turno-detalhar]");
    ok((await p.$("[data-testid=turno-vendas]")) === null && (await p.$("[data-testid=turno-ver-gaveta]")) === null, "operador: sem vendas por forma e sem o dinheiro na gaveta");

    await abrir();
    if (t.largura < 768) {
      await p.click("nav[aria-label='Áreas do PDV'] button[title='Mesas e delivery']");
    }
    await conferir(p, n("03-contas"));
    const cortados = await p.evaluate(() => {
      const lista = [...document.querySelectorAll("[data-testid^=lista-filtro-]:not([data-testid*=aviso])")].filter((b) => b.getBoundingClientRect().width > 0)
        .filter((b) => b.scrollWidth > b.clientWidth + 1 || [...b.children].some((c) => c.scrollWidth > c.clientWidth + 1)).map((b) => b.textContent.trim());
      const busca = document.querySelector("#pdv-busca-global");
      if (busca && busca.getBoundingClientRect().width > 0) {
        const s = getComputedStyle(busca), ctx = document.createElement("canvas").getContext("2d");
        ctx.font = `${s.fontSize} ${s.fontFamily}`;
        if (ctx.measureText(busca.placeholder).width > busca.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight)) lista.push("texto da busca");
      }
      return lista;
    });
    ok(!cortados.length, `filtros e busca sem corte${cortados.length ? `: ${cortados.join(" | ")}` : ""}`);

    await abrir();
    await p.click("[data-testid=btn-finalizar-f12]");
    await p.waitForSelector("[data-testid=receber-pagamento-valor]");
    await p.fill("[data-testid=receber-pagamento-valor]", "5000");
    const PAGAMENTO = "[aria-label=Pagamento]";
    const recebimento = {
      raizDaTela: PAGAMENTO, principal: "[data-testid=receber-pagamento-lancar]",
      noComputador: ["[aria-label='Resumo da conta']", "[aria-label='Forma de pagamento']", "[data-testid=receber-pagamento-valor]"],
    };
    await conferirRecebimento(p, t, n("04-recebimento"), recebimento);
    // Parte em PIX, o resto em dinheiro com sobra: troco previsto, troco a devolver e conta quitada.
    await p.click(`${PAGAMENTO} button:has-text("PIX")`);
    await p.fill("[data-testid=receber-pagamento-valor]", "5000");
    await p.press("[data-testid=receber-pagamento-valor]", "Enter");
    ok(await p.isVisible(`${PAGAMENTO} >> text=Pagamentos lançados (1)`), "Enter no campo lança o pagamento");
    await p.click(`${PAGAMENTO} button:has-text("Dinheiro")`);
    await p.fill("[data-testid=receber-pagamento-valor]", "20000");
    await conferirRecebimento(p, t, n("04b-recebimento-troco-previsto"), recebimento);
    ok(!(await foraDaVista(p, ["[data-testid=receber-troco-previsto]"])).length, "troco previsto à vista junto do botão");
    await tocar(p, "[data-testid=receber-pagamento-lancar]");
    await conferirRecebimento(p, t, n("04c-recebimento-quitado"), {
      raizDaTela: PAGAMENTO, principal: "[data-testid=receber-pagamento-finalizar]", noComputador: ["[aria-label='Resumo da conta']"],
    });
    await tocar(p, "[data-testid=receber-pagamento-finalizar]");
    await p.waitForSelector("[data-testid=passo-fechar]");
    await conferirRecebimento(p, t, n("04d-fechar-venda"), { raizDaTela: "[aria-label='Fechar venda']", principal: "[data-testid=btn-concluir-venda]" });
    await tocar(p, "[data-testid=btn-concluir-venda]");
    await p.waitForSelector("[role=status] h2");
    await conferirRecebimento(p, t, n("04e-venda-concluida"), { raizDaTela: "[role=status]", principal: "[data-testid=sucesso-voltar]" });

    await abrir();
    await p.click("[data-testid=btn-finalizar-f12]");
    await p.click(`${PAGAMENTO} button:has-text("Dividir conta")`);
    await p.waitForSelector("[data-testid=dividir-nome-pagador]");
    const DIVIDIR = "[data-testid=tela-dividir-conta]";
    const dividir = {
      raizDaTela: DIVIDIR, principal: "[data-testid=dividir-lancar]",
      noComputador: [`${DIVIDIR} [aria-label='Resumo da conta']`, `${DIVIDIR} [aria-label='Forma de pagamento']`, "[data-testid=dividir-valor-parte]"],
    };
    const modos = ["Partes iguais", "Por itens", "Por pessoa lançada", "Por valor", "Por percentual", "Item compartilhado"];
    for (const [i, modo] of modos.entries()) {
      await p.click(`${DIVIDIR} button[title]:has-text("${modo}")`);
      if (/itens|compartilhado/i.test(modo)) await p.click(`${DIVIDIR} [data-testid=dividir-item] >> nth=0`);
      await conferirRecebimento(p, t, n(`13-${i + 1}-dividir`), dividir);
    }
    await p.click(`${DIVIDIR} button[title]:has-text("Partes iguais")`);
    // A forma marcada vai escrita no botão fixo, inclusive a de nome comprido em 320 px.
    await p.click(`${DIVIDIR} [aria-label='Forma de pagamento'] button:has-text("Cartão de crédito")`);
    ok(/em Cartão de crédito$/.test((await p.textContent("[data-testid=dividir-lancar]")).trim()), "o botão de lançar diz a forma escolhida");
    await conferirRecebimento(p, t, n("13-9-dividir-forma"), { raizDaTela: DIVIDIR, principal: "[data-testid=dividir-lancar]" });
    await p.click(`${DIVIDIR} [aria-label='Forma de pagamento'] button:has-text("Dinheiro")`);
    await p.fill(`${DIVIDIR} input[placeholder='0,00']`, "10000");
    await conferirRecebimento(p, t, n("13-7-dividir-troco"), dividir);
    ok(!(await foraDaVista(p, ["[data-testid=dividir-troco]"])).length, "troco da parte à vista junto do botão");
    await p.fill("[data-testid=dividir-nome-pagador]", "Maria Aparecida");
    for (let parte = 0; parte < 4; parte++) await tocar(p, "[data-testid=dividir-lancar]");
    await conferirRecebimento(p, t, n("13-8-dividir-quitada"), {
      raizDaTela: DIVIDIR, principal: "[data-testid=dividir-voltar-finalizar]",
    });
    await toquesNoLugar(p, "[data-testid=dividir-voltar-finalizar]", 2);
    ok(await p.isVisible("[data-testid=receber-pagamento-finalizar]") && !(await p.isVisible("[data-testid=passo-fechar]")),
      "toque duplo em \"Voltar para finalizar\" para no recebimento, sem passar ao Fechar");

    // Toque duplo e triplo: o botão que surge (ou muda de ação) no mesmo lugar não recebe o toque seguinte.
    if (t.largura === 360 || t.largura === 768) {
      for (const vezes of [2, 3]) {
        await abrir();
        await p.click("[data-testid=btn-finalizar-f12]");
        await p.click(`${PAGAMENTO} button:has-text("PIX")`);
        await p.click(`${PAGAMENTO} button:has-text("Valor que falta")`);
        await toquesNoLugar(p, "[data-testid=receber-pagamento-lancar]", vezes);
        ok(await p.isVisible("[data-testid=receber-pagamento-finalizar]") && !(await p.isVisible("[data-testid=passo-fechar]")),
          `${vezes} toques em "Lançar": quita e não passa de fase`);
        await toquesNoLugar(p, "[data-testid=receber-pagamento-finalizar]", vezes);
        ok(await p.isVisible("[data-testid=passo-fechar]") && !(await p.isVisible("[role=status] h2")),
          `${vezes} toques em "Finalizar": para na conferência, sem concluir a venda`);
        await toquesNoLugar(p, "[data-testid=btn-concluir-venda]", vezes);
        ok(await p.isVisible("[data-testid=sucesso-voltar]"), `${vezes} toques em "Concluir venda": a janela da venda concluída continua aberta`);
      }
      await abrir();
      await p.click("[data-testid=btn-finalizar-f12]");
      await p.click(`${PAGAMENTO} button:has-text("Dividir conta")`);
      await toquesNoLugar(p, "[data-testid=dividir-lancar]", 2);
      ok(await p.isVisible(`${DIVIDIR} >> text=Pagamentos lançados (1)`), "toque duplo na divisão lança uma parte só");
      // Teclado não espera: F9 logo depois de quitar passa para a conferência.
      await abrir();
      await p.click("[data-testid=btn-finalizar-f12]");
      await p.fill("[data-testid=receber-pagamento-valor]", "50000");
      await p.press("[data-testid=receber-pagamento-valor]", "Enter");
      await p.keyboard.press("F9");
      ok(await p.isVisible("[data-testid=passo-fechar]"), "Enter e F9 pelo teclado continuam imediatos");
    }

    await abrir("", { consulta: "?banco=1" });
    await p.click("[data-testid=btn-pagamento-parcial]");
    await p.waitForSelector("[data-testid=modal-pagamento-parcial]");
    await p.click("[data-testid=parcial-item] button[aria-label^='Somar']");
    await p.click("[data-testid=modal-pagamento-parcial] button:has-text('Dinheiro')");
    await p.fill("[data-testid=parcial-recebido]", "20000");
    await conferirRecebimento(p, t, n("14-pagamento-parcial"), { raizDaTela: "[data-testid=modal-pagamento-parcial]", principal: "[data-testid=parcial-confirmar]" });
    ok(!(await foraDaVista(p, ["[data-testid=parcial-troco]"])).length, "troco do pagamento parcial à vista");

    await abrir();
    await p.click("[data-testid=acao-sangria]");
    await p.waitForSelector("[data-testid=modal-sangria]");
    await p.fill("[data-testid=sangria-valor]", "5000");
    await conferir(p, n("05-sangria"));
    await p.click("[data-testid=movimento-suprimento]");
    await conferir(p, n("06-suprimento"));

    await abrir();
    await p.click("[data-testid=acao-fechar-caixa]");
    await p.waitForSelector("[data-testid=tela-fechamento-caixa]");
    await conferir(p, n("07-fechamento"));

    await abrir();
    await p.click("[data-testid=botao-pesar-prato]");
    await p.waitForSelector("[data-testid=painel-simulador]");
    if (await p.isEnabled("[data-testid=sim-esvaziar]")) await p.click("[data-testid=sim-esvaziar]");
    await p.fill("[data-testid=sim-gramas]", "592");
    await p.click("[data-testid=sim-adicionar]");
    await p.click("[data-testid=sim-colocar]");
    await p.waitForTimeout(2200);
    await conferir(p, n("08-pesagem-simulador"));
    await p.click("button[aria-label='Configurar balança']");
    await p.waitForSelector("[data-testid=cadastro-recipientes]");
    await p.locator("[data-testid=cadastro-recipientes]").scrollIntoViewIfNeeded();
    await conferir(p, n("09-cadastro-de-pratos"));

    for (const [acao, janela, nome] of [["acao-pesagem", "tela-pesagem-comanda", "10-pesagem-por-comanda"]]) {
      await abrir();
      await p.click(`[data-testid=${acao}]`);
      await p.waitForSelector(`[data-testid=${janela}]`);
      await conferir(p, n(nome));
    }

    ok(erros.length === 0, `sem erro de JavaScript${erros.length ? `: ${erros.slice(0, 3).join(" | ")}` : ""}`);
    await ctx.close();
  }
  await navegador.close();
} finally {
  servidor.close();
  rmSync(saida, { recursive: true, force: true });
}

console.log(falhas ? `\n✗ ${falhas} verificação(ões) falharam` : "\n✓ Tudo certo");
process.exit(falhas ? 1 : 0);

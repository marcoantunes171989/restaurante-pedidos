#!/usr/bin/env node
// Comparador de CSS (só leitura): prova que duas versões do index.css deixam
// todos os elementos com o MESMO estilo calculado pelo navegador.
//
// Como funciona
//   1. Compila as duas folhas (Tailwind + autoprefixer, como o build faz).
//   2. Lê todos os seletores das duas e monta, para cada um, um pedaço de HTML
//      que o casa (classes, atributos, filhos, irmãos, :disabled, :has etc.).
//      O conjunto vem da UNIÃO dos seletores: regra nova também é testada
//      contra a folha antiga, e regra velha contra a nova.
//   3. Abre o Chromium (Playwright), aplica cada folha ao mesmo HTML e lê o
//      estilo calculado de todas as propriedades (mais as variáveis --*) de
//      cada elemento e de seus ::before/::after, em várias larguras de tela,
//      em impressão, com movimento reduzido e com :hover/:focus/:active forçados.
//   4. Diz exatamente qual seletor, em qual situação, ficou diferente.
//
// Uso
//   node scripts/dev/comparar-css.mjs                       HEAD:src/index.css  x  src/index.css
//   node scripts/dev/comparar-css.mjs --antigo ref:HEAD~1 --novo src/index.css
//   node scripts/dev/comparar-css.mjs --filtro petroleo     só fixtures cujo seletor tem o texto
//   node scripts/dev/comparar-css.mjs --json saida.json     grava o relatório completo
//   node scripts/dev/comparar-css.mjs --variantes 6         mais combinações de classes sorteadas (padrão 3)
//   node scripts/dev/comparar-css.mjs --sem-sorteio "^pp-welcome"   não sorteia essas classes (use ao REMOVER classes de propósito)
//   node scripts/dev/comparar-css.mjs --sem-variaveis lista.json   não lê essas variáveis (JSON com nomes --x que se removem de propósito, por estarem sem uso)
//   node scripts/dev/comparar-css.mjs --autoteste           prova que o comparador enxerga diferença
//
// Limites (o relatório não os esconde): cobre o que o CSS declara, não a árvore
// real de cada tela; seletores com :not() assumem o caso "não casa com o
// excluído"; pseudo-elementos de barra de rolagem e semelhantes não são lidos.

import postcss from "postcss";
import tailwindcss from "tailwindcss";
import autoprefixer from "autoprefixer";
import selectorParser from "postcss-selector-parser";
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

// ───────────── seletor → HTML (funções puras, testadas) ─────────────

const TAGS_VAZIAS = new Set(["input", "img", "br", "hr", "meta", "link"]);
const ESTADOS_FORCADOS = new Set(["hover", "focus", "active", "focus-visible", "focus-within"]);
const PSEUDOS_LIDOS = new Set(["before", "after", "placeholder", "selection", "marker", "first-line", "first-letter"]);
const ESTADOS_COMO_ATRIBUTO = { disabled: ["disabled", ""], checked: ["checked", ""], required: ["required", ""] };

const semAspas = (v) => String(v ?? "").replace(/^(["'])(.*)\1$/s, "$2");
const escapar = (v) => String(v).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

function compostoVazio() {
  return { tag: "div", id: null, classes: [], attrs: [], estados: [], pseudoEl: null, filhos: [], naoSuportado: false };
}

function aplicarAtributo(composto, no) {
  const nome = no.attribute.trim();
  const op = no.operator || "";
  const valor = semAspas(no.value);
  if (nome === "class" && op) {
    composto.classes.push(valor);
    return;
  }
  if (!op) composto.attrs.push([nome, ""]);
  else if (op === "^=") composto.attrs.push([nome, `${valor}x`]);
  else if (op === "$=") composto.attrs.push([nome, `x${valor}`]);
  else if (op === "*=") composto.attrs.push([nome, `x${valor}x`]);
  else composto.attrs.push([nome, valor]);
}

function aplicarPseudo(composto, no) {
  const nome = no.value.replace(/^:+/, "").toLowerCase();
  const ehElemento = no.value.startsWith("::") || ["before", "after", "first-line", "first-letter"].includes(nome);
  if (ehElemento) {
    if (PSEUDOS_LIDOS.has(nome)) composto.pseudoEl = nome;
    else composto.naoSuportado = true;
    return;
  }
  if (ESTADOS_FORCADOS.has(nome)) composto.estados.push(nome);
  else if (ESTADOS_COMO_ATRIBUTO[nome]) composto.attrs.push(ESTADOS_COMO_ATRIBUTO[nome]);
  else if (nome === "is" || nome === "where" || nome === "matches") {
    const primeira = no.nodes[0];
    if (primeira) for (const filho of primeira.nodes) aplicarNo(composto, filho);
  } else if (nome === "has") {
    const arg = no.nodes[0];
    if (arg) composto.filhos.push(passosDe(arg, true));
  }
  // :not(), :first-child, :nth-child, :root, :empty… — o HTML montado já os satisfaz.
}

function aplicarNo(composto, no) {
  if (no.type === "tag") composto.tag = no.value.toLowerCase();
  else if (no.type === "class") composto.classes.push(no.value);
  else if (no.type === "id") composto.id = no.value;
  else if (no.type === "attribute") aplicarAtributo(composto, no);
  else if (no.type === "pseudo") aplicarPseudo(composto, no);
}

/** Quebra um seletor em [{ composto, comb }]; comb é o que liga ao PRÓXIMO. */
function passosDe(seletor, dentroDeHas = false) {
  const passos = [];
  let atual = compostoVazio();
  let temAlgo = false;
  for (const no of seletor.nodes) {
    if (no.type === "combinator") {
      const comb = no.value.trim() || " ";
      if (temAlgo) {
        passos.push({ composto: atual, comb });
        atual = compostoVazio();
        temAlgo = false;
      } else if (dentroDeHas) {
        // :has(> .x): o combinador inicial liga ao elemento que carrega o :has
        continue;
      }
      continue;
    }
    temAlgo = true;
    aplicarNo(atual, no);
  }
  passos.push({ composto: atual, comb: null });
  return passos;
}

/** Monta o HTML que casa com `seletor`. Devolve { html, elementos } ou null. */
export function montarFixture(seletor, proximoIndice, sorteio = null) {
  let raiz;
  try {
    raiz = selectorParser().astSync(seletor);
  } catch {
    return null;
  }
  const primeiro = raiz.nodes[0];
  if (!primeiro || raiz.nodes.length !== 1) return null;
  const passos = passosDe(primeiro);
  const elementos = [];

  const abrir = (composto) => {
    const indice = proximoIndice();
    const attrs = new Map();
    const classes = sorteio ? [...composto.classes, ...sorteio()] : composto.classes;
    if (classes.length) attrs.set("class", classes.join(" "));
    if (composto.id) attrs.set("id", composto.id);
    for (const [nome, valor] of composto.attrs) {
      if (nome === "class") attrs.set("class", `${attrs.get("class") ?? ""} ${valor}`.trim());
      else attrs.set(nome, valor);
    }
    attrs.set("data-i", String(indice));
    if (composto.estados.length) attrs.set("data-st", composto.estados.join(" "));
    if (composto.pseudoEl) attrs.set("data-pe", composto.pseudoEl);
    elementos.push({ indice, seletor, pseudoEl: composto.pseudoEl, estados: composto.estados, naoSuportado: composto.naoSuportado });
    const texto = [...attrs].map(([n, v]) => ` ${n}="${escapar(v)}"`).join("");
    return { tag: composto.tag, texto };
  };

  const elemento = (composto, conteudo) => {
    const { tag, texto } = abrir(composto);
    const dentro = composto.filhos.map((cadeia) => cadeia.length ? desenhar(cadeia, 0) : "").join("") + conteudo;
    if (TAGS_VAZIAS.has(tag)) return `<${tag}${texto}>${dentro}`;
    return `<${tag}${texto}>${dentro}</${tag}>`;
  };

  function desenhar(lista, i) {
    const { composto, comb } = lista[i];
    if (i === lista.length - 1) return elemento(composto, "");
    if (comb === "+" || comb === "~") return elemento(composto, "") + desenhar(lista, i + 1);
    return elemento(composto, desenhar(lista, i + 1));
  }

  const html = desenhar(passos, 0);
  // Caixa fixa e isolada: a posição de um elemento não depende do que veio antes dele na página.
  return { html: `<div class="fx" style="display:block;position:relative;contain:layout paint;width:600px;height:160px;overflow:hidden">${html}</div>`, elementos };
}

/** Todos os seletores (já separados por vírgula) de uma folha, fora de @keyframes. */
export function seletoresDoCss(css) {
  const raiz = postcss.parse(css);
  const achados = new Set();
  raiz.walkRules((regra) => {
    let pai = regra.parent;
    while (pai) {
      if (pai.type === "atrule" && /keyframes$/i.test(pai.name)) return;
      pai = pai.parent;
    }
    for (const seletor of regra.selectors) achados.add(seletor.trim());
  });
  return [...achados];
}

/** Classes que as regras citam (.x e [class~="x"]), as mais usadas primeiro. */
export function vocabularioDeClasses(css, limite = 300) {
  const uso = new Map();
  const somar = (nome) => uso.set(nome, (uso.get(nome) ?? 0) + 1);
  for (const seletor of seletoresDoCss(css)) {
    for (const m of seletor.matchAll(/\[class~=(["'])(.*?)\1\]/g)) somar(m[2]);
    for (const m of seletor.matchAll(/\.([A-Za-z_][\w-]*)/g)) somar(m[1]);
  }
  return [...uso].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, limite).map(([nome]) => nome);
}

/** Sorteador repetível (mulberry32): a mesma semente dá sempre a mesma sequência. */
export function sorteador(semente) {
  let t = semente >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/** Nomes de variáveis CSS (--x) declaradas na folha. */
export function variaveisDoCss(css) {
  return [...new Set(css.match(/--[\w-]+(?=\s*:)/g) ?? [])];
}

// ───────────── compilação e leitura no navegador ─────────────

async function compilar(css, de) {
  const resultado = await postcss([tailwindcss(resolve("tailwind.config.js")), autoprefixer]).process(css, { from: de });
  return resultado.css;
}

const PASSADAS = [
  { nome: "celular 390px", viewport: { width: 390, height: 800 } },
  { nome: "tablet 820px", viewport: { width: 820, height: 1000 } },
  { nome: "desktop 1440px", viewport: { width: 1440, height: 900 } },
  { nome: "impressão", viewport: { width: 1000, height: 900 }, media: "print" },
  { nome: "movimento reduzido", viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" },
  { nome: "tema escuro do sistema", viewport: { width: 1440, height: 900 }, colorScheme: "dark" },
  { nome: "estados forçados (hover/focus/active)", viewport: { width: 1440, height: 900 }, forcar: true },
];

const lerNoNavegador = (variaveis) => {
  for (const a of document.getAnimations()) {
    if (typeof CSSTransition !== "undefined" && a instanceof CSSTransition) a.finish();
    else a.cancel();
  }
  const lido = [];
  const nos = document.querySelectorAll("[data-i]");
  const juntar = (cs) => {
    let s = "";
    for (let k = 0; k < cs.length; k++) { if (cs[k].startsWith("--")) continue; s += cs[k] + ":" + cs.getPropertyValue(cs[k]) + ";"; }
    for (const v of variaveis) s += v + "=" + cs.getPropertyValue(v) + ";";
    return s;
  };
  for (const el of nos) {
    const i = Number(el.getAttribute("data-i"));
    let s = juntar(getComputedStyle(el));
    const pe = el.getAttribute("data-pe");
    if (pe) s += "||" + juntar(getComputedStyle(el, "::" + pe));
    lido[i] = s;
  }
  window.__lido = lido;
  let hash = [];
  for (let i = 0; i < lido.length; i++) {
    const s = lido[i]; if (s === undefined) { hash[i] = 0; continue; }
    let h = 5381; for (let k = 0; k < s.length; k++) h = ((h * 33) ^ s.charCodeAt(k)) >>> 0;
    hash[i] = h * 100000 + s.length % 100000;
  }
  return hash;
};

async function abrirPagina(navegador, css, htmlDosFixtures) {
  const contexto = await navegador.newContext({ deviceScaleFactor: 1 });
  const pagina = await contexto.newPage();
  await pagina.setContent(
    `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><style>${css}</style></head><body>${htmlDosFixtures}</body></html>`,
    { waitUntil: "load" },
  );
  return { contexto, pagina };
}

async function forcarEstados(pagina) {
  const cdp = await pagina.context().newCDPSession(pagina);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument", { depth: 0 });
  const { nodeIds } = await cdp.send("DOM.querySelectorAll", { nodeId: root.nodeId, selector: "[data-st]" });
  for (const nodeId of nodeIds) {
    const { attributes } = await cdp.send("DOM.getAttributes", { nodeId });
    const estados = attributes[attributes.indexOf("data-st") + 1].split(" ");
    await cdp.send("CSS.forcePseudoState", {
      nodeId,
      forcedPseudoClasses: estados.map((e) => (e === "focus-visible" ? "focus-visible" : e)),
    });
  }
  return nodeIds.length;
}

async function configurarPassada(pagina, passada) {
  await pagina.setViewportSize(passada.viewport);
  await pagina.emulateMedia({
    media: passada.media ?? "screen",
    reducedMotion: passada.reducedMotion ?? "no-preference",
    colorScheme: passada.colorScheme ?? "light",
  });
}

function diferencasDoElemento(a, b) {
  const lista = (s) => new Map(s.split("||").flatMap((parte, n) => parte.split(";").filter(Boolean).map((par) => {
    const corte = par.search(/[:=]/);
    return [`${n ? "::pseudo " : ""}${par.slice(0, corte)}`, par.slice(corte + 1)];
  })));
  const antes = lista(a);
  const depois = lista(b);
  const mudou = [];
  for (const [chave, valor] of antes) if (depois.get(chave) !== valor) mudou.push({ propriedade: chave, antigo: valor, novo: depois.get(chave) ?? "(ausente)" });
  for (const [chave, valor] of depois) if (!antes.has(chave)) mudou.push({ propriedade: chave, antigo: "(ausente)", novo: valor });
  if (!mudou.length && a !== b) {
    let i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    mudou.push({ propriedade: "(texto)", antigo: a.slice(Math.max(0, i - 30), i + 40), novo: b.slice(Math.max(0, i - 30), i + 40) });
  }
  return mudou;
}

/** Compara duas folhas já compiladas. Devolve o relatório. */
export async function compararFolhas(cssAntigo, cssNovo, { filtro = "", variantes = 3, semSorteio = null, semVariaveis = [], aoProgredir = () => {} } = {}) {
  const seletores = [...new Set([...seletoresDoCss(cssAntigo), ...seletoresDoCss(cssNovo)])]
    .filter((s) => !filtro || s.includes(filtro));
  const variaveis = [...new Set([...variaveisDoCss(cssAntigo), ...variaveisDoCss(cssNovo)])]
    .filter((nome) => !semVariaveis.includes(nome));

  let contador = 0;
  const proximo = () => contador++;
  const todos = [];
  const ignorados = [];
  const partes = [];
  const vocabulario = [...new Set([...vocabularioDeClasses(cssAntigo), ...vocabularioDeClasses(cssNovo)])]
    .filter((nome) => !semSorteio || !semSorteio.test(nome))
    .sort();
  for (let variante = 0; variante <= variantes; variante++) {
    seletores.forEach((seletor, n) => {
      // Variante 0: só o que o seletor pede. As demais somam classes sorteadas
      // (as mesmas nas duas folhas), para as regras disputarem a cascata.
      let sorteio = null;
      if (variante > 0 && vocabulario.length) {
        const rand = sorteador(variante * 100003 + n);
        sorteio = () => Array.from({ length: 1 + Math.floor(rand() * 3) }, () => vocabulario[Math.floor(rand() * vocabulario.length)]);
      }
      const fixture = montarFixture(seletor, proximo, sorteio);
      if (!fixture) { if (variante === 0) ignorados.push(seletor); return; }
      partes.push(fixture.html);
      todos.push(...fixture.elementos);
    });
  }
  const porIndice = new Map(todos.map((e) => [e.indice, e]));
  const html = partes.join("");

  const navegador = await chromium.launch();
  const relatorio = { seletores: seletores.length, elementos: todos.length, ignorados, passadas: [], diferencas: [] };
  try {
    const antigo = await abrirPagina(navegador, cssAntigo, html);
    const novo = await abrirPagina(navegador, cssNovo, html);
    for (const passada of PASSADAS) {
      aoProgredir(passada.nome);
      let forcados = 0;
      for (const alvo of [antigo, novo]) {
        await configurarPassada(alvo.pagina, passada);
        if (passada.forcar) forcados = await forcarEstados(alvo.pagina);
      }
      if (passada.forcar) await antigo.pagina.waitForTimeout(1500);
      const [hashAntigo, hashNovo] = await Promise.all([
        antigo.pagina.evaluate(lerNoNavegador, variaveis).catch(() => null),
        novo.pagina.evaluate(lerNoNavegador, variaveis).catch(() => null),
      ]);
      if (!hashAntigo || !hashNovo) throw new Error("falha ao ler o estilo no navegador");
      const quebrados = [];
      for (let i = 0; i < Math.max(hashAntigo.length, hashNovo.length); i++) {
        if (hashAntigo[i] !== hashNovo[i]) quebrados.push(i);
      }
      for (const i of quebrados) {
        const [a, b] = await Promise.all([
          antigo.pagina.evaluate((n) => window.__lido[n], i),
          novo.pagina.evaluate((n) => window.__lido[n], i),
        ]);
        const info = porIndice.get(i);
        relatorio.diferencas.push({
          passada: passada.nome,
          seletor: info?.seletor ?? "?",
          pseudoElemento: info?.pseudoEl ?? null,
          mudancas: diferencasDoElemento(a ?? "", b ?? "").slice(0, 8),
        });
      }
      relatorio.passadas.push({ nome: passada.nome, diferentes: quebrados.length, estadosForcados: forcados });
    }
    await antigo.contexto.close();
    await novo.contexto.close();
  } finally {
    await navegador.close();
  }
  return relatorio;
}

// ───────────── linha de comando ─────────────

function lerFolha(origem) {
  if (origem.startsWith("ref:")) {
    return execFileSync("git", ["show", `${origem.slice(4)}:src/index.css`], { encoding: "utf8", maxBuffer: 1 << 28 });
  }
  return readFileSync(origem, "utf8");
}

function imprimir(relatorio) {
  console.log(`\nSeletores testados: ${relatorio.seletores - relatorio.ignorados.length} de ${relatorio.seletores} (${relatorio.ignorados.length} sem fixture)`);
  console.log(`Elementos montados: ${relatorio.elementos}`);
  for (const p of relatorio.passadas) {
    const extra = p.estadosForcados ? ` (${p.estadosForcados} elementos com estado forçado)` : "";
    console.log(`  ${p.diferentes === 0 ? "ok  " : "DIFF"} ${p.nome}: ${p.diferentes} elemento(s) diferente(s)${extra}`);
  }
  const grupos = new Map();
  for (const d of relatorio.diferencas) {
    const chave = `${d.seletor}${d.pseudoElemento ? "::" + d.pseudoElemento : ""}`;
    if (!grupos.has(chave)) grupos.set(chave, { passadas: new Set(), mudancas: d.mudancas });
    grupos.get(chave).passadas.add(d.passada);
  }
  if (grupos.size === 0) {
    console.log("\nIGUAIS: nenhum elemento ficou com estilo diferente.");
    return;
  }
  console.log(`\nDIFERENTES: ${grupos.size} seletor(es)`);
  let n = 0;
  for (const [seletor, g] of grupos) {
    if (n++ >= 40) { console.log(`  … e mais ${grupos.size - 40}`); break; }
    console.log(`\n  ${seletor}\n    em: ${[...g.passadas].join(", ")}`);
    for (const m of g.mudancas.slice(0, 4)) console.log(`    ${m.propriedade}: ${m.antigo} -> ${m.novo}`);
  }
}

async function principal() {
  const args = process.argv.slice(2);
  const valor = (nome) => { const i = args.indexOf(nome); return i >= 0 ? args[i + 1] : null; };
  const filtro = valor("--filtro") ?? "";
  const semSorteio = valor("--sem-sorteio") ? new RegExp(valor("--sem-sorteio")) : null;
  const semVariaveis = valor("--sem-variaveis") ? JSON.parse(readFileSync(valor("--sem-variaveis"), "utf8")) : [];
  const variantes = valor("--variantes") !== null ? Number(valor("--variantes")) : 3;
  const progresso = (nome) => process.stderr.write(`  passada: ${nome}\n`);

  if (args.includes("--autoteste")) {
    const base = await compilar(lerFolha("src/index.css"), resolve("src/index.css"));
    console.log("1) folha comparada com ela mesma: deve dar IGUAIS");
    const igual = await compararFolhas(base, base, { filtro, variantes, semSorteio, semVariaveis, aoProgredir: progresso });
    console.log(`   diferenças: ${igual.diferencas.length}`);
    console.log("2) folha com uma regra a mais: deve ACUSAR diferença");
    const mutada = `${base}\n.btn-petroleo:not(:disabled){color:#f00 !important}\n.pp-fill-petroleo::before{content:"x";color:#0f0}\n`;
    const diferente = await compararFolhas(base, mutada, { filtro, variantes, semSorteio, semVariaveis, aoProgredir: progresso });
    console.log(`   diferenças: ${diferente.diferencas.length}`);
    const ok = igual.diferencas.length === 0 && diferente.diferencas.length > 0;
    console.log(ok ? "\nAUTOTESTE OK" : "\nAUTOTESTE FALHOU");
    process.exit(ok ? 0 : 1);
  }

  const antigoOrigem = valor("--antigo") ?? "ref:HEAD";
  const novoOrigem = valor("--novo") ?? "src/index.css";
  console.log(`Antigo: ${antigoOrigem}\nNovo:   ${novoOrigem}`);
  const [cssAntigo, cssNovo] = await Promise.all([
    compilar(lerFolha(antigoOrigem), resolve("src/index.css")),
    compilar(lerFolha(novoOrigem), resolve("src/index.css")),
  ]);
  const relatorio = await compararFolhas(cssAntigo, cssNovo, { filtro, variantes, semSorteio, semVariaveis, aoProgredir: progresso });
  imprimir(relatorio);
  const saida = valor("--json");
  if (saida) writeFileSync(saida, JSON.stringify(relatorio, null, 2));
  process.exit(relatorio.diferencas.length === 0 ? 0 : 1);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  principal().catch((erro) => { console.error(erro); process.exit(2); });
}

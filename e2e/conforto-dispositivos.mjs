// ════════════════════════════════════════════════════════════
//  E2E — Conforto por aparelho: todas as telas do painel, as REAIS no Chromium, com dados de
//  exemplo (sem banco). Em computador, tablet e celular confere rolagem lateral, letra mínima,
//  campo que dá zoom no iPhone/iPad e área de toque. Regras: docs/dev/tipografia.md.
//  Uso: node e2e/conforto-dispositivos.mjs
//    E2E_TELAS=users,mesas  E2E_APARELHOS=celular,tablet  E2E_PRINTS=pasta  E2E_JSON=arquivo
// ════════════════════════════════════════════════════════════
import { build } from "vite";
import react from "@vitejs/plugin-react";
import { chromium } from "playwright";
import http from "node:http";
import { readFile, writeFile } from "node:fs/promises";
import { mkdtempSync, mkdirSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, extname, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { respostaDoWhatsapp } from "./whatsapp-exemplo.mjs";
import { respostaDaGestao } from "./gestao-exemplo.mjs";
import { respostaDaTesouraria } from "./tesouraria-exemplo.mjs";

const APARELHOS = [
  { nome: "computador-1920", largura: 1920, altura: 1080 },
  { nome: "computador-1440", largura: 1440, altura: 900 },
  { nome: "computador-1366", largura: 1366, altura: 768 },
  { nome: "tablet-1180", largura: 1180, altura: 820, toque: true },
  { nome: "tablet-1024", largura: 1024, altura: 768, toque: true },
  { nome: "tablet-768", largura: 768, altura: 1024, toque: true },
  { nome: "celular-390", largura: 390, altura: 844, toque: true },
  { nome: "celular-360", largura: 360, altura: 740, toque: true },
];
const TELAS = ("dashboard analise-gerencial copiloto relatorios relatorios:vendas relatorios:canais relatorios:clientes relatorios:cupom relatorios:estoque relatorios:pdv relatorios:permanencia relatorios:satisfacao "
  + "whatsapp whatsapp-crm whatsapp-desempenho whatsapp-oportunidades whatsapp-config mesas comandas-gestao comandas chamados setores setor-impressoras impressoes products categorias promocoes cupons crm fidelidade cardapioqr cardapioext entregadores ifood "
  + "painel-fiscal monitor-sefaz atualizacoes-fiscais notas-fiscais vendas-sem-nota cancelamento-nfce cancelamento-nfe xmls-fiscais dados-fiscais-empresa emissao-fiscal config-fiscal tributos-ibpt testes-fiscais fiscal como-funciona-fiscal "
  + "financeiro lancamentos contas-receber contas-pagar fornecedores convenio-empresas convenio auditoria-recebimentos caixa caixa-historico caixa-tesouraria pagamento fiscal-caixa caixa-pdvs caixa-operadores "
  + "config plano documentacao-melhorias users cargos access link controle-acessos audiencia-landing auditoria lojas central-fiscal licencas versoes atualizar-producao monitoramento-banco integracoes "
  + "op-tablet op-tablet-mesa op-cozinha op-painel op-cardapio").split(" ")
  // tela>texto do botão: abre a janela ou a etapa seguinte antes de medir.
  .concat(["caixa-tesouraria>Conferidos", "caixa-tesouraria>Correções de forma", "caixa-tesouraria>Contar", "caixa-tesouraria>Contar>Digitar o total", "caixa-tesouraria>Continuar", "caixa-tesouraria>Continuar>Ver as vendas do caixa", "users>Cadastrar usuário", "cargos>Cadastrar cargo", "mesas>Nova mesa", "mesas>Pediu a conta", "comandas-gestao>Comanda 4", "comandas-gestao>Encerradas", "chamados>Atendidos", "comandas>Mais opções", "comandas>Registradas", "setores>Produtos", "setores>Novo setor", "setor-impressoras>Nova impressora", "impressoes>Impressas", "products>Novo produto", "products>X-Tudo", "products>Estoque acabando", "categorias>Editar Lanches", "promocoes>Nova promoção", "cupons>Novo cupom", "crm>Mariana Alves", "crm>Sumidos", "crm>Mudar as regras", "crm>Criar campanha", "fidelidade>Nova recompensa", "fidelidade>Usados neste mês",
    "cardapioext>Pedido:", "cardapioext>Pagamento:", "cardapioext>Entrega:", "cardapioext>Horários:", "cardapioext>Mesas:>Escolher todas", "entregadores>Equipe>Editar Diego Martins", "entregadores>Desempenho", "entregadores>Desempenho>Diego Martins", "ifood>Finalizados", "ifood>Configurar", "lancamentos>Novo lançamento", "op-cardapio>Ver cardápio", "op-cardapio>Ver cardápio>X-Burger",
    "whatsapp>Mariana Alves", "whatsapp>Mariana Alves>Cliente", "whatsapp-crm>Mariana Alves", "whatsapp-oportunidades>Nova oportunidade", "whatsapp-config>Robô e IA", "whatsapp-config>Horário e meta", "whatsapp-config>Avisos do pedido", "whatsapp-config>Respostas prontas", "whatsapp-config>Pix", "whatsapp-config>Pesquisa de satisfação"]);
const escolha = (nome) => (process.env[nome] || "").split(",").filter(Boolean);
const telas = escolha("E2E_TELAS").length ? escolha("E2E_TELAS") : TELAS;
const filtro = escolha("E2E_APARELHOS");
const aparelhos = filtro.length ? APARELHOS.filter((a) => filtro.some((f) => a.nome.startsWith(f))) : APARELHOS;
const PRINTS = process.env.E2E_PRINTS || "";
if (PRINTS) mkdirSync(PRINTS, { recursive: true });

const aqui = dirname(fileURLToPath(import.meta.url));
// E2E_PRONTO=pasta reaproveita a mesma montagem entre execuções.
const PRONTO = process.env.E2E_PRONTO || "";
const saida = PRONTO || mkdtempSync(join(tmpdir(), "pp-e2e-conforto-"));
if (!PRONTO || !existsSync(join(saida, "index.html"))) await build({
  root: resolve(aqui, "conforto-app"), configFile: false, logLevel: "error", plugins: [react()],
  define: { "import.meta.env.VITE_SUPABASE_URL": '"https://teste.invalid"', "import.meta.env.VITE_SUPABASE_ANON_KEY": '"chave-de-teste"', __APP_VERSION__: '"teste"' },
  build: { outDir: saida, emptyOutDir: true },
});
const tipos = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2" };
const servidor = http.createServer(async (req, res) => {
  const caminho = new URL(req.url, "http://x").pathname;
  const arquivo = extname(caminho) ? caminho.slice(1) : "index.html";
  try {
    const corpo = await readFile(join(saida, arquivo));
    res.writeHead(200, { "content-type": tipos[extname(arquivo)] || "application/octet-stream" });
    res.end(corpo);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((ok) => servidor.listen(0, "127.0.0.1", ok));
const base = `http://localhost:${servidor.address().port}/`;

// Respostas do cardápio público; o resto do banco responde lista vazia.
const FOTO = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="#E8EDF0"/></svg>');
const LIBERADO = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
const RESPOSTAS = {
  pub_loja_por_prefixo: [{ id: 9, nome: "Hamburgueria Modelo do Centro", prefixo: "HAM", modo_uso: "ambos", config_externo: {}, funcionamento: null }],
  pub_categorias_publico: [{ id: 1, nome: "Lanches", ordem: 1, loja_id: 9 }, { id: 2, nome: "Bebidas", ordem: 2, loja_id: 9 }, { id: 3, nome: "Sobremesas da casa", ordem: 3, loja_id: 9 }],
  pub_produtos_publico: ["X-Burger da casa com bacon e queijo", "X-Salada", "Suco natural 500 ml", "Pudim de leite condensado"].map((nome, i) => ({ id: i + 1, nome, categoria: ["Lanches", "Lanches", "Bebidas", "Sobremesas da casa"][i], categoria_id: [1, 1, 2, 3][i], preco: 32.9 - i * 5, descricao: "Pão, carne, queijo, alface, tomate e molho da casa.", url_imagem: FOTO, ingredientes: [], loja_id: 9, is_featured: i === 0 })),
};
// Roda dentro da página: só o que está visível conta.
function medir(toque) {
  const visivel = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 1 && r.height > 1 && s.visibility !== "hidden" && s.opacity !== "0" && !el.closest(".sr-only, [aria-hidden='true']"); };
  const rolavel = (el) => { for (let a = el.parentElement; a; a = a.parentElement) if (/(auto|scroll)/.test(getComputedStyle(a).overflowX) && a.scrollWidth > a.clientWidth + 1 && !a.classList.contains("pp-admin-content")) return true; return false; };
  const nome = (el) => (el.getAttribute("aria-label") || el.textContent || el.placeholder || el.tagName).trim().replace(/\s+/g, " ").slice(0, 28);
  const todos = [...document.querySelectorAll("#root *")].filter(visivel);
  const textos = todos.filter((el) => !el.closest("svg, .pp-cupom, .pp-toque-livre, .dp-calor") && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
  const tamanhos = {};
  for (const el of textos) { const t = parseFloat(getComputedStyle(el).fontSize); tamanhos[t] = (tamanhos[t] || 0) + 1; }
  const conteudo = document.querySelector(".pp-admin-content");
  const fora = todos.filter((el) => el.matches("button, input, select, textarea, h1, h2, h3, dd, td") && (el.getBoundingClientRect().right > innerWidth + 1 || el.getBoundingClientRect().left < -1) && !rolavel(el)).map(nome);
  const alvos = todos.filter((el) => !(el.matches("a[href]") && getComputedStyle(el).display === "inline") && el.matches("button:not([role=switch], .pp-toque-livre, .cx-bv-dot, .cx-add), select, a[href], input:not([type=checkbox]):not([type=radio]):not(label input)"));
  return {
    lateral: Math.max(0, document.documentElement.scrollWidth - innerWidth, conteudo ? conteudo.scrollWidth - conteudo.clientWidth : 0),
    fora: [...new Set(fora)], tamanhos, erro: /Algo deu errado|não pôde ser exibid|Tentar de novo/i.test(document.body.innerText) || (!conteudo && !location.search.includes("tela=op-")),
    cortado: textos.filter((el) => { const s = getComputedStyle(el); return s.overflowX === "hidden" && s.whiteSpace === "nowrap" && el.scrollWidth > el.clientWidth + 1; }).map(nome),
    zoom: toque ? todos.filter((el) => el.matches("input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]):not([type=color]), select, textarea") && parseFloat(getComputedStyle(el).fontSize) < 16).map(nome) : [],
    apertado: toque ? alvos.filter((el) => el.getBoundingClientRect().height < 43.5).map((el) => `${nome(el)}(${Math.round(el.getBoundingClientRect().height)})`) : [],
  };
}

const MINIMO = { computador: 12, tablet: 13, celular: 13 };
const navegador = await chromium.launch();
const resultado = [];
let falhas = 0;
for (const a of aparelhos) {
  const contexto = await navegador.newContext({ viewport: { width: a.largura, height: a.altura }, hasTouch: !!a.toque, isMobile: !!a.toque, reducedMotion: "reduce" });
  await contexto.route(/teste\.invalid/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: LIBERADO, body: JSON.stringify(respostaDaTesouraria(r.request()) ?? respostaDoWhatsapp(r.request()) ?? respostaDaGestao(r.request()) ?? RESPOSTAS[r.request().url().split("/rpc/")[1]?.split("?")[0]] ?? []) }));
  await contexto.route(/^https?:\/\/(?!localhost|teste\.invalid)/, (r) => r.abort());
  await contexto.route(/\/api\/ifood-webhook/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(respostaDaGestao(r.request())) }));
  const p = await contexto.newPage(); if (process.env.E2E_RELOGIO) await p.clock.setFixedTime(new Date(process.env.E2E_RELOGIO));
  const soma = { telas: 0, lateral: 0, letra: 0, zoom: 0, toque: 0, cortado: 0, erro: 0 };
  for (const t of telas) {
    const [endereco, ...cliques] = t.split(">");
    const [id, sub] = endereco.split(":");
    await p.goto(`${base}?tela=${id}${sub ? `&sub=${sub}` : ""}${id === "op-cardapio" ? "&e=HAM" : ""}`);
    await p.waitForSelector(id.startsWith("op-") ? "#root button, #root h1, #root h2" : ".pp-admin-content", { timeout: 8000 }).catch(() => {});
    await p.waitForTimeout(350);
    for (const texto of cliques) {
      const alvo = p.getByRole("button", { name: texto }).or(p.getByRole("tab", { name: texto })).first();
      if (await alvo.click({ timeout: 2500 }).then(() => true, () => false)) await p.waitForTimeout(450);
      else console.log(`   não achou o botão "${texto}" em ${endereco}`);
    }
    const m = await p.evaluate(medir, !!a.toque);
    const minimo = id === "op-painel" ? 0 : MINIMO[a.nome.split("-")[0]]; // painel de TV: só leitura, escala própria
    m.letra = Object.entries(m.tamanhos).reduce((n, [px, q]) => n + (Number(px) < minimo ? q : 0), 0);
    if (PRINTS) await p.screenshot({ path: join(PRINTS, `${a.nome}-${t.replace(/[:> ]/g, "-")}.png`) });
    resultado.push({ aparelho: a.nome, tela: t, ...m });
    soma.telas += 1; soma.lateral += m.lateral > 1 || m.fora.length ? 1 : 0; soma.letra += m.letra; soma.zoom += m.zoom.length; soma.toque += m.apertado.length; soma.cortado += id === "op-painel" ? 0 : m.cortado.length; soma.erro += m.erro ? 1 : 0;
  }
  falhas += soma.lateral + soma.letra + soma.zoom + soma.toque;
  console.log(`${a.nome.padEnd(16)} ${soma.telas} telas | passam da largura: ${soma.lateral} | letra pequena: ${soma.letra} | campo com zoom: ${soma.zoom} | toque < 44px: ${soma.toque} | texto cortado: ${soma.cortado} | tela com erro: ${soma.erro}`);
  await contexto.close();
}
if (process.env.E2E_JSON) await writeFile(process.env.E2E_JSON, JSON.stringify(resultado));
await navegador.close(); servidor.close(); if (!PRONTO) rmSync(saida, { recursive: true, force: true });
console.log(falhas ? `\n${falhas} ponto(s) fora do padrão` : "\nTudo no padrão");
process.exit(falhas ? 1 : 0);

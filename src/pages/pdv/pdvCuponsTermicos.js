// Layouts dos cupons de 80mm do Pedido Prime. Nenhum deles é documento fiscal.
// Cada modelo é uma função htmlXxx que devolve o HTML; quem manda para o papel é abrirCupomTermico.
//
// Modelos, na ordem em que aparecem neste arquivo:
//  1. Cupom simplificado do cliente
//  2. Comprovante completo de pagamento
//  3. Pedido para produção, separado por setor
//  4. Conferência de mesa / comanda
//  5. Pré-conta (inteira ou por parte da divisão)
//  6. Comprovante de entrega / retirada
//  7. Comprovante de convênio (venda a prazo, em 2 vias)
//  8. Sangria e relatório de fechamento do caixa
//
// Este é o único lugar onde esses layouts são definidos; a seção "Cupons térmicos"
// da Central de Ajuda (pdvDocumentacao.js) apenas os descreve.

import { somaDosItens } from "../../lib/valorDoItem";
import { rotuloFracao } from "../../lib/contaParcial";
import { imprimirViaAcbr } from "../../lib/fiscal/acbrEscPos";
import {
  comandaVisivel,
  numeroPedidoDigitos,
  rotuloMesa,
} from "../../lib/numeroPedido";
import {
  cotaPorPessoa,
  formatCurrency,
  itemPorPeso,
  rotuloQuantidade,
} from "./pdvHelpers";

const NOME_DA_MARCA = "PEDIDO PRIME";
const SITE_DA_MARCA = "pedidoprime.com.br";

const ENTIDADES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
/** Texto digitado por alguém → seguro para entrar no HTML do cupom. */
const esc = (v) => String(v ?? "").replace(/[&<>"]/g, (c) => ENTIDADES[c]);

const moeda = (v) => formatCurrency(Number(v) || 0);
const agoraFmt = (d = new Date()) => d.toLocaleString("pt-BR");
const horaFmt = (iso) => (iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "—");
const dataHoraFmt = (iso) => (iso ? new Date(iso).toLocaleString("pt-BR") : "—");
const sep = () => '<div class="sep"></div>';

// O cadastro da loja guarda endereço e telefone na própria loja ou na configuração do cardápio.
const daLoja = (loja, campo) => loja[campo] || loja.configExterno?.[campo] || "";

function rotuloDocumento(documento) {
  if (!documento) return "";
  const tipo = String(documento).replace(/\D/g, "").length === 11 ? "CPF" : "CNPJ";
  return `${tipo}: ${documento}`;
}

/** Campos que o cabeçalho de todo cupom usa: dados da loja e a marca Pedido Prime. */
function dadosLojaCupom(lojaInfo = {}) {
  return {
    marca: NOME_DA_MARCA,
    nome: (lojaInfo.nome || "Estabelecimento").toUpperCase(),
    doc: rotuloDocumento(lojaInfo.documento),
    endereco: daLoja(lojaInfo, "endereco"),
    telefone: daLoja(lojaInfo, "telefone"),
    site: SITE_DA_MARCA,
    logoUrl: lojaInfo.logoUrl || "",
  };
}

/** Cabeçalho padrão dos cupons: a loja em primeiro plano (a marca do sistema fica no rodapé). */
function cabecalhoCupom(lojaInfo, titulo, subtitulos = []) {
  const loja = dadosLojaCupom(lojaInfo);
  const centralizadas = (textos) => textos.filter(Boolean).map((t) => `<div class="c sm">${esc(t)}</div>`).join("");
  return bloco(4, 2,
    `<div class="c b big loja">${esc(loja.nome)}</div>`,
    centralizadas([loja.endereco, loja.telefone, loja.doc]),
    sep(),
    `<div class="c b titulo">${esc(titulo)}</div>`,
    centralizadas([].concat(subtitulos)),
    sep(),
  );
}

/** `agradece: false` nos documentos internos (sangria, fechamento). */
function rodapeCupom({ agradece = true } = {}) {
  return bloco(4, 2,
    sep(),
    agradece ? '<div class="c b">Obrigado pela preferência!</div>' : "",
    `<div class="c sm">Sistema ${esc(NOME_DA_MARCA)} · ${esc(SITE_DA_MARCA)}</div>`,
  );
}

/** Todo cupom de 80mm sai dentro deste escopo. */
function cupom(corpo) {
  return `<div class="pc">${corpo}</div>`;
}

/** Linha "rótulo ........ valor" (valor já formatado e seguro). */
function linhaValor(rotulo, valor, classe = "") {
  return `<div class="row${classe ? ` ${classe}` : ""}"><span>${esc(rotulo)}</span><span>${valor}</span></div>`;
}

/** Título de seção (negrito com linha fina) — "COMANDA 101 · MARIA FERNANDES". */
function tituloSecao(esquerda, direita) {
  return `<div class="row grupo b"><span>${esc(esquerda)}</span><span>${esc(direita || "")}</span></div>`;
}

/** Valor principal do cupom, dentro de uma moldura. */
function destaqueValor(rotulo, valor) {
  return destaqueTexto(rotulo, moeda(valor), " valor");
}

function destaqueTexto(rotulo, texto, classe = "") {
  return `<div class="destaque"><div class="row b big${classe}"><span>${esc(rotulo)}</span><span>${esc(texto)}</span></div></div>`;
}

/** Espaço pra assinar, com a linha e a legenda embaixo (sai igual no papel e na tela). */
function linhaAssinatura(rotulo) {
  return `<div class="assin"><div class="esp">&nbsp;</div><div class="c">______________________________________</div><div class="c sm">${esc(rotulo)}</div></div>`;
}

/** Texto dos modificadores de um item: "> opção escolhida", "+ extra", "- Sem x", "· ingrediente" e "Obs: …", uma linha cada. */
function linhasModificadores(item = {}) {
  const extras = item.extraIngredients || [];
  // "Sem …" já aparece como remoção, e o que é extra já saiu com o "+".
  const repetido = (x) => !x || String(x).startsWith("Sem ") || extras.includes(x);
  // A opção do grupo (ponto da carne, tamanho, sabor) vem primeiro: é o que muda o preparo.
  const linhas = (item.selectedOptions || []).map((o) => o?.nome).filter(Boolean).map((nome) => `> ${nome}`);
  linhas.push(...extras.map((x) => `+ ${x}`));
  for (const x of item.removedIngredients || []) linhas.push(`- Sem ${x}`);
  for (const x of item.selectedIngredients || []) {
    if (!repetido(x)) linhas.push(`· ${x}`);
  }
  if (item.observation) linhas.push(`Obs: ${item.observation}`);
  return linhas;
}

function modsHtml(item, opcoes = {}) {
  const { grande = false } = opcoes;
  const classe = grande ? "mod big-mod b" : "mod";
  return linhasModificadores(item)
    .map((linha) => `<div class="${classe}" data-ind="3">${esc(linha)}</div>`)
    .join("");
}

// Sem setor no cadastro, o nome da categoria ou do produto decide.
const PALPITES = [
  { setor: "Bar", categoria: /bebida|drink|suco|refri|bar/i, nome: /bebida|drink|suco|refri/i },
  { setor: "Sobremesa", categoria: /sobremesa|doce|bolo|sweet/i, nome: /sobremesa|doce|bolo/i },
];

const produtoDoItem = (item, products) => products.find((p) =>
  (item?.productId != null && String(p.id) === String(item.productId))
  || (item?.name && p.name === item.name));

function categoriaDoItem(item, produto, categories) {
  const id = produto?.categoriaId ?? item?.categoriaId ?? null;
  const nome = produto?.category || produto?.categoria || item?.category || "";
  return categories.find((c) => (id != null && String(c.id) === String(id)) || (nome && c.nome === nome));
}

// Descobre o setor de produção de um item, tentando nesta sequência: o setor do produto, o setor
// da categoria (migration 077, só quando `categories` é enviado) e, por fim, um palpite feito
// com o nome da categoria ou do produto.
function setorDoItemCupom(item, products = [], setores = [], categories = []) {
  const nomes = new Map();
  for (const setor of setores) {
    if (setor?.id != null) nomes.set(String(setor.id), setor.nome || setor.name || `Setor ${setor.id}`);
  }
  const nomeDo = (id) => (id != null ? nomes.get(String(id)) : undefined);
  const produto = produtoDoItem(item, products);
  const cadastrado = nomeDo(item?.setorId ?? produto?.setorId)
    || nomeDo(categoriaDoItem(item, produto, categories)?.setorId);
  if (cadastrado) return cadastrado;
  const categoria = produto?.category || produto?.categoria || "";
  const palpite = PALPITES.find((p) => p.categoria.test(categoria) || p.nome.test(item?.name || ""));
  return palpite?.setor ?? "Cozinha";
}

/** Separa os itens por nome de setor: os setores cadastrados vêm primeiro, na ordem do cadastro, e os demais depois. */
function agruparItensPorSetor(itens = [], products = [], setores = [], categories = []) {
  const itensPorSetor = new Map();
  for (const item of itens) {
    const nomeDoSetor = setorDoItemCupom(item, products, setores, categories);
    if (!itensPorSetor.has(nomeDoSetor)) itensPorSetor.set(nomeDoSetor, []);
    itensPorSetor.get(nomeDoSetor).push(item);
  }
  const nomesCadastrados = setores
    .filter((setor) => setor.ativo !== false)
    .map((setor) => setor.nome || setor.name)
    .filter(Boolean);
  const nomesEmOrdem = [
    ...nomesCadastrados.filter((nome) => itensPorSetor.has(nome)),
    ...[...itensPorSetor.keys()].filter((nome) => !nomesCadastrados.includes(nome)),
  ];
  return nomesEmOrdem.map((setor) => ({ setor, itens: itensPorSetor.get(setor) }));
}

/** Junta os itens de todos os pedidos numa lista única; cada item guarda o pedido e a comanda de onde saiu. */
function unirItensDosPedidos(pedidos = []) {
  return pedidos.flatMap((pedido) => {
    // _cliente é quem abriu a comanda (pedido.customer, dado real); sem ele a pré-conta mostra "Sem identificação".
    const origem = {
      _pedidoId: pedido.id,
      _hora: pedido.createdAtISO || pedido.updatedAtISO || null,
      _comanda: pedido.command || "",
      _cliente: pedido.customer || "",
    };
    return (pedido.items || []).map((item, indice) => ({ ...item, ...origem, _idx: indice }));
  });
}

/**
 * Agrupa os itens por comanda (pré-conta, mockup de 04/12/2026): cada pedido
 * com `command` vira um grupo "COMANDA <nº> · <cliente ou Sem identificação>";
 * itens sem comanda (lançados direto na mesa) caem em "compartilhados" — sem
 * cabeçalho de comanda, pois são da mesa como um todo.
 */
function agruparItensPorComanda(itens = []) {
  const porComanda = new Map();
  const compartilhados = [];
  itens.forEach((it) => {
    if (!it._comanda) { compartilhados.push(it); return; }
    if (!porComanda.has(it._comanda)) porComanda.set(it._comanda, { comanda: it._comanda, cliente: it._cliente, itens: [] });
    const grupo = porComanda.get(it._comanda);
    if (!grupo.cliente && it._cliente) grupo.cliente = it._cliente;
    grupo.itens.push(it);
  });
  const grupos = [...porComanda.values()].map((g) => ({
    ...g,
    subtotal: somaDosItens(g.itens),
  }));
  const subtotalCompartilhados = somaDosItens(compartilhados);
  return { grupos, compartilhados, subtotalCompartilhados };
}

/**
 * Divide um total líquido (já com desconto/acréscimo/taxa aplicados)
 * proporcionalmente ao "peso" (subtotal bruto) de cada parte — mesmo
 * princípio da divisão por pessoa (cotaPorPessoa), só que cada parte pode
 * ter um peso diferente. O ajuste de arredondamento fica sempre na última
 * parte, igual à sugestão de divisão por pessoa.
 */
function dividirProporcional(partes, { subtotalGeral, totalLiquido }) {
  if (subtotalGeral <= 0 || !partes.length) return partes.map((p) => ({ ...p, valor: 0 }));
  const centavosTotal = Math.round((Number(totalLiquido) || 0) * 100);
  const brutos = partes.map((p) => Math.round(((Number(p.baseValor) || 0) / subtotalGeral) * centavosTotal));
  const diff = centavosTotal - brutos.reduce((s, v) => s + v, 0);
  brutos[brutos.length - 1] += diff;
  return partes.map((p, i) => ({ ...p, valor: brutos[i] / 100 }));
}

// O CSS do cupom é escrito em quatro grupos, na ordem em que o papel os usa; juntos formam o mesmo texto de antes.
const CSS_PAGINA = `
*{margin:0;padding:0;box-sizing:border-box}
@page{size:80mm auto;margin:0}
body{font-family:'Inter', system-ui, -apple-system, 'Segoe UI', Arial, sans-serif;font-size:12px;width:80mm;padding:3.5mm 4mm;color:#000;line-height:1.25;-webkit-print-color-adjust:exact;print-color-adjust:exact}`;

const CSS_TEXTO = `
.c{text-align:center}.b{font-weight:700}.big{font-size:14px}
.sm{font-size:10px}
.sep{border-top:1px dashed #000;margin:5px 0}`;

const CSS_LINHAS_E_ITENS = `
.row{display:flex;justify-content:space-between;gap:6px;margin:2px 0;align-items:flex-start}
.row>span:first-child{flex-shrink:0;max-width:74%;overflow-wrap:anywhere}
.row>span:first-child:has(+span:empty){max-width:100%}
.row>span:last-child{min-width:0;margin-left:auto;text-align:right;overflow-wrap:break-word}
.item{margin:5px 0}
.mod{padding-left:12px;font-size:11px}
.big-mod{padding-left:12px;font-size:13px;font-weight:700}`;

const CSS_PADRAO_CUPOM = `
/* Padrão dos cupons (.pc): sem faixa preta — títulos com linha fina e o total numa moldura. */
.pc{overflow-wrap:anywhere}
.pc .sm{font-size:11px}
.pc .big{font-size:15px}
.pc .loja{font-size:17px;font-weight:700;line-height:1.15;margin-bottom:2px}
.pc .titulo{font-size:15px;font-weight:700;letter-spacing:.16em;margin-top:2px}
.pc .mesa{font-size:15px;align-items:baseline}
/* "Pedido Nº 4" nunca se parte em duas linhas; quem quebra é o nome do local, se for comprido. */
.pc .mesa>span:first-child{flex-shrink:1;min-width:0}
.pc .mesa>span:last-child{flex-shrink:0;white-space:nowrap}
.pc .row.grupo{border-bottom:1.5px solid #000;padding-bottom:2px;margin:9px 0 4px}
.pc .ind{padding-left:12px}
.pc .destaque{border:2px solid #000;border-radius:6px;padding:6px 8px;margin:7px 0 4px}
.pc .destaque .row{font-size:17px;font-weight:700;margin:0;align-items:center}
/* O valor em dinheiro nunca se parte: se faltar largura, quem quebra é o rótulo. */
.pc .destaque .valor>span:first-child{flex-shrink:1;min-width:0;overflow-wrap:break-word}
.pc .destaque .valor>span:last-child{flex-shrink:0;white-space:nowrap}
.pc .assin .esp{height:16px}
.pc table{width:100%;border-collapse:collapse;font-size:10px;margin:3px 0}
.pc th,.pc td{text-align:right;padding:1px 2px}
.pc th:first-child,.pc td:first-child{text-align:left}
.pc thead tr{border-bottom:1.5px solid #000}
.pc tfoot tr{border-top:1px solid #000;font-weight:700}
`;

const CSS_TERMICO = CSS_PAGINA + CSS_TEXTO + CSS_LINHAS_E_ITENS + CSS_PADRAO_CUPOM;

/**
 * Página HTML completa do cupom, sem script de impressão automática nem diálogo. Serve tanto
 * para escrever na janela do navegador quanto para o QZ Tray mandar direto à impressora pelo nome.
 */
export function montarHtmlCupomTermico(tituloDoc, corpoHtml) {
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>${esc(tituloDoc)}</title><style>${CSS_TERMICO}</style></head><body>${corpoHtml}</body></html>`;
}

/** Grava o cupom numa janela que já foi aberta (abrirJanelaDeImpressao) e pede a impressão. */
export function escreverCupomTermico(janela, tituloDoc, corpoHtml) {
  if (!janela) return false;
  try {
    janela.document.open();
    // Mesmo documento da prévia, só com o disparo da impressão no fim.
    const script = "<script>window.onload=function(){window.print();setTimeout(function(){window.close()},400);}</scr" + "ipt>";
    janela.document.write(montarHtmlCupomTermico(tituloDoc, corpoHtml).replace("</body></html>", () => `${script}</body></html>`));
    janela.document.close();
  } catch { return false; } // janela fechada pelo usuário antes de a venda terminar
  return true;
}

/**
 * Imprime um cupom de 80mm. Desde 06/12/2026 toda impressão de 80mm tenta primeiro o emulador de
 * impressora não fiscal do ACBrMonitor, via QZ Tray (acbrEscPos.js). Quando o QZ Tray ou o
 * ACBrMonitor não estão disponíveis, cai na janela do navegador, para a impressora nunca
 * impedir uma venda.
 */
export async function abrirCupomTermico(tituloDoc, corpoHtml, { destino = "" } = {}) {
  const viaAcbr = await imprimirViaAcbr(corpoHtml, { destino }).catch((evento) => ({ ok: false, erro: evento?.message }));
  if (viaAcbr.ok) return true;
  const janelaDoCupom = window.open("", "_blank", "width=420,height=720");
  return escreverCupomTermico(janelaDoCupom, tituloDoc, corpoHtml);
}

/** Linha de item: "2x Burger ........ R$ 77,80"; o preço unitário só quando ajuda. */
function linhaItem(it, { hora = null } = {}) {
  const quantidadeItem = Number(it.quantity) || 0;
  const precoUnitario = Number(it.price) || 0;
  let textoUnitario = "";
  if (itemPorPeso(it)) textoUnitario = `${moeda(precoUnitario)}/KG`;
  else if (quantidadeItem > 1) textoUnitario = `${moeda(precoUnitario)} cada`;
  const detalhe = [hora, textoUnitario].filter(Boolean).join(" · ");
  return `<div class="item">${bloco(4, 2,
    `<div class="row"><span>${esc(rotuloQuantidade(it))} ${esc(it.name)}</span><span class="b">${moeda(precoUnitario * quantidadeItem)}</span></div>`,
    detalhe ? `<div class="sm ind" data-ind="3">${esc(detalhe)}</div>` : "",
    modsHtml(it),
  )}</div>`;
}

function listaItens(itens, { comHora = false, vazio = "Sem itens" } = {}) {
  const linhas = itens.map((it) => linhaItem(it, comHora ? { hora: horaFmt(it._hora) } : {}));
  return bloco(4, 2,
    '<div class="row sm b"><span>ITEM</span><span>VALOR</span></div>',
    linhas.join("") || `<div class="c sm">${esc(vazio)}</div>`,
  );
}

/** "04/12 19:42" — data curta para caber numa linha do cupom. */
function dataCurtaFmt(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).replace(",", "");
}

// Linhas que só aparecem quando há valor.
const AJUSTES = [
  ["desconto", "Desconto", "-"],
  ["acrescimo", "Acréscimo", ""],
  ["taxaServico", "Taxa de serviço", ""],
  ["taxaEntrega", "Taxa de entrega", ""],
];

function blocoFinanceiro(valores = {}) {
  const { subtotal = 0, cupomCodigo = "", total = 0, labelTotal = "TOTAL" } = valores;
  const ajustes = AJUSTES.filter(([campo]) => valores[campo] > 0).map(([campo, rotulo, sinal]) => {
    const comCupom = campo === "desconto" && cupomCodigo ? `Desconto (cupom ${String(cupomCodigo).toUpperCase()})` : rotulo;
    return linhaValor(comCupom, `${sinal}${moeda(valores[campo])}`);
  });
  return [sep(), linhaValor("Subtotal", moeda(subtotal)), ...ajustes, destaqueValor(labelTotal, total)].join("");
}

const quantidadeDoItemPago = (qtd, porPeso) => `${rotuloFracao(qtd)}${porPeso ? " kg" : "x"}`;

const cabecalhoDoPagamentoHtml = (pagamento) => {
  const quemEQuando = [pagamento.criadoEm ? horaFmt(pagamento.criadoEm) : "", pagamento.forma, pagamento.pagador].filter(Boolean).join(" · ");
  return `<div class="row b"><span>${esc(quemEQuando)}</span><span>${moeda(pagamento.valor)}</span></div>${pagamento.referencia ? `<div class="sm ind" data-ind="2">Referência ${esc(pagamento.referencia)}</div>` : ""}`;
};

const itemPagoHtml = (item) => `<div class="row sm ind" data-ind="2"><span>${esc(quantidadeDoItemPago(item.qtd, item.porPeso))} ${esc(item.nome)}</span><span>${moeda(item.valor)}</span></div>`;

function itensDoPagamentoHtml(pagamento, semItem) {
  const itens = (pagamento.itens || []).map(itemPagoHtml).join("");
  if (itens) return itens;
  return semItem ? `<div class="sm ind" data-ind="2">${esc(semItem)}</div>` : "";
}

// Um bloco por pagamento: hora, forma, quem pagou (ou que parte) e os produtos quitados.
// `semItem` é o texto usado quando o pagamento não identifica produto.
function linhasDoPagamentoDetalhado(pagamentos = [], semItem = "") {
  return pagamentos.map((pagamento) => blocoDoPagamento(pagamento, semItem)).join("");
}

function blocoDoPagamento(pagamento, semItem) {
  return `
      ${cabecalhoDoPagamentoHtml(pagamento)}
      ${itensDoPagamentoHtml(pagamento, semItem)}
    `;
}

/** O detalhamento só compensa se algum pagamento informa produtos ou quem pagou. */
function pagamentosTemDetalhe(pagamentos = []) {
  const informaProdutosOuPagador = (pagamento) => Boolean(pagamento.itens?.length || pagamento.pagador);
  return pagamentos.some(informaProdutosOuPagador);
}

/** Aplica os valores padrão só onde o contexto veio `undefined` (como as desestruturações com "= valor"). */
const comPadroes = (ctx, padroes) => Object.fromEntries(
  Object.entries(padroes).map(([campo, padrao]) => [campo, ctx[campo] === undefined ? padrao : ctx[campo]]),
);
const BRANCA = Symbol("linha em branco");
/** Texto em linhas, uma peça por linha com o recuo dado; `fim` é o recuo da linha de fechamento. */
const bloco = (recuo, fim, ...pecas) => `\n${pecas.map((p) => (p === BRANCA ? "" : " ".repeat(recuo) + p)).join("\n")}\n${" ".repeat(fim)}`;
/** Cupom escrito peça a peça (uma por linha), no mesmo formato dos cupons montados em template. */
const documento = (...pecas) => cupom(bloco(4, 2, ...pecas));
/** Seções separadas por uma linha em branco, em lista única de peças. */
const comEspaco = (...secoes) => secoes.flatMap((pecas) => [BRANCA, ...pecas]);

/** Monta o miolo do cupom a partir dos pedaços; o que for vazio ou falso não sai. */
const montar = (...partes) => cupom(partes.filter(Boolean).join(""));
/** Linha "rótulo ........ valor" com o valor em negrito. */
const linhaForte = (rotulo, texto) => `<div class="row"><span>${esc(rotulo)}</span><span class="b">${esc(texto)}</span></div>`;
/** Título da conta: à esquerda o que identifica, à direita o complemento. */
const linhaTitulo = (esquerda, direita) => `<div class="row mesa b big"><span>${esquerda}</span><span>${direita}</span></div>`;
const ouTraco = (v) => esc(v || "—");
const rotuloDaComanda = (comanda) => (comandaVisivel(comanda) ? `Comanda ${esc(comandaVisivel(comanda))}` : "");
const somar = (lista, valorDe) => lista.reduce((soma, x) => soma + (Number(valorDe(x)) || 0), 0);
/** Quantidade de itens para contar: cada pesagem vale um. */
const contarItens = (itens) => somar(itens, (it) => (itemPorPeso(it) ? 1 : it.quantity));
const seHaProduto = (pagamentos) => (pagamentos.some((p) => p.itens?.length) ? "Pagamento por valor" : "");

// ─── Modelo 1: cupom simplificado do cliente ─────────────────────
function htmlCupomClienteSimplificado(contexto = {}) {
  const { lojaInfo, itens = [], pedidoNumero = "", atendimento = "Balcão", mesa = "", cliente = "",
    subtotal = 0, desconto = 0, cupomCodigo = "", total = 0, formaPagamento = "", dataHora = new Date(), referencia = "" } = contexto;
  return montar(
    cabecalhoCupom(lojaInfo, "CUPOM DO CLIENTE", "Comprovante não fiscal"),
    linhaTitulo("Pedido", `Nº ${ouTraco(pedidoNumero)}`),
    mesa && linhaForte("Mesa", mesa),
    linhaValor("Atendimento", esc(atendimento)),
    linhaValor("Data/Hora", esc(agoraFmt(dataHora))),
    linhaValor("Cliente", ouTraco(cliente)),
    sep(),
    listaItens(itens),
    blocoFinanceiro({ subtotal, desconto, cupomCodigo, total }),
    formaPagamento && linhaForte("Pagamento", formaPagamento),
    referencia && linhaValor("Referência", esc(referencia)),
    rodapeCupom(),
  );
}

// ─── Modelo 2: comprovante completo de pagamento ──────────────────
function secaoPagamentos(pagamentos) {
  const linhas = pagamentosTemDetalhe(pagamentos)
    ? linhasDoPagamentoDetalhado(pagamentos, seHaProduto(pagamentos))
    : pagamentos.map((p) => linhaValor(p.forma ?? "", moeda(p.valor))).join("");
  return tituloSecao("PAGAMENTOS") + (linhas || '<div class="c sm">—</div>');
}

function htmlComprovanteCompletoPagamento(contexto = {}) {
  const { lojaInfo, itens = [], mesa = "", comanda = "", cliente = "", telefone = "", garcom = "",
    operador = "", aberturaISO = null, fechamentoISO = null, troco = 0, pendente = 0, pagamentoId = "",
    pdvId = "PDV-01", caixaId = "", autorizacao = "", nsu = "", parcelas = 1, referencia = "" } = contexto;
  const pagamentos = contexto.pagamentos || [];
  const controle = (rotulo, valor) => linhaValor(rotulo, esc(valor), "sm");
  return montar(
    cabecalhoCupom(lojaInfo, "COMPROVANTE COMPLETO DE PAGAMENTO", "Documento não fiscal"),
    linhaTitulo(ouTraco(rotuloMesa(mesa)), rotuloDaComanda(comanda)),
    linhaValor("Abertura", esc(dataHoraFmt(aberturaISO))),
    linhaValor("Fechamento", esc(dataHoraFmt(fechamentoISO || new Date().toISOString()))),
    linhaValor("Cliente", ouTraco(cliente)),
    telefone && linhaValor("Telefone", esc(telefone)),
    garcom && linhaValor("Garçom", esc(garcom)),
    linhaValor("Operador", ouTraco(operador)),
    sep(),
    listaItens(itens),
    blocoFinanceiro({ ...contexto, labelTotal: "TOTAL DA CONTA" }),
    secaoPagamentos(pagamentos),
    linhaValor("Total recebido", moeda(somar(pagamentos, (p) => p.valor)), "b"),
    troco > 0 && linhaValor("Troco", moeda(troco), "b"),
    pendente > 0.009 && linhaValor("Saldo pendente", moeda(pendente), "b"),
    tituloSecao("CONTROLE INTERNO"),
    referencia ? controle("Referência", referencia) : controle("Pagamento", pagamentoId || "—"),
    controle("PDV", pdvId),
    controle("Caixa", caixaId || "—"),
    autorizacao && controle("Autorização", autorizacao),
    nsu && controle("NSU", nsu),
    controle("Parcelas", parcelas),
    rodapeCupom(),
  );
}

// ─── Modelo 3: pedido para produção (cozinha / setor) ─────────────
const itemDeProducao = (item) =>
  `<div class="item"><div class="big b">${esc(rotuloQuantidade(item))} ${esc(item.name)}</div>${modsHtml(item, { grande: true })}</div>`;

function htmlPedidoProducao(contexto = {}) {
  const { lojaInfo, itens = [], setor = "Cozinha", impressoraNome = "", pedidoNumero = "", mesa = "",
    comanda = "", atendimento = "Salão", garcom = "", entradaISO = null, prioridade = false,
    observacaoGeral = "" } = contexto;
  const local = /externo|entreg|retir|delivery/i.test(`${mesa} ${atendimento}`) ? "Entrega / Retirada" : "Mesa";
  const comandaNumero = comandaVisivel(comanda);
  return montar(
    `<div class="c sm">${esc(dadosLojaCupom(lojaInfo).nome)}</div>`,
    `<div class="c b big loja">${esc(String(setor).toUpperCase())}</div>`,
    '<div class="c sm">Pedido para produção</div>',
    impressoraNome && `<div class="c sm">Impressora: ${esc(impressoraNome)}</div>`,
    destaqueTexto(local.toUpperCase(), mesa || "—"),
    linhaTitulo("Pedido", `Nº ${ouTraco(pedidoNumero)}`),
    comandaNumero && linhaForte("Comanda Nº", comandaNumero),
    linhaValor("Atendimento", esc(atendimento)),
    garcom && linhaForte("Garçom / Entrega", garcom),
    linhaValor("Entrada", esc(dataHoraFmt(entradaISO))),
    linhaValor("Impressão", esc(agoraFmt())),
    tituloSecao("PRODUTOS DO SETOR"),
    itens.map(itemDeProducao).join("") || '<div class="c sm">Sem itens neste setor</div>',
    observacaoGeral && `${tituloSecao("OBSERVAÇÃO")}<div class="b">${esc(observacaoGeral)}</div>`,
    sep(),
    linhaValor("Itens do setor", esc(contarItens(itens)), "b"),
    linhaValor("Prioritário", prioridade ? "SIM" : "NÃO", "b"),
    sep(),
    '<div class="c sm b">Quando pronto:</div>',
    `<div class="c sm b">conferir ${esc(local.toLowerCase())} e chamar o garçom</div>`,
    `<div class="c sm">${esc(NOME_DA_MARCA)} · Produção</div>`,
  );
}

// ─── Modelo 4: conferência de mesa / comanda ─────────────────────
function htmlConferenciaMesa(contexto = {}) {
  const { lojaInfo, itens = [], mesa = "", comanda = "", cliente = "", subtotal = 0,
    descontoProvisorio = 0, taxaEstimada = 0, totalEstimado = 0 } = contexto;
  return montar(
    cabecalhoCupom(lojaInfo, "CONFERÊNCIA DE MESA / COMANDA", "Conta ainda em aberto"),
    linhaTitulo(ouTraco(rotuloMesa(mesa)), rotuloDaComanda(comanda)),
    linhaValor("Cliente", ouTraco(cliente)),
    linhaValor("Impressão", esc(agoraFmt())),
    sep(),
    listaItens(itens, { comHora: true }),
    sep(),
    linhaValor("Qtd. itens", esc(contarItens(itens))),
    linhaValor("Subtotal", moeda(subtotal)),
    descontoProvisorio > 0 && linhaValor("Desconto (provisório)", `-${moeda(descontoProvisorio)}`),
    taxaEstimada > 0 && linhaValor("Taxa serviço (estimada)", moeda(taxaEstimada)),
    destaqueValor("TOTAL ESTIMADO", totalEstimado || subtotal + taxaEstimada - descontoProvisorio),
    '<div class="c sm b">CONTA EM ABERTO</div>',
    '<div class="c sm">Os valores podem mudar até o fechamento.</div>',
    rodapeCupom(),
  );
}

/** Mascara o CPF do cliente pra não expor o documento inteiro no papel da pré-conta (lido por qualquer um à mesa). */
function mascararCpfPreConta(cpf) {
  const d = String(cpf || "").replace(/\D/g, "");
  if (d.length !== 11) return "";
  return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
}

// ─── Modelo 5: pré-conta ──────────────────────────────────────────
// Layout do mockup de 04/12/2026: os itens ficam agrupados por comanda (os
// compartilhados vão em "Itens da mesa") e a divisão sugerida por comanda inclui a
// fração proporcional dos itens compartilhados, além da divisão igual por pessoa.
// Pedido, garçom, operador, via e nome de cada comanda vêm de dados reais
// (pedidosSel, o.customer, o.garcom); faltando o dado, sai "—" ou "Sem identificação".
function htmlPreConta(contexto = {}) {
  const { lojaInfo, mesa, pedidoNumero, cliente, cpfCliente, pessoas, garcom, operador, via, aberturaISO,
    itens, subtotal, desconto, cupomCodigo, acrescimo, taxaServicoPct, taxaServico, taxaEntrega, total,
    formasAceitas, parcial } = comPadroes(contexto, {
    lojaInfo: undefined, mesa: "", pedidoNumero: "", cliente: "", cpfCliente: "", pessoas: 0, garcom: "", operador: "",
    via: 1, aberturaISO: null, itens: [], subtotal: 0, desconto: 0, cupomCodigo: "", acrescimo: 0, taxaServicoPct: 0,
    taxaServico: 0, taxaEntrega: 0, total: 0, formasAceitas: "PIX · Dinheiro · Débito · Crédito", parcial: null,
  });
  const qtdPessoas = Math.max(0, Number(pessoas) || 0);
  const totalNum = Number(total) || 0;
  const subtotalNum = Number(subtotal) || 0;
  const { grupos, compartilhados, subtotalCompartilhados } = agruparItensPorComanda(itens);
  const semComandas = grupos.length === 0;
  const qtdItens = itens.reduce((s, it) => s + (itemPorPeso(it) ? 1 : (Number(it.quantity) || 0)), 0);

  const linhaPessoasGarcom = linhaGarcomEPessoas(garcom, qtdPessoas);
  const itensDaMesa = !semComandas && compartilhados.length
    ? bloco(4, 2,
      tituloSecao("ITENS DA MESA", "COMPARTILHADOS"),
      compartilhados.map((it) => linhaItem(it)).join(""),
      `<div class="row b"><span>Subtotal itens da mesa</span><span>${moeda(subtotalCompartilhados)}</span></div>`)
    : "";
  const contaSemComandas = semComandas
    ? sep() + (itens.map((it) => linhaItem(it)).join("") || '<div class="c sm">Sem itens</div>')
    : "";
  const pagamentoOuDivisao = (parcial?.totalPago || 0) > 0
    ? demonstrativoPagoHtml(parcial, totalNum)
    : bloco(4, 4,
      destaqueValor("VALOR A PAGAR", totalNum),
      taxaServico > 0 ? linhaSemTaxaDeServico(totalNum, taxaServico) : "",
      divisaoSugerida({ grupos, subtotalCompartilhados, subtotalNum, totalNum, nPessoas: qtdPessoas }));

  return documento(
    cabecalhoCupom(lojaInfo, "PRÉ-CONTA", ["Não é documento fiscal", "Não vale como comprovante de pagamento"]),
    linhaTitulo(esc(rotuloMesa(mesa) || "—"), `Pedido Nº ${esc(pedidoNumero || "—")}`),
    `<div class="row sm"><span>Abertura: ${esc(dataCurtaFmt(aberturaISO))}</span><span>Emissão: ${esc(dataCurtaFmt(new Date().toISOString()))}</span></div>`,
    linhaPessoasGarcom,
    `<div class="row sm"><span>Operador: ${esc(operador || "—")}</span><span>${esc(via)}ª via</span></div>`,
    sep(),
    '<div class="row sm b"><span>ITEM</span><span>VALOR</span></div>',
    itensPorComanda(grupos, { cliente, varios: grupos.length + (compartilhados.length ? 1 : 0) > 1 }),
    itensDaMesa,
    contaSemComandas,
    sep(),
    linhaValor(`Subtotal (${qtdItens} ${qtdItens === 1 ? "item" : "itens"})`, moeda(subtotalNum)),
    desconto > 0 ? linhaValor(`Desconto${cupomCodigo ? ` (cupom ${String(cupomCodigo).toUpperCase()})` : ""}`, `-${moeda(desconto)}`) : "",
    acrescimo > 0 ? linhaValor("Acréscimo", moeda(acrescimo)) : "",
    taxaServico > 0 ? linhaValor(`Taxa de serviço${taxaServicoPct > 0 ? ` ${taxaServicoPct}%` : ""} (opcional)`, moeda(taxaServico)) : "",
    taxaEntrega > 0 ? linhaValor("Taxa de entrega", moeda(taxaEntrega)) : "",
    pagamentoOuDivisao,
    sep(),
    '<div class="c sm">Formas de pagamento aceitas</div>',
    `<div class="c sm b">${esc(formasAceitas)}</div>`,
    cliente || cpfCliente ? blocoCliente(cliente, cpfCliente) : "",
    sep(),
    '<div class="c sm">Confira os itens e chame o garçom para pagar.</div>',
    '<div class="c sm">NFC-e emitida após o pagamento.</div>',
    rodapeCupom(),
  );
}

/** "Garçom: X" à esquerda e "Pessoas: N" à direita; só sai se houver ao menos um dos dois. */
function linhaGarcomEPessoas(garcom, qtdPessoas) {
  if (!(qtdPessoas > 0 || garcom)) return "";
  const aEsquerda = garcom ? `Garçom: ${esc(garcom)}` : "";
  const aDireita = qtdPessoas > 0 ? `Pessoas: ${esc(qtdPessoas)}` : "";
  return `<div class="row sm"><span>${aEsquerda}</span><span>${aDireita}</span></div>`;
}

/** Quanto ficaria a conta se o cliente recusasse a taxa de serviço (que é opcional). */
function linhaSemTaxaDeServico(totalNum, taxaServico) {
  return `<div class="row sm"><span>Sem a taxa de serviço</span><span>${moeda(totalNum - (Number(taxaServico) || 0))}</span></div>`;
}

/** Itens da pré-conta agrupados por comanda, cada grupo com o seu título (e subtotal, se há mais de um). */
function itensPorComanda(grupos, { cliente, varios }) {
  return grupos.map((g) => {
    const numero = comandaVisivel(g.comanda);
    // Um pedido só, sem comanda e do próprio cliente da conta: o título repetiria o "CLIENTE:" do fim.
    const redundante = !varios && !numero && (!g.cliente || g.cliente === cliente);
    const titulo = redundante
      ? sep()
      : tituloSecao(numero ? `COMANDA ${numero}` : "PEDIDO", (g.cliente || "Sem identificação").toUpperCase());
    const subtotal = varios
      ? `<div class="row b"><span>Subtotal ${numero ? `comanda ${esc(numero)}` : "do pedido"}</span><span>${moeda(g.subtotal)}</span></div>`
      : "";
    return bloco(6, 4, titulo, g.itens.map((it) => linhaItem(it)).join(""), subtotal);
  }).join("");
}

/**
 * Sugestão de divisão: igual por pessoa e/ou por comanda (cada uma com a sua fração dos itens
 * compartilhados, desconto/acréscimo/taxa na mesma proporção — ver dividirProporcional).
 */
function divisaoSugerida({ grupos, subtotalCompartilhados, subtotalNum, totalNum, nPessoas }) {
  const n = grupos.length;
  // Sem comanda visível em todos os grupos (ex.: código interno da mesa), não há divisão por comanda.
  const partesComanda = n >= 2 && grupos.every((g) => comandaVisivel(g.comanda))
    ? dividirProporcional(
      grupos.map((g) => ({
        rotulo: subtotalCompartilhados > 0 ? `Comanda ${g.comanda} + 1/${n} mesa` : `Comanda ${g.comanda}`,
        baseValor: g.subtotal + (subtotalCompartilhados / n),
      })),
      { subtotalGeral: subtotalNum, totalLiquido: totalNum },
    )
    : [];
  if (!((nPessoas > 1 || partesComanda.length) && totalNum > 0)) return "";

  const cota = cotaPorPessoa(totalNum, nPessoas);
  const ajuste = cota > 0 ? (Math.round(cota * 100) * Math.floor(nPessoas) - Math.round(totalNum * 100)) / 100 : 0;
  const temAjuste = ajuste > 0.009;
  return bloco(4, 4,
    tituloSecao("SUGESTÃO DE DIVISÃO"),
    nPessoas > 1 ? `<div class="row"><span>Igual por ${esc(nPessoas)} pessoas</span><span class="b">${nPessoas} x ${moeda(cota)}${temAjuste ? " *" : ""}</span></div>` : "",
    partesComanda.map((p) => `<div class="row"><span>${esc(p.rotulo)}</span><span class="b">${moeda(p.valor)}</span></div>`).join(""),
    temAjuste ? `<div class="c sm">* a última parte paga ${moeda(cota - ajuste)}.</div>` : "",
    partesComanda.length ? '<div class="c sm">Por comanda: com cupom e taxa de serviço.</div>' : "",
  );
}

function blocoCliente(cliente, cpfCliente) {
  const cpf = mascararCpfPreConta(cpfCliente);
  return bloco(6, 4,
    sep(),
    `<div class="c b sm">CLIENTE: ${esc((cliente || "").toUpperCase() || "—")}</div>`,
    cpf ? `<div class="c sm">CPF: ${esc(cpf)}</div>` : "",
  );
}

/**
 * Pagamento parcial na pré-conta, no fim da conta: total, o que já foi pago (e por quais
 * produtos), os itens em aberto e o valor em aberto em destaque. `parcial` vem de
 * demonstrativoDaConta + a lista de pagamentos (ver lib/contaParcial.js).
 */
const linhaDoItemEmAberto = (item) => `<div class="row"><span>${esc(quantidadeDoItemPago(item.qtdAberta, item.porPeso))} ${esc(item.nome)}</span><span>${moeda(item.valorAberto)}</span></div>`;

function demonstrativoPagoHtml(parcial, totalConta) {
  const { pagamentos = [], abertos = [], pagoSemItem = 0, totalPago = 0 } = parcial;
  const restante = Math.max(0, Math.round((totalConta - totalPago) * 100) / 100);
  return `
    <div class="row b big"><span>TOTAL DA CONTA</span><span>${moeda(totalConta)}</span></div>
    ${tituloSecao("JÁ PAGO", `-${moeda(totalPago)}`)}
    ${linhasDoPagamentoDetalhado(pagamentos, "Pagamento por valor")}
    ${tituloSecao("ITENS EM ABERTO")}
    ${abertos.map(linhaDoItemEmAberto).join("") || '<div class="c sm">Todos os itens já pagos</div>'}
    ${pagoSemItem > 0 && abertos.length ? `<div class="row sm"><span>Já abatido por valor (sem item)</span><span>-${moeda(pagoSemItem)}</span></div>` : ""}
    ${abertos.length ? '<div class="c sm">Itens pelo preço do cardápio.</div><div class="c sm">O valor em aberto inclui taxa e descontos.</div>' : ""}
    ${destaqueValor("VALOR EM ABERTO", restante)}
  `;
}

/** Título e descrição legível de uma parte da divisão (ver PdvReceberDividido.jsx — `dadosParteAtual`). */
function descricaoParteDividida(parte = {}) {
  switch (parte.modo) {
    case "partesIguais":
      return { titulo: `PARTE ${parte.numeroParte} DE ${parte.totalPartes}`, linha: `Divisão em ${esc(parte.totalPartes)} partes iguais` };
    case "porPercentual":
      return { titulo: "POR PERCENTUAL", linha: `${esc(parte.percentual)}% do total da conta` };
    case "itemCompartilhado":
      return { titulo: "ITEM COMPARTILHADO", linha: `Dividido entre ${esc(parte.pessoas)} pessoas` };
    case "porPessoaLancada":
      return { titulo: "POR PESSOA", linha: "Itens consumidos por esta pessoa" };
    case "porItens":
      return { titulo: "POR ITENS", linha: "Itens selecionados para esta parte" };
    default: // porValor
      return { titulo: "VALOR DECLARADO", linha: "Valor informado pelo cliente" };
  }
}

// ─── 5b. Pré-conta de UMA PARTE da divisão (pedido do usuário, 04/12/2026) ──
// Achado testando a tela "Dividir a conta": o botão "Imprimir pré-conta por
// parte" sempre avisava que ainda não existia. Cada modo de divisão
// (PdvReceberDividido.jsx) calcula o valor da parte à sua própria maneira —
// o cupom só MOSTRA o que a tela já calculou, nunca refaz essa conta.
export function htmlPreContaPorParte(ctx = {}) {
  const { lojaInfo, mesa, pedidoNumero, operador, parte } = comPadroes(ctx, {
    lojaInfo: undefined, mesa: "", pedidoNumero: "", operador: "", parte: {},
  });
  const { titulo, linha } = descricaoParteDividida(parte);
  const itensDaParte = (parte.itens || []).map(
    (it) => `<div class="row"><span>${esc(rotuloQuantidade(it))} ${esc(it.name)}</span><span>${moeda(it.total)}</span></div>`,
  );
  return documento(
    cabecalhoCupom(lojaInfo, "PRÉ-CONTA", "Parte da divisão · não é documento fiscal"),
    linhaTitulo(esc(rotuloMesa(mesa) || "—"), `Pedido Nº ${esc(pedidoNumero || "—")}`),
    `<div class="row sm"><span>Operador: ${esc(operador || "—")}</span><span>Emissão: ${esc(dataCurtaFmt(new Date().toISOString()))}</span></div>`,
    sep(),
    `<div class="c b">${esc(titulo)}</div>`,
    `<div class="c sm">${esc(linha)}</div>`,
    sep(),
    itensDaParte.join(""),
    destaqueValor("VALOR DESTA PARTE", parte.valor),
    '<div class="c sm b">Esta é só a pré-conta DESTA parte,</div><div class="c sm b">não a conta inteira.</div>',
    rodapeCupom(),
  );
}

// ─── Modelo 6: comprovante de entrega / retirada ──────────────────
const secaoPagamentosDetalhados = (pagamentos) => tituloSecao("PAGAMENTOS") + linhasDoPagamentoDetalhado(pagamentos, seHaProduto(pagamentos));

const itemDaEntrega = (item) =>
  `<div class="item"><div class="b">${esc(rotuloQuantidade(item))} ${esc(item.name)}</div>${modsHtml(item)}</div>`;

function htmlComprovanteEntregaRetirada(contexto = {}) {
  const { lojaInfo, itens = [], tipo = "retirada" /* retirada | entrega */, pedidoNumero = "",
    codigoRastreio = "", cliente = "", telefone = "", endereco = "", realizadoISO = null,
    previstoISO = null, retiradoISO = null, volumes = 1, conferidoPor = "", entreguePor = "",
    formaPagamento = "", statusPagamento = "PAGO", total = 0, pagamentos = [], referencia = "" } = contexto;
  const entrega = tipo === "entrega";
  return montar(
    cabecalhoCupom(lojaInfo, entrega ? "COMPROVANTE DE ENTREGA" : "COMPROVANTE DE RETIRADA", "Documento não fiscal"),
    linhaTitulo("Pedido", `Nº ${ouTraco(pedidoNumero)}`),
    linhaForte("Código", codigoRastreio || pedidoNumero || "—"),
    linhaValor("Cliente", ouTraco(cliente)),
    telefone && linhaValor("Telefone", esc(telefone)),
    endereco && entrega && `<div class="b">Endereço</div><div>${esc(endereco)}</div>`,
    linhaValor("Realizado", esc(dataHoraFmt(realizadoISO))),
    linhaValor("Previsto", esc(dataHoraFmt(previstoISO))),
    retiradoISO && linhaValor(entrega ? "Entregue" : "Retirado", esc(dataHoraFmt(retiradoISO))),
    tituloSecao("ITENS"),
    itens.map(itemDaEntrega).join("") || '<div class="c sm">Sem itens</div>',
    sep(),
    linhaValor("Volumes", esc(volumes)),
    linhaValor("Conferido por", ouTraco(conferidoPor)),
    linhaValor("Entregue por", ouTraco(entreguePor)),
    linhaValor("Pagamento", ouTraco(formaPagamento)),
    linhaValor("Status", esc(statusPagamento), "b"),
    referencia && linhaValor("Referência", esc(referencia)),
    total > 0 && destaqueValor("TOTAL", total),
    pagamentosTemDetalhe(pagamentos) && secaoPagamentosDetalhados(pagamentos),
    linhaAssinatura("Nome de quem recebeu"),
    linhaAssinatura("Assinatura"),
    linhaAssinatura("Data e hora"),
    rodapeCupom(),
  );
}

// ─── 7. Comprovante de convênio (venda a prazo p/ empresa conveniada) ────
// 2 vias: 1ª fica com o cliente, 2ª com o estabelecimento (assinada). O nº do
// cupom fiscal pode não existir ainda (emissão roda em 2º plano) — por
// decisão de produto, imprime assim mesmo com "em emissão" e permite
// reimprimir depois, já com o número certo, pela tela "Convênio".
/** Cupom fiscal ainda não emitido (emissão em 2º plano) sai como "em emissão". */
const linhaNumeroCupomFiscal = (numero) => `<div class="row"><span>Nº cupom fiscal</span><span class="b">${numero ? esc(numero) : "em emissão"}</span></div>`;

export function htmlComprovanteConvenio(ctx = {}) {
  const {
    lojaInfo, via, mesa, comanda, cliente, documentoCliente, empresaRazaoSocial, empresaCnpj, itens,
    subtotal, taxaServico, total, numeroCupomFiscal, dataHora,
  } = comPadroes(ctx, {
    lojaInfo: undefined, via: 1, mesa: "", comanda: "", cliente: "", documentoCliente: "", empresaRazaoSocial: "",
    empresaCnpj: "", itens: [], subtotal: 0, taxaServico: 0, total: 0, numeroCupomFiscal: "", dataHora: new Date(),
  });
  const quemFica = via === 2 ? `${via}ª VIA — FICA NO ESTABELECIMENTO` : `${via}ª VIA — CLIENTE`;
  return documento(
    cabecalhoCupom(lojaInfo, "COMPROVANTE DE CONVÊNIO", quemFica),
    linhaValor("Data/Hora", esc(agoraFmt(dataHora))),
    mesa ? linhaForte("Mesa", mesa) : "",
    comandaVisivel(comanda) ? linhaValor("Comanda Nº", esc(comandaVisivel(comanda))) : "",
    linhaForte("Cliente", cliente || "—"),
    documentoCliente ? linhaValor("CPF", esc(documentoCliente)) : "",
    tituloSecao("EMPRESA CONVENIADA"),
    `<div class="b">${esc(empresaRazaoSocial || "—")}</div>`,
    empresaCnpj ? linhaValor("CNPJ", esc(empresaCnpj)) : "",
    sep(),
    listaItens(itens),
    blocoFinanceiro({ subtotal, taxaServico, total, labelTotal: "TOTAL EM CONVÊNIO" }),
    linhaNumeroCupomFiscal(numeroCupomFiscal),
    '<div class="c sm b">Este valor vira título a receber da empresa.</div>',
    '<div class="c sm b">Não é pago agora.</div>',
    sep(),
    '<div class="c sm">Confirmo o consumo acima, a débito da empresa indicada.</div>',
    linhaAssinatura("Assinatura do cliente"),
    rodapeCupom(),
  );
}

/** Imprime as 2 vias do comprovante de convênio (1ª cliente, 2ª estabelecimento). */
export async function imprimirComprovanteConvenio(ctx = {}) {
  const ok1 = await abrirCupomTermico("Convênio · 1ª via", htmlComprovanteConvenio({ ...ctx, via: 1 }));
  setTimeout(() => abrirCupomTermico("Convênio · 2ª via", htmlComprovanteConvenio({ ...ctx, via: 2 })), 400);
  return ok1;
}

// ─── Comprovante de abertura de caixa (documento interno, não fiscal) ──
export function htmlComprovanteAberturaCaixa(ctx = {}) {
  const { lojaInfo, caixaNumero, pdvNome, operadorNome, operadorCodigo, usuarioNome, valor, dataHora } = comPadroes(ctx, {
    lojaInfo: undefined, caixaNumero: "", pdvNome: "", operadorNome: "", operadorCodigo: "", usuarioNome: "", valor: 0, dataHora: new Date(),
  });
  const quando = new Date(dataHora);
  return documento(
    cabecalhoCupom(lojaInfo, "ABERTURA DE CAIXA", "Documento não fiscal"),
    linhaValor("Data", esc(quando.toLocaleDateString("pt-BR"))),
    linhaValor("Hora", esc(quando.toLocaleTimeString("pt-BR"))),
    caixaNumero ? linhaForte("Caixa", caixaNumero) : "",
    pdvNome ? linhaValor("PDV", esc(pdvNome)) : "",
    linhaValor("Operador", esc([operadorCodigo, operadorNome].filter(Boolean).join(" - ") || "—")),
    usuarioNome ? linhaValor("Usuário", esc(usuarioNome)) : "",
    sep(),
    destaqueValor("FUNDO DE TROCO", valor),
    linhaAssinatura("Assinatura (operador)"),
    linhaAssinatura("Assinatura (supervisor)"),
    rodapeCupom({ agradece: false }),
  );
}

// ─── 8. Comprovante de sangria / suprimento (mockup do usuário, 05/12/2026) ──
// 2 vias com assinatura: 1ª fica com quem retirou o dinheiro, 2ª fica no
// caixa (assinada pelo operador e pelo supervisor que autorizou).
export function htmlComprovanteSangria(ctx = {}) {
  const {
    lojaInfo, via, caixaNumero, operadorNome, autorizadoPorNome, valor, motivo, observacao,
    dinheiroAntes, dinheiroDepois, dataHora, tipo, reimpressao, mostraGaveta,
  } = comPadroes(ctx, {
    tipo: "sangria", lojaInfo: undefined, via: 1, caixaNumero: "", operadorNome: "", autorizadoPorNome: "", valor: 0, motivo: "",
    observacao: "", dinheiroAntes: 0, dinheiroDepois: 0, dataHora: new Date(), reimpressao: false,
    mostraGaveta: true, // o administrador vê; para os outros, o fechamento é às cegas
  });
  const quemFica = reimpressao ? "REIMPRESSÃO" : via === 2 ? `${via}ª VIA — FICA NO CAIXA` : `${via}ª VIA`;
  const suprimento = tipo === "suprimento";
  const nome = suprimento ? "SUPRIMENTO" : "SANGRIA";
  return documento(
    cabecalhoCupom(lojaInfo, `COMPROVANTE DE ${nome}`, quemFica),
    linhaValor("Data/Hora", esc(agoraFmt(dataHora))),
    caixaNumero ? linhaForte("Caixa", caixaNumero) : "",
    linhaValor("Operador", esc(operadorNome || "—")),
    autorizadoPorNome ? linhaValor("Autorizado por", esc(autorizadoPorNome)) : "",
    sep(),
    mostraGaveta ? linhaValor("Dinheiro antes", moeda(dinheiroAntes)) : "",
    destaqueTexto(nome, `${suprimento ? "+" : "–"} ${moeda(valor)}`, " valor"),
    mostraGaveta ? linhaValor("Fica na gaveta", moeda(dinheiroDepois), "b") : "",
    tituloSecao("MOTIVO"),
    `<div class="b">${esc(motivo || "—")}</div>`,
    observacao ? `<div class="sm">Observação: ${esc(observacao)}</div>` : "",
    linhaAssinatura("Assinatura (operador)"),
    linhaAssinatura("Assinatura (supervisor)"),
    rodapeCupom({ agradece: false }),
  );
}

/** Imprime as 2 vias do comprovante de sangria ou suprimento (1ª quem entregou/retirou, 2ª fica no caixa). */
export async function imprimirComprovanteSangria(ctx = {}) {
  const nome = ctx.tipo === "suprimento" ? "Suprimento" : "Sangria";
  const ok1 = await abrirCupomTermico(`${nome} · 1ª via`, htmlComprovanteSangria({ ...ctx, via: 1 }));
  setTimeout(() => abrirCupomTermico(`${nome} · 2ª via`, htmlComprovanteSangria({ ...ctx, via: 2 })), 400);
  return ok1;
}

// ════════════════════════════════════════════════════════════════════════
//  Relatório de Fechamento de Caixa (F12) — mockup do usuário, 05/12/2026.
//  Documento gerencial (NÃO é cupom fiscal) com 8 seções, no mesmo padrão
//  visual dos demais cupons. `relatorio` vem de montarRelatorioFechamento
//  (src/lib/relatorioFechamentoCaixa.js) — este arquivo só formata em HTML,
//  nenhuma conta é refeita aqui.
// ════════════════════════════════════════════════════════════════════════
function linhaSec(numero, titulo) {
  return tituloSecao(`${numero}. ${titulo.toUpperCase()}`);
}
function linhaQtdValor(label, qtd, valor, sinal = "") {
  return linhaValor(`${label}${qtd != null ? ` (${qtd})` : ""}`, `${sinal}${moeda(valor)}`);
}

/**
 * Relatório completo de Fechamento de Caixa — único documento (não "vias"), 3 linhas de
 * assinatura (operador/supervisor/tesouraria), igual ao mockup. `relatorio` é o retorno de
 * montarRelatorioFechamento; o resto são os metadados que a conta pura não carrega.
 */
const CEDULAS = [200, 100, 50, 20, 10, 5, 2];
const sinalDe = (n) => (n < 0 ? "-" : n > 0 ? "+" : "");
/** Diferença com sinal explícito: "-R$ 2,00" / "+R$ 1,00" / "R$ 0,00". */
const comSinal = (n) => `${sinalDe(n)}${moeda(Math.abs(n))}`;

/** Tabela do relatório; `recuo` é o da linha onde ela começa (as de dentro ficam 2 e 4 espaços além). */
function tabela(recuo, { cabecalho, corpo, rodape }) {
  const [a, b] = [" ".repeat(recuo + 2), " ".repeat(recuo + 4)];
  return `<table>\n${a}<thead>${cabecalho}</thead>\n${a}<tbody>\n${b}${corpo}\n${a}</tbody>\n${a}<tfoot>${rodape}</tfoot>\n${" ".repeat(recuo)}</table>`;
}

const celulas = (...valores) => valores.map((v) => `<td>${v}</td>`).join("");
const cabecas = (...nomes) => `<tr>${nomes.map((n) => `<th>${n}</th>`).join("")}</tr>`;

function secaoResumoVendas(rv, notas) {
  return [
    linhaSec(1, "Resumo de vendas"),
    linhaValor("Vendas finalizadas", rv.vendasFinalizadas),
    linhaValor("Ticket médio", moeda(rv.ticketMedio)),
    linhaValor("NFC-e emitidas", notas.emitidas),
    linhaValor("NFC-e em contingência", notas.contingencia),
    sep(),
    linhaValor("(+) Total em produtos", moeda(rv.totalProdutos)),
    linhaQtdValor("(-) Descontos manuais", rv.descontosManuais.qtd, rv.descontosManuais.valor),
    linhaQtdValor("(-) Cupons", rv.cupons.qtd, rv.cupons.valor),
    linhaQtdValor("(+) Acréscimos", rv.acrescimos.qtd, rv.acrescimos.valor),
    linhaValor("(+) Taxa de serviço", moeda(rv.taxaServico)),
    linhaValor("(=) TOTAL LÍQUIDO", moeda(rv.totalLiquido), "b"),
    sep(),
    linhaQtdValor("Itens cancelados", rv.itensCancelados.qtd, rv.itensCancelados.valor),
    linhaQtdValor("Vendas canceladas", rv.vendasCanceladas.qtd, rv.vendasCanceladas.valor),
    linhaQtdValor("Estornos de pagamento", rv.estornos.qtd, rv.estornos.valor),
  ];
}

function secaoVendasPorTipo(porTipo) {
  const total = arredHtml(porTipo.salao + porTipo.balcao + porTipo.retirada + porTipo.delivery + porTipo.naoClassificado);
  return [
    linhaSec(2, "Vendas por tipo"),
    linhaValor("Salão (mesas/comandas)", moeda(porTipo.salao)),
    linhaValor("Balcão", moeda(porTipo.balcao)),
    linhaValor("Retirada (pedido por link)", moeda(porTipo.retirada)),
    linhaValor("Delivery", moeda(porTipo.delivery)),
    porTipo.naoClassificado ? linhaValor("Não classificado", moeda(porTipo.naoClassificado)) : "",
    linhaValor("TOTAL", moeda(total), "b"),
  ];
}

function secaoMovimentoDinheiro(md) {
  const detalhe = md.detalhe.map(
    (m) => `<div class="row" style="font-size:9px"><span>${horaFmt(m.horaISO)} ${esc(m.tipo === "suprimento" ? "SUPRIM." : "SANGRIA")} ${esc(m.descricao)}</span><span>${moeda(m.valor)}</span></div>`,
  ).join("");
  return [
    linhaSec(3, "Movimento de dinheiro"),
    linhaValor("(+) Fundo de troco", moeda(md.fundoDeTroco)),
    linhaValor("(+) Vendas em dinheiro", moeda(md.vendasEmDinheiro)),
    linhaQtdValor("(+) Suprimentos", md.suprimentos.qtd, md.suprimentos.valor),
    linhaQtdValor("(-) Sangrias", md.sangrias.qtd, md.sangrias.valor),
    linhaValor("(=) ESPERADO NA GAVETA", moeda(md.esperadoNaGaveta), "b"),
    md.detalhe.length ? `<div class="sm" style="margin-top:3px">Detalhe:</div>${detalhe}` : "",
  ];
}

function secaoConferencia({ conferencia, totalEsperado, totalInformado, quebraCaixa, esperadoNaoConferido = 0 }) {
  const linhas = conferencia.map((c) => (c.informada === false
    ? `<tr>${celulas(esc(c.forma), moeda(c.esperado), "não inf.", "—")}</tr>`
    : `<tr>${celulas(esc(c.forma), moeda(c.esperado), moeda(c.informado), comSinal(c.diferenca))}</tr>`));
  const semContagem = conferencia.filter((c) => c.informada === false);
  return [
    linhaSec(4, "Conferência por finalizadora"),
    tabela(4, {
      cabecalho: cabecas("Finaliz.", "Sistema", "Inform.", "Dif."),
      corpo: linhas.join(""),
      rodape: `<tr>${celulas("TOTAL", moeda(totalEsperado), moeda(totalInformado), comSinal(quebraCaixa))}</tr>`,
    }),
    '<div class="sm ">Sistema = esperado pelo PDV (dinheiro já com fundo, suprimentos e sangrias). Informado = contado pelo operador às cegas.</div>',
    ...(semContagem.length
      ? [`<div class="sm ">Sem contagem (opcional): ${semContagem.map((c) => esc(c.forma)).join(", ")}. Esperado ${moeda(esperadoNaoConferido)} fora do total e da quebra.</div>`]
      : []),
  ];
}

function secaoResultado({ conferencia, totalEsperado, totalInformado, quebraCaixa, avisosCompensacao }) {
  const veredito = quebraCaixa < 0 ? "(FALTA)" : quebraCaixa > 0 ? "(SOBRA)" : "(CONFERE)";
  const dinheiro = conferencia.find((c) => /dinheiro/i.test(c.forma));
  const atencao = avisosCompensacao.length || Math.abs(quebraCaixa) > 0.004
    ? bloco(6, 4,
      '<div class="sm b">Atenção tesouraria:</div>',
      avisosCompensacao.map((a) => `<div class="aviso">* ${esc(a)}</div>`).join(""),
      avisosCompensacao.length ? `<div class="aviso">* Diferença real a apurar: dinheiro ${moeda(dinheiro?.diferenca ?? quebraCaixa)}.</div>` : "")
    : "";
  return [
    linhaSec(5, "Resultado do caixa"),
    linhaValor("Total esperado", moeda(totalEsperado)),
    linhaValor("Total informado", moeda(totalInformado)),
    destaqueTexto("QUEBRA DE CAIXA", comSinal(quebraCaixa), " valor"),
    `<div class="c b">${veredito}</div>`,
    atencao,
  ];
}

function secaoContagem(contagem) {
  if (!contagem) {
    return [linhaSec(6, "Contagem do dinheiro") + '<div class="sm ">Contagem detalhada não informada — total digitado direto.</div>'];
  }
  const linhas = CEDULAS.map((c) => `<tr>${celulas(`R$ ${c}`, contagem[c], moeda(contagem[c] * c))}</tr>`).join("");
  const totalContado = CEDULAS.reduce((s, c) => s + contagem[c] * c, 0) + contagem.moedas;
  return [bloco(6, 4,
    linhaSec(6, "Contagem do dinheiro"),
    tabela(6, {
      cabecalho: cabecas("Cédula", "Qtd", "Total"),
      corpo: `${linhas}\n          <tr>${celulas("Moedas", "-", moeda(contagem.moedas))}</tr>`,
      rodape: `<tr>${celulas("TOTAL", "", moeda(totalContado))}</tr>`,
    }))];
}

function secaoRepasses(repasses) {
  const porSupervisor = Object.entries(repasses.porSupervisor).map(
    ([nome, d]) => linhaValor(`Descontos acima do limite autorizados por ${nome}`, `${d.qtd} / ${moeda(d.valor)}`),
  ).join("");
  return [
    linhaSec(7, "Repasses e controles"),
    linhaValor("Taxa de serviço a repassar", moeda(repasses.taxaServico)),
    porSupervisor || linhaValor("Descontos acima do limite", "0"),
    linhaValor("Cancelamentos c/ supervisor", repasses.cancelamentosComSupervisor),
    linhaValor("Reimpressões de pré-conta", repasses.reimpressoesPreConta),
  ];
}

function secaoTesouraria(dinheiroInformado, codigoConferencia) {
  return [
    linhaSec(8, "Tesouraria"),
    linhaForte("Status", "PENDENTE DE CONFERÊNCIA"),
    linhaValor("Dinheiro a entregar", moeda(dinheiroInformado)),
    linhaValor("Próximo fundo de troco", "[definir]"),
    codigoConferencia ? linhaForte("Código p/ conferência", codigoConferencia) : "",
  ];
}

export function htmlRelatorioFechamentoCaixa(relatorio, meta = {}) {
  // Sem supervisor (parâmetro "Exigir PIN" desmarcado, migration 357) a fita mostra quem fechou o caixa.
  const { lojaInfo, caixaNumero, operadorNome, supervisorNome, semSupervisor, fechadoPorNome, abertoEmISO, fechadoEmISO, impressoEmISO, codigoConferencia } = comPadroes(meta, {
    lojaInfo: undefined, caixaNumero: "", operadorNome: "", supervisorNome: "", semSupervisor: false, fechadoPorNome: "", abertoEmISO: null,
    fechadoEmISO: new Date().toISOString(), impressoEmISO: null, codigoConferencia: "",
  });
  const { resumoVendas, porTipo, movimentoDinheiro, conferencia, totalEsperado, totalInformado, quebraCaixa, esperadoNaoConferido,
    avisosCompensacao, contagemDinheiro, repasses, notasFiscaisResumo } = relatorio;
  const tempoDeCaixa = abertoEmISO && fechadoEmISO ? tempoEntre(abertoEmISO, fechadoEmISO) : "—";
  const dinheiroInformado = conferencia.find((c) => /dinheiro/i.test(c.forma))?.informado ?? 0;

  return documento(
    cabecalhoCupom(lojaInfo, "FECHAMENTO DE CAIXA", ["Conferência cega", "Relatório gerencial · não é documento fiscal"]),
    codigoConferencia ? linhaForte("Fechamento nº", codigoConferencia) : "",
    caixaNumero ? linhaValor("Caixa / Terminal", esc(caixaNumero)) : "",
    linhaValor("Operador", esc(operadorNome || "—")),
    semSupervisor ? linhaValor("Fechado por", esc(fechadoPorNome || operadorNome || "—")) : linhaValor("Supervisor", esc(supervisorNome || "—")),
    linhaValor("Abertura", abertoEmISO ? esc(dataHoraFmt(abertoEmISO)) : "—"),
    linhaValor("Fechamento", esc(dataHoraFmt(fechadoEmISO))),
    linhaValor("Tempo de caixa", esc(tempoDeCaixa)),
    ...comEspaco(
      secaoResumoVendas(resumoVendas, notasFiscaisResumo),
      secaoVendasPorTipo(porTipo),
      secaoMovimentoDinheiro(movimentoDinheiro),
      secaoConferencia({ conferencia, totalEsperado, totalInformado, quebraCaixa, esperadoNaoConferido }),
      secaoResultado({ conferencia, totalEsperado, totalInformado, quebraCaixa, avisosCompensacao }),
      secaoContagem(contagemDinheiro),
      secaoRepasses(repasses),
      secaoTesouraria(dinheiroInformado, codigoConferencia),
    ),
    BRANCA,
    linhaAssinatura(`Operador: ${operadorNome || ""}`),
    semSupervisor ? linhaAssinatura(`Fechado por: ${fechadoPorNome || operadorNome || ""}`) : linhaAssinatura(`Supervisor: ${supervisorNome || ""}`),
    linhaAssinatura("Tesouraria (nome e data)"),
    sep(),
    `<div class="c sm">Impresso em ${esc(dataHoraFmt(impressoEmISO || new Date()))} · 1ª via</div>`,
    '<div class="c sm">Valores não podem ser alterados no PDV</div>',
    rodapeCupom({ agradece: false }),
  );
}

function arredHtml(v) { return Math.round((Number(v) || 0) * 100) / 100; }
function tempoEntre(isoInicio, isoFim) {
  const ms = new Date(isoFim).getTime() - new Date(isoInicio).getTime();
  if (!Number.isFinite(ms) || ms < 0) return "—";
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  return `${h}h${String(m).padStart(2, "0")}`;
}

/** Monta o documento completo (HTML + CSS próprio) pra preview no modal ou impressão direta. */
export function montarHtmlRelatorioFechamento(relatorio, meta = {}) {
  return montarHtmlCupomTermico("Fechamento de Caixa", htmlRelatorioFechamentoCaixa(relatorio, meta));
}

/** Imprime o relatório de fechamento (1 via, 3 assinaturas) — chamado pelo modal de prévia. */
export async function imprimirRelatorioFechamento(relatorio, meta = {}) {
  return abrirCupomTermico("Fechamento de caixa", htmlRelatorioFechamentoCaixa(relatorio, meta));
}

const atendimentoDa = (conta) => {
  if (conta?.externo) return "Delivery / Retirada";
  return /balc/i.test(conta?.mesa || "") ? "Balcão" : "Salão";
};

/** Mesa, comanda, número do pedido, cliente e abertura da conta, como os cupons esperam. */
function dadosDoAtendimento(conta, pedidos) {
  const [primeiro] = pedidos;
  const comanda = (conta?.comandas || []).filter(Boolean).join(", ") || primeiro?.command || "";
  const pedidoNumero = primeiro?.id ? numeroPedidoDigitos(primeiro) : (comanda || "").replace(/\D/g, "").slice(-6);
  const mesa = conta?.mesa || "";
  const cliente = conta?.cliente || "";
  const telefone = conta?.telefone || "";
  const aberturaISO = conta?.aberturaISO || primeiro?.createdAtISO || null;
  return { mesa, comanda, pedidoNumero, atendimento: atendimentoDa(conta), cliente, telefone, aberturaISO };
}

/** Quem opera o caixa e qual caixa está aberto (só os 6 últimos caracteres do id). */
function dadosDoCaixa(currentUser, caixaAberto) {
  const operador = currentUser?.name || "";
  const caixaId = caixaAberto?.id ? String(caixaAberto.id).slice(-6) : "";
  return { operador, caixaId, pdvId: "PDV-CAIXA" };
}

/** Transforma a conta aberta do PDV no contexto dos cupons (dados do atendimento, do caixa e os valores). */
function montarCtxConta(entrada = {}) {
  const {
    lojaInfo, conta, pedidos = [], products = [], categories = [], setores = [], currentUser, caixaAberto,
    financeiros = {}, pessoas = 0, observacaoGeral = "", garcom = "", cpfCliente = "", parcial = null,
  } = entrada;
  const itens = unirItensDosPedidos(pedidos);
  // `parcial` = o que já foi pago: sem ele a pré-conta não mostra o "JÁ PAGO".
  return {
    lojaInfo,
    ...dadosDoAtendimento(conta, pedidos),
    cpfCliente,
    ...dadosDoCaixa(currentUser, caixaAberto),
    garcom,
    itens,
    products, categories, setores, pessoas, observacaoGeral, parcial,
    ...financeiros,
  };
}

// Pausa entre um cupom de setor e o seguinte; sem ela o navegador bloqueia as janelas abertas em sequência.
const PAUSA_ENTRE_SETORES_MS = 350;

/** Imprime um cupom por setor de cozinha (finalidade produção). Devolve quantos cupons mandou. */
export async function imprimirPedidosProducaoPorSetor(ctx = {}) {
  const { itens = [], products = [], setores = [], categories = [] } = ctx;
  const grupos = agruparItensPorSetor(itens, products, setores, categories);
  if (grupos.length === 0) {
    // Nenhum item tem setor: sai um cupom único da cozinha, sem itens.
    const impresso = await abrirCupomTermico("Cozinha", htmlPedidoProducao({ ...ctx, setor: "Cozinha", itens: [] }));
    return impresso ? 1 : 0;
  }
  grupos.forEach((grupo, i) => {
    setTimeout(() => imprimirCupomDoSetor(ctx, grupo, setores), i * PAUSA_ENTRE_SETORES_MS);
  });
  return grupos.length;
}

/** Cupom de um setor, mandando para a impressora cadastrada nele (se houver). */
function imprimirCupomDoSetor(ctx, grupo, setores) {
  const impressoraNome = setores.find((s) => (s.nome || s.name) === grupo.setor)?.impressoraNome || "";
  return abrirCupomTermico(
    `${grupo.setor} · Pedido #${ctx.pedidoNumero || ""}`,
    htmlPedidoProducao({ ...ctx, setor: grupo.setor, impressoraNome, itens: grupo.itens }),
  );
}

/** Manda para a impressora o cupom de uma fila de produção já pronta (monitor de impressão e auto-impressão). */
function imprimirFilaProducao(fila, ctx = {}) {
  const dados = contextoDaFilaDeProducao(fila, ctx);
  return abrirCupomTermico(`${dados.setor} · Pedido Nº ${dados.pedidoNumero}`, htmlPedidoProducao(dados));
}

/** Dados do cupom de produção a partir de um item da fila; o que a fila não traz recebe o padrão do cupom. */
function contextoDaFilaDeProducao(fila, ctx) {
  const setor = fila.setorNome || "Cozinha";
  const pedidoNumero = fila.pedidoNumero || fila.pedidoId || "";
  const entradaISO = fila.criadoEmISO || null;
  const observacaoGeral = ctx.observacaoGeral || "";
  return {
    lojaInfo: ctx.lojaInfo,
    setor,
    pedidoNumero,
    itens: fila.itens || [],
    atendimento: fila.atendimento || "Salão",
    mesa: fila.mesa || "",
    comanda: fila.comanda || "",
    garcom: fila.garcom || "",
    impressoraNome: fila.impressoraNome || "",
    entradaISO,
    observacaoGeral,
  };
}

export {
  dadosLojaCupom,
  linhasModificadores,
  setorDoItemCupom,
  agruparItensPorSetor,
  montarCtxConta,
  imprimirFilaProducao,
  htmlCupomClienteSimplificado,
  htmlComprovanteCompletoPagamento,
  htmlPedidoProducao,
  htmlConferenciaMesa,
  htmlPreConta,
  htmlComprovanteEntregaRetirada,
};

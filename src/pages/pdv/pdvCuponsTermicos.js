/**
 * Cupons térmicos Pedido Prime — impressoras de automação comercial (80mm).
 *
 * Modelos (documento NÃO fiscal):
 *  1. Cupom simplificado do cliente
 *  2. Comprovante completo de pagamento
 *  3. Pedido para produção (cozinha) — um cupom por setor
 *  4. Conferência de mesa / comanda
 *  5. Pré-conta
 *  6. Comprovante de entrega / retirada
 *  7. Comprovante de convênio (venda a prazo p/ empresa, 2 vias com assinatura)
 *
 * Fonte única dos layouts do PDV. A Central de Ajuda descreve estes modelos
 * na seção "Cupons térmicos" (pdvDocumentacao.js).
 */

import { cotaPorPessoa, formatCurrency, itemPorPeso, rotuloQuantidade } from "./pdvHelpers";
import { numeroPedidoDigitos, rotuloMesa, comandaVisivel } from "../../lib/numeroPedido";
import { imprimirViaAcbr } from "../../lib/fiscal/acbrEscPos";
import { rotuloFracao } from "../../lib/contaParcial";

const MARCA = "PEDIDO PRIME";
const SITE = "pedidoprime.com.br";

function esc(v) {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function moeda(v) {
  return formatCurrency(Number(v) || 0);
}

function agoraFmt(d = new Date()) {
  return d.toLocaleString("pt-BR");
}

function horaFmt(iso) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "—";
  }
}

function dataHoraFmt(iso) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("pt-BR");
  } catch {
    return "—";
  }
}

function sep() {
  return `<div class="sep"></div>`;
}

/** Dados de cabeçalho da loja + marca Pedido Prime. */
export function dadosLojaCupom(lojaInfo = {}) {
  const nome = (lojaInfo.nome || "Estabelecimento").toUpperCase();
  const doc = lojaInfo.documento
    ? (String(lojaInfo.documento).replace(/\D/g, "").length === 11
      ? `CPF: ${lojaInfo.documento}`
      : `CNPJ: ${lojaInfo.documento}`)
    : "";
  const endereco = lojaInfo.endereco || lojaInfo.configExterno?.endereco || "";
  const telefone = lojaInfo.telefone || lojaInfo.configExterno?.telefone || "";
  return { marca: MARCA, nome, doc, endereco, telefone, site: SITE, logoUrl: lojaInfo.logoUrl || "" };
}

/** Cabeçalho padrão dos cupons: a loja em primeiro plano (a marca do sistema fica no rodapé). */
function cabecalhoCupom(lojaInfo, titulo, subtitulos = []) {
  const L = dadosLojaCupom(lojaInfo);
  return `
    <div class="c b big loja">${esc(L.nome)}</div>
    ${[L.endereco, L.telefone, L.doc].filter(Boolean).map((t) => `<div class="c sm">${esc(t)}</div>`).join("")}
    ${sep()}
    <div class="c b titulo">${esc(titulo)}</div>
    ${[].concat(subtitulos).filter(Boolean).map((t) => `<div class="c sm">${esc(t)}</div>`).join("")}
    ${sep()}
  `;
}

/** `agradece: false` nos documentos internos (sangria, fechamento). */
function rodapeCupom({ agradece = true } = {}) {
  return `
    ${sep()}
    ${agradece ? '<div class="c b">Obrigado pela preferência!</div>' : ""}
    <div class="c sm">Sistema ${esc(MARCA)} · ${esc(SITE)}</div>
  `;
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
  return destaqueTexto(rotulo, moeda(valor));
}

function destaqueTexto(rotulo, texto) {
  return `<div class="destaque"><div class="row b big"><span>${esc(rotulo)}</span><span>${esc(texto)}</span></div></div>`;
}

/** Espaço pra assinar, com a linha e a legenda embaixo (sai igual no papel e na tela). */
function linhaAssinatura(rotulo) {
  return `<div class="assin"><div class="esp">&nbsp;</div><div class="c">______________________________________</div><div class="c sm">${esc(rotulo)}</div></div>`;
}

/** Modificadores legíveis para cupom (+ extra / − remoção / obs). */
export function linhasModificadores(item = {}) {
  const out = [];
  (item.extraIngredients || []).forEach((x) => out.push(`+ ${x}`));
  (item.removedIngredients || []).forEach((x) => out.push(`- Sem ${x}`));
  (item.selectedIngredients || [])
    .filter((x) => x && !String(x).startsWith("Sem "))
    .forEach((x) => {
      if (!(item.extraIngredients || []).includes(x)) out.push(`· ${x}`);
    });
  if (item.observation) out.push(`Obs: ${item.observation}`);
  return out;
}

function modsHtml(item, { grande = false } = {}) {
  const linhas = linhasModificadores(item);
  if (!linhas.length) return "";
  const cls = grande ? "mod big-mod b" : "mod";
  return linhas.map((l) => `<div class="${cls}" data-ind="3">${esc(l)}</div>`).join("");
}

/**
 * Resolve o setor de produção do item.
 * Prioridade: produto.setorId → categoria.setorId → heurística de nome.
 * `categories` opcional (migration 077) habilita o fallback por categoria.
 */
export function setorDoItemCupom(item, products = [], setores = [], categories = []) {
  const nomePorId = {};
  setores.forEach((s) => {
    if (s?.id != null) nomePorId[s.id] = s.nome || s.name || `Setor ${s.id}`;
  });
  const prod = products.find((p) =>
    (item?.productId != null && String(p.id) === String(item.productId))
    || (item?.name && p.name === item.name),
  );
  const sidProduto = item?.setorId ?? prod?.setorId ?? null;
  if (sidProduto != null && nomePorId[sidProduto]) return nomePorId[sidProduto];

  if (categories.length) {
    const catId = prod?.categoriaId ?? item?.categoriaId ?? null;
    const catNome = prod?.category || prod?.categoria || item?.category || "";
    const cat = categories.find((c) =>
      (catId != null && String(c.id) === String(catId))
      || (catNome && c.nome === catNome),
    );
    if (cat?.setorId != null && nomePorId[cat.setorId]) return nomePorId[cat.setorId];
  }

  const cat = prod?.category || prod?.categoria || "";
  if (/bebida|drink|suco|refri|bar/i.test(cat) || /bebida|drink|suco|refri/i.test(item?.name || "")) return "Bar";
  if (/sobremesa|doce|bolo|sweet/i.test(cat) || /sobremesa|doce|bolo/i.test(item?.name || "")) return "Sobremesa";
  return "Cozinha";
}

/** Agrupa itens planos por nome de setor, na ordem de cadastro dos setores. */
export function agruparItensPorSetor(itens = [], products = [], setores = [], categories = []) {
  const ordem = setores.filter((s) => s.ativo !== false).map((s) => s.nome || s.name).filter(Boolean);
  const grupos = new Map();
  itens.forEach((it) => {
    const setor = setorDoItemCupom(it, products, setores, categories);
    if (!grupos.has(setor)) grupos.set(setor, []);
    grupos.get(setor).push(it);
  });
  const nomes = [
    ...ordem.filter((n) => grupos.has(n)),
    ...[...grupos.keys()].filter((n) => !ordem.includes(n)),
  ];
  return nomes.map((nome) => ({ setor: nome, itens: grupos.get(nome) || [] }));
}

function achatarItens(pedidos = []) {
  const out = [];
  pedidos.forEach((o) => {
    (o.items || []).forEach((it, idx) => {
      out.push({
        ...it,
        _pedidoId: o.id,
        _hora: o.createdAtISO || o.updatedAtISO || null,
        _comanda: o.command || "",
        // Nome de quem abriu a comanda (mockup da pré-conta, 04/12/2026): dado real
        // (o.customer), nunca inventado — sem ele, mostra "Sem identificação".
        _cliente: o.customer || "",
        _idx: idx,
      });
    });
  });
  return out;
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
    subtotal: g.itens.reduce((s, it) => s + (Number(it.price) || 0) * (Number(it.quantity) || 0), 0),
  }));
  const subtotalCompartilhados = compartilhados.reduce((s, it) => s + (Number(it.price) || 0) * (Number(it.quantity) || 0), 0);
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

const CSS_TERMICO = `
*{margin:0;padding:0;box-sizing:border-box}
@page{size:80mm auto;margin:0}
body{font-family:'Inter', system-ui, -apple-system, 'Segoe UI', Arial, sans-serif;font-size:12px;width:80mm;padding:3.5mm 4mm;color:#000;line-height:1.25;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.c{text-align:center}.b{font-weight:700}.big{font-size:14px}
.sm{font-size:10px}
.sep{border-top:1px dashed #000;margin:5px 0}
.row{display:flex;justify-content:space-between;gap:6px;margin:2px 0;align-items:flex-start}
.row>span:first-child{flex-shrink:0;max-width:74%;overflow-wrap:anywhere}
.row>span:first-child:has(+span:empty){max-width:100%}
.row>span:last-child{min-width:0;margin-left:auto;text-align:right;overflow-wrap:break-word}
.item{margin:5px 0}
.mod{padding-left:12px;font-size:11px}
.big-mod{padding-left:12px;font-size:13px;font-weight:700}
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
.pc .assin .esp{height:16px}
.pc table{width:100%;border-collapse:collapse;font-size:10px;margin:3px 0}
.pc th,.pc td{text-align:right;padding:1px 2px}
.pc th:first-child,.pc td:first-child{text-align:left}
.pc thead tr{border-bottom:1.5px solid #000}
.pc tfoot tr{border-top:1px solid #000;font-weight:700}
`;

/**
 * Documento HTML completo do cupom térmico, "puro" (sem o script de auto-print nem diálogo
 * nenhum) — usado tanto pra escrever na janela do navegador quanto para o QZ Tray imprimir direto
 * numa impressora pelo nome, sem passar pela janela.
 */
export function montarHtmlCupomTermico(tituloDoc, corpoHtml) {
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>${esc(tituloDoc)}</title><style>${CSS_TERMICO}</style></head><body>${corpoHtml}</body></html>`;
}

/** Escreve o cupom térmico numa janela JÁ ABERTA (abrirJanelaDeImpressao) e dispara o print. */
export function escreverCupomTermico(janela, tituloDoc, corpoHtml) {
  if (!janela) return false;
  try {
    janela.document.open();
    // Mesmo documento da prévia, só com o disparo da impressão no fim.
    const script = "<script>window.onload=function(){window.print();setTimeout(function(){window.close()},400);}</scr" + "ipt>";
    janela.document.write(montarHtmlCupomTermico(tituloDoc, corpoHtml).replace("</body></html>", () => `${script}</body></html>`));
    janela.document.close();
    return true;
  } catch { return false; } // janela fechada pelo usuário antes de a venda terminar
}

/**
 * Imprime um cupom de 80mm — pedido do usuário, 06/12/2026: toda impressão de 80mm passa a ir
 * pro emulador de impressora não fiscal do ACBrMonitor (via QZ Tray, ver acbrEscPos.js), em vez
 * de abrir direto uma janela do navegador. Sem QZ Tray instalado/aberto (ou sem o ACBrMonitor
 * rodando nele), não tem como alcançar o ACBrMonitor — a janela do navegador continua como
 * último recurso, exatamente como antes, pra nunca travar a venda por causa da impressora.
 */
export async function abrirCupomTermico(tituloDoc, corpoHtml, { destino = "" } = {}) {
  const viaAcbr = await imprimirViaAcbr(corpoHtml, { destino }).catch((e) => ({ ok: false, erro: e?.message }));
  if (viaAcbr.ok) return true;
  const j = window.open("", "_blank", "width=420,height=720");
  return escreverCupomTermico(j, tituloDoc, corpoHtml);
}

/** Linha de item: "2x Burger ........ R$ 77,80"; o preço unitário só quando ajuda. */
function linhaItem(it, { hora = null } = {}) {
  const qtd = Number(it.quantity) || 0;
  const unit = Number(it.price) || 0;
  const unitario = itemPorPeso(it) ? `${moeda(unit)}/KG` : (qtd > 1 ? `${moeda(unit)} cada` : "");
  const detalhe = [hora, unitario].filter(Boolean).join(" · ");
  return `<div class="item">
    <div class="row"><span>${esc(rotuloQuantidade(it))} ${esc(it.name)}</span><span class="b">${moeda(unit * qtd)}</span></div>
    ${detalhe ? `<div class="sm ind" data-ind="3">${esc(detalhe)}</div>` : ""}
    ${modsHtml(it)}
  </div>`;
}

function listaItens(itens, { comHora = false, vazio = "Sem itens" } = {}) {
  return `
    <div class="row sm b"><span>ITEM</span><span>VALOR</span></div>
    ${itens.map((it) => linhaItem(it, comHora ? { hora: horaFmt(it._hora) } : {})).join("") || `<div class="c sm">${esc(vazio)}</div>`}
  `;
}

/** "04/12 19:42" — data curta para caber numa linha do cupom. */
function dataCurtaFmt(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).replace(",", "");
}

function blocoFinanceiro({
  subtotal = 0,
  desconto = 0,
  cupomCodigo = "",
  acrescimo = 0,
  taxaServico = 0,
  taxaEntrega = 0,
  total = 0,
  labelTotal = "TOTAL",
} = {}) {
  const rotuloDesc = cupomCodigo
    ? `Desconto (cupom ${String(cupomCodigo).toUpperCase()})`
    : "Desconto";
  return `
    ${sep()}
    ${linhaValor("Subtotal", moeda(subtotal))}
    ${desconto > 0 ? linhaValor(rotuloDesc, `-${moeda(desconto)}`) : ""}
    ${acrescimo > 0 ? linhaValor("Acréscimo", moeda(acrescimo)) : ""}
    ${taxaServico > 0 ? linhaValor("Taxa de serviço", moeda(taxaServico)) : ""}
    ${taxaEntrega > 0 ? linhaValor("Taxa de entrega", moeda(taxaEntrega)) : ""}
    ${destaqueValor(labelTotal, total)}
  `;
}

/**
 * Cada pagamento com hora, forma, quem/que parte pagou e os produtos pagos.
 * `semItem`: o que dizer quando o pagamento não tem produto.
 */
function linhasPagamentosDetalhados(pagamentos = [], semItem = "") {
  const quantidade = (q, porPeso) => (porPeso ? `${rotuloFracao(q)} kg` : `${rotuloFracao(q)}x`);
  return pagamentos.map((p) => `
      <div class="row b"><span>${esc([p.criadoEm ? horaFmt(p.criadoEm) : "", p.forma, p.pagador].filter(Boolean).join(" · "))}</span><span>${moeda(p.valor)}</span></div>
      ${(p.itens || []).map((i) => `<div class="row sm ind" data-ind="2"><span>${esc(quantidade(i.qtd, i.porPeso))} ${esc(i.nome)}</span><span>${moeda(i.valor)}</span></div>`).join("") || (semItem ? `<div class="sm ind" data-ind="2">${esc(semItem)}</div>` : "")}
    `).join("");
}

/** Só vale a pena detalhar quando algum pagamento diz o produto ou quem pagou. */
function temDetalhePagamento(pagamentos = []) {
  return pagamentos.some((p) => p.itens?.length || p.pagador);
}

// ─── 1. Cupom simplificado do cliente ─────────────────────────────
export function htmlCupomClienteSimplificado(ctx = {}) {
  const {
    lojaInfo,
    pedidoNumero = "",
    atendimento = "Balcão",
    mesa = "",
    cliente = "",
    itens = [],
    subtotal = 0,
    desconto = 0,
    cupomCodigo = "",
    total = 0,
    formaPagamento = "",
    dataHora = new Date(),
  } = ctx;
  return cupom(`
    ${cabecalhoCupom(lojaInfo, "CUPOM DO CLIENTE", "Comprovante não fiscal")}
    <div class="row mesa b big"><span>Pedido</span><span>Nº ${esc(pedidoNumero || "—")}</span></div>
    ${mesa ? `<div class="row"><span>Mesa</span><span class="b">${esc(mesa)}</span></div>` : ""}
    ${linhaValor("Atendimento", esc(atendimento))}
    ${linhaValor("Data/Hora", esc(agoraFmt(dataHora)))}
    ${linhaValor("Cliente", esc(cliente || "—"))}
    ${sep()}
    ${listaItens(itens)}
    ${blocoFinanceiro({ subtotal, desconto, cupomCodigo, total, labelTotal: "TOTAL" })}
    ${formaPagamento ? `<div class="row"><span>Pagamento</span><span class="b">${esc(formaPagamento)}</span></div>` : ""}
    ${rodapeCupom()}
  `);
}

// ─── 2. Comprovante completo de pagamento ─────────────────────────
export function htmlComprovanteCompletoPagamento(ctx = {}) {
  const {
    lojaInfo,
    mesa = "",
    comanda = "",
    aberturaISO = null,
    fechamentoISO = null,
    cliente = "",
    telefone = "",
    garcom = "",
    operador = "",
    itens = [],
    subtotal = 0,
    desconto = 0,
    cupomCodigo = "",
    acrescimo = 0,
    taxaServico = 0,
    taxaEntrega = 0,
    total = 0,
    pagamentos = [],
    troco = 0,
    pendente = 0,
    pagamentoId = "",
    pdvId = "PDV-01",
    caixaId = "",
    autorizacao = "",
    nsu = "",
    parcelas = 1,
  } = ctx;
  const recebido = (pagamentos || []).reduce((s, p) => s + (Number(p.valor) || 0), 0);
  const lista = pagamentos || [];
  const linhasPag = temDetalhePagamento(lista)
    ? linhasPagamentosDetalhados(lista, lista.some((p) => p.itens?.length) ? "Pagamento por valor" : "")
    : lista.map((p) => `<div class="row"><span>${esc(p.forma)}</span><span>${moeda(p.valor)}</span></div>`).join("");
  return cupom(`
    ${cabecalhoCupom(lojaInfo, "COMPROVANTE COMPLETO DE PAGAMENTO", "Documento não fiscal")}
    <div class="row mesa b big"><span>${esc(rotuloMesa(mesa) || "—")}</span><span>${comandaVisivel(comanda) ? `Comanda ${esc(comandaVisivel(comanda))}` : ""}</span></div>
    ${linhaValor("Abertura", esc(dataHoraFmt(aberturaISO)))}
    ${linhaValor("Fechamento", esc(dataHoraFmt(fechamentoISO || new Date().toISOString())))}
    ${linhaValor("Cliente", esc(cliente || "—"))}
    ${telefone ? linhaValor("Telefone", esc(telefone)) : ""}
    ${garcom ? linhaValor("Garçom", esc(garcom)) : ""}
    ${linhaValor("Operador", esc(operador || "—"))}
    ${sep()}
    ${listaItens(itens)}
    ${blocoFinanceiro({
      subtotal,
      desconto,
      cupomCodigo,
      acrescimo,
      taxaServico,
      taxaEntrega,
      total,
      labelTotal: "TOTAL DA CONTA",
    })}
    ${tituloSecao("PAGAMENTOS")}
    ${linhasPag || '<div class="c sm">—</div>'}
    ${linhaValor("Total recebido", moeda(recebido), "b")}
    ${troco > 0 ? linhaValor("Troco", moeda(troco), "b") : ""}
    ${pendente > 0.009 ? linhaValor("Saldo pendente", moeda(pendente), "b") : ""}
    ${tituloSecao("CONTROLE INTERNO")}
    ${linhaValor("Pagamento", esc(pagamentoId || "—"), "sm")}
    ${linhaValor("PDV", esc(pdvId), "sm")}
    ${linhaValor("Caixa", esc(caixaId || "—"), "sm")}
    ${autorizacao ? linhaValor("Autorização", esc(autorizacao), "sm") : ""}
    ${nsu ? linhaValor("NSU", esc(nsu), "sm") : ""}
    ${linhaValor("Parcelas", esc(parcelas), "sm")}
    ${rodapeCupom()}
  `);
}

// ─── 3. Pedido para produção (cozinha / setor) ────────────────────
export function htmlPedidoProducao(ctx = {}) {
  const {
    lojaInfo,
    setor = "Cozinha",
    impressoraNome = "",
    pedidoNumero = "",
    mesa = "",
    comanda = "",
    atendimento = "Salão",
    garcom = "",
    entradaISO = null,
    prioridade = false,
    itens = [],
    observacaoGeral = "",
  } = ctx;
  const qtdTotal = itens.reduce((s, it) => s + (itemPorPeso(it) ? 1 : (Number(it.quantity) || 0)), 0);
  const ehDelivery = /externo|entreg|retir|delivery/i.test(`${mesa} ${atendimento}`);
  const rotuloLocal = ehDelivery ? "Entrega / Retirada" : "Mesa";
  const linhas = itens.map((it) => `
    <div class="item">
      <div class="big b">${esc(rotuloQuantidade(it))} ${esc(it.name)}</div>
      ${modsHtml(it, { grande: true })}
    </div>
  `).join("");
  return cupom(`
    <div class="c sm">${esc(dadosLojaCupom(lojaInfo).nome)}</div>
    <div class="c b big loja">${esc(String(setor).toUpperCase())}</div>
    <div class="c sm">Pedido para produção</div>
    ${impressoraNome ? `<div class="c sm">Impressora: ${esc(impressoraNome)}</div>` : ""}
    ${destaqueTexto(rotuloLocal.toUpperCase(), mesa || "—")}
    <div class="row mesa b big"><span>Pedido</span><span>Nº ${esc(pedidoNumero || "—")}</span></div>
    ${comandaVisivel(comanda) ? `<div class="row"><span>Comanda Nº</span><span class="b">${esc(comandaVisivel(comanda))}</span></div>` : ""}
    ${linhaValor("Atendimento", esc(atendimento))}
    ${garcom ? `<div class="row"><span>Garçom / Entrega</span><span class="b">${esc(garcom)}</span></div>` : ""}
    ${linhaValor("Entrada", esc(dataHoraFmt(entradaISO)))}
    ${linhaValor("Impressão", esc(agoraFmt()))}
    ${tituloSecao("PRODUTOS DO SETOR")}
    ${linhas || '<div class="c sm">Sem itens neste setor</div>'}
    ${observacaoGeral ? `${tituloSecao("OBSERVAÇÃO")}<div class="b">${esc(observacaoGeral)}</div>` : ""}
    ${sep()}
    ${linhaValor("Itens do setor", esc(qtdTotal), "b")}
    ${linhaValor("Prioritário", prioridade ? "SIM" : "NÃO", "b")}
    ${sep()}
    <div class="c sm b">Quando pronto:</div>
    <div class="c sm b">conferir ${esc(rotuloLocal.toLowerCase())} e chamar o garçom</div>
    <div class="c sm">${esc(MARCA)} · Produção</div>
  `);
}

// ─── 4. Conferência de mesa / comanda ─────────────────────────────
export function htmlConferenciaMesa(ctx = {}) {
  const {
    lojaInfo,
    mesa = "",
    comanda = "",
    cliente = "",
    itens = [],
    subtotal = 0,
    descontoProvisorio = 0,
    taxaEstimada = 0,
    totalEstimado = 0,
  } = ctx;
  const qtd = itens.reduce((s, it) => s + (itemPorPeso(it) ? 1 : (Number(it.quantity) || 0)), 0);
  return cupom(`
    ${cabecalhoCupom(lojaInfo, "CONFERÊNCIA DE MESA / COMANDA", "Conta ainda em aberto")}
    <div class="row mesa b big"><span>${esc(rotuloMesa(mesa) || "—")}</span><span>${comandaVisivel(comanda) ? `Comanda ${esc(comandaVisivel(comanda))}` : ""}</span></div>
    ${linhaValor("Cliente", esc(cliente || "—"))}
    ${linhaValor("Impressão", esc(agoraFmt()))}
    ${sep()}
    ${listaItens(itens, { comHora: true })}
    ${sep()}
    ${linhaValor("Qtd. itens", esc(qtd))}
    ${linhaValor("Subtotal", moeda(subtotal))}
    ${descontoProvisorio > 0 ? linhaValor("Desconto (provisório)", `-${moeda(descontoProvisorio)}`) : ""}
    ${taxaEstimada > 0 ? linhaValor("Taxa serviço (estimada)", moeda(taxaEstimada)) : ""}
    ${destaqueValor("TOTAL ESTIMADO", totalEstimado || subtotal + taxaEstimada - descontoProvisorio)}
    <div class="c sm b">CONTA EM ABERTO</div>
    <div class="c sm">Os valores podem mudar até o fechamento.</div>
    ${rodapeCupom()}
  `);
}

/** Mascara o CPF do cliente pra não expor o documento inteiro no papel da pré-conta (lido por qualquer um à mesa). */
function mascararCpfPreConta(cpf) {
  const d = String(cpf || "").replace(/\D/g, "");
  if (d.length !== 11) return "";
  return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
}

// ─── 5. Pré-conta ─────────────────────────────────────────────────
// Mockup do usuário (04/12/2026): itens agrupados por comanda (+ "Itens da
// mesa" pros compartilhados), divisão sugerida por comanda (cada uma com sua
// fração proporcional dos itens compartilhados) além da divisão igual por
// pessoa já existente. Pedido/garçom/operador/via e nome por comanda usam
// dado real (pedidosSel, o.customer, o.garcom) — nunca inventado; sem o
// dado, mostra "—" ou "Sem identificação", igual ao resto do projeto.
export function htmlPreConta(ctx = {}) {
  const {
    lojaInfo,
    mesa = "",
    pedidoNumero = "",
    cliente = "",
    cpfCliente = "",
    pessoas = 0,
    garcom = "",
    operador = "",
    via = 1,
    aberturaISO = null,
    itens = [],
    subtotal = 0,
    desconto = 0,
    cupomCodigo = "",
    acrescimo = 0,
    taxaServicoPct = 0,
    taxaServico = 0,
    taxaEntrega = 0,
    total = 0,
    formasAceitas = "PIX · Dinheiro · Débito · Crédito",
    parcial = null,
  } = ctx;
  const temPagamento = (parcial?.totalPago || 0) > 0;
  const nPessoas = Math.max(0, Number(pessoas) || 0);
  const totalNum = Number(total) || 0;
  const subtotalNum = Number(subtotal) || 0;
  const totalSemTaxa = totalNum - (Number(taxaServico) || 0);

  const { grupos, compartilhados, subtotalCompartilhados } = agruparItensPorComanda(itens);
  const semComandas = grupos.length === 0;
  // Com um grupo só, o subtotal dele repetiria o subtotal da conta.
  const variosGrupos = grupos.length + (compartilhados.length ? 1 : 0) > 1;
  // Um pedido só, sem comanda e do próprio cliente da conta: o título repetiria o "CLIENTE:" do fim.
  const tituloRedundante = (g) => !variosGrupos && !comandaVisivel(g.comanda) && (!g.cliente || g.cliente === cliente);
  const itensPorComandaHtml = grupos.map((g) => `
      ${tituloRedundante(g) ? sep() : tituloSecao(comandaVisivel(g.comanda) ? `COMANDA ${g.comanda}` : "PEDIDO", (g.cliente || "Sem identificação").toUpperCase())}
      ${g.itens.map((it) => linhaItem(it)).join("")}
      ${variosGrupos ? `<div class="row b"><span>Subtotal ${comandaVisivel(g.comanda) ? `comanda ${esc(g.comanda)}` : "do pedido"}</span><span>${moeda(g.subtotal)}</span></div>` : ""}
    `).join("");
  // Só existe "ITENS DA MESA" separado quando há comanda(s) de verdade pra
  // dividir contra — sem nenhuma comanda (balcão/mesa direta), é só a conta
  // inteira, listada direto (ver `semComandas` logo abaixo).
  const itensCompartilhadosHtml = !semComandas && compartilhados.length ? `
    ${tituloSecao("ITENS DA MESA", "COMPARTILHADOS")}
    ${compartilhados.map((it) => linhaItem(it)).join("")}
    <div class="row b"><span>Subtotal itens da mesa</span><span>${moeda(subtotalCompartilhados)}</span></div>
  ` : "";

  // Sugestão de divisão por comanda: cada comanda paga sua parte + uma fração
  // igual dos itens compartilhados, com desconto/acréscimo/taxa distribuídos
  // na mesma proporção (ver dividirProporcional) — só faz sentido com 2+ comandas.
  const numComandas = grupos.length;
  const partesComanda = numComandas >= 2
    ? dividirProporcional(
      grupos.map((g) => ({
        rotulo: numComandas > 0 && subtotalCompartilhados > 0
          ? `Comanda ${g.comanda} + 1/${numComandas} mesa`
          : `Comanda ${g.comanda}`,
        baseValor: g.subtotal + (subtotalCompartilhados / numComandas),
      })),
      { subtotalGeral: subtotalNum, totalLiquido: totalNum },
    )
    : [];

  const arredondadoPessoa = cotaPorPessoa(totalNum, nPessoas);
  const ajustePessoa = arredondadoPessoa > 0
    ? (Math.round(arredondadoPessoa * 100) * Math.floor(nPessoas) - Math.round(totalNum * 100)) / 100
    : 0;

  const qtdItens = itens.reduce((s, it) => s + (itemPorPeso(it) ? 1 : (Number(it.quantity) || 0)), 0);

  return cupom(`
    ${cabecalhoCupom(lojaInfo, "PRÉ-CONTA", ["Não é documento fiscal", "Não vale como comprovante de pagamento"])}
    <div class="row mesa b big"><span>${esc(rotuloMesa(mesa) || "—")}</span><span>Pedido Nº ${esc(pedidoNumero || "—")}</span></div>
    <div class="row sm"><span>Abertura: ${esc(dataCurtaFmt(aberturaISO))}</span><span>Emissão: ${esc(dataCurtaFmt(new Date().toISOString()))}</span></div>
    ${nPessoas > 0 || garcom ? `<div class="row sm"><span>${garcom ? `Garçom: ${esc(garcom)}` : ""}</span><span>${nPessoas > 0 ? `Pessoas: ${esc(nPessoas)}` : ""}</span></div>` : ""}
    <div class="row sm"><span>Operador: ${esc(operador || "—")}</span><span>${esc(via)}ª via</span></div>
    ${sep()}
    <div class="row sm b"><span>ITEM</span><span>VALOR</span></div>
    ${itensPorComandaHtml}
    ${itensCompartilhadosHtml}
    ${semComandas ? `${sep()}${itens.map((it) => linhaItem(it)).join("") || '<div class="c sm">Sem itens</div>'}` : ""}
    ${sep()}
    ${linhaValor(`Subtotal (${qtdItens} ${qtdItens === 1 ? "item" : "itens"})`, moeda(subtotalNum))}
    ${desconto > 0 ? linhaValor(`Desconto${cupomCodigo ? ` (cupom ${String(cupomCodigo).toUpperCase()})` : ""}`, `-${moeda(desconto)}`) : ""}
    ${acrescimo > 0 ? linhaValor("Acréscimo", moeda(acrescimo)) : ""}
    ${taxaServico > 0 ? linhaValor(`Taxa de serviço${taxaServicoPct > 0 ? ` ${taxaServicoPct}%` : ""} (opcional)`, moeda(taxaServico)) : ""}
    ${taxaEntrega > 0 ? linhaValor("Taxa de entrega", moeda(taxaEntrega)) : ""}
    ${temPagamento ? demonstrativoPagoHtml(parcial, totalNum) : `
    ${destaqueValor("VALOR A PAGAR", totalNum)}
    ${taxaServico > 0 ? `<div class="row sm"><span>Sem a taxa de serviço</span><span>${moeda(totalSemTaxa)}</span></div>` : ""}
    ${(nPessoas > 1 || partesComanda.length) && totalNum > 0 ? `
    ${tituloSecao("SUGESTÃO DE DIVISÃO")}
    ${nPessoas > 1 ? `<div class="row"><span>Igual por ${esc(nPessoas)} pessoas</span><span class="b">${nPessoas} x ${moeda(arredondadoPessoa)}${ajustePessoa > 0.009 ? " *" : ""}</span></div>` : ""}
    ${partesComanda.map((p) => `<div class="row"><span>${esc(p.rotulo)}</span><span class="b">${moeda(p.valor)}</span></div>`).join("")}
    ${ajustePessoa > 0.009 ? `<div class="c sm">* a última parte paga ${moeda(arredondadoPessoa - ajustePessoa)}.</div>` : ""}
    ${partesComanda.length ? '<div class="c sm">Por comanda: com cupom e taxa de serviço.</div>' : ""}
    ` : ""}
    `}
    ${sep()}
    <div class="c sm">Formas de pagamento aceitas</div>
    <div class="c sm b">${esc(formasAceitas)}</div>
    ${cliente || cpfCliente ? `
      ${sep()}
      <div class="c b sm">CLIENTE: ${esc((cliente || "").toUpperCase() || "—")}</div>
      ${mascararCpfPreConta(cpfCliente) ? `<div class="c sm">CPF: ${esc(mascararCpfPreConta(cpfCliente))}</div>` : ""}
    ` : ""}
    ${sep()}
    <div class="c sm">Confira os itens e chame o garçom para pagar.</div>
    <div class="c sm">NFC-e emitida após o pagamento.</div>
    ${rodapeCupom()}
  `);
}

/**
 * Pagamento parcial na pré-conta, no fim da conta: total, o que já foi pago (e por quais
 * produtos), os itens em aberto e o valor em aberto em destaque. `parcial` vem de
 * demonstrativoDaConta + a lista de pagamentos (ver lib/contaParcial.js).
 */
function demonstrativoPagoHtml(parcial, totalConta) {
  const { pagamentos = [], abertos = [], pagoSemItem = 0, totalPago = 0 } = parcial;
  const restante = Math.max(0, Math.round((totalConta - totalPago) * 100) / 100);
  const quantidade = (q, porPeso) => (porPeso ? `${rotuloFracao(q)} kg` : `${rotuloFracao(q)}x`);
  return `
    <div class="row b big"><span>TOTAL DA CONTA</span><span>${moeda(totalConta)}</span></div>
    ${tituloSecao("JÁ PAGO", `-${moeda(totalPago)}`)}
    ${linhasPagamentosDetalhados(pagamentos, "Pagamento por valor")}
    ${tituloSecao("ITENS EM ABERTO")}
    ${abertos.map((l) => `<div class="row"><span>${esc(quantidade(l.qtdAberta, l.porPeso))} ${esc(l.nome)}</span><span>${moeda(l.valorAberto)}</span></div>`).join("") || '<div class="c sm">Todos os itens já pagos</div>'}
    ${pagoSemItem > 0 && abertos.length ? `<div class="row sm"><span>Já abatido por valor (sem item)</span><span>-${moeda(pagoSemItem)}</span></div>` : ""}
    ${abertos.length ? '<div class="c sm">Itens pelo preço do cardápio.</div><div class="c sm">O valor em aberto inclui taxa e descontos.</div>' : ""}
    ${destaqueValor("VALOR EM ABERTO", restante)}
  `;
}

/** Título e descrição legível de uma parte da divisão (ver PdvReceberDividido.jsx — `dadosParteAtual`). */
function descricaoParteDividida(parte = {}) {
  switch (parte.modo) {
    case "partesIguais":
      return { titulo: `PARTE ${parte.numeroParte} DE ${parte.totalPartes}`, linha: `Divisão em ${esc(parte.totalPartes)} partes iguais${parte.taxaPorPessoa === false ? " · sem taxa de serviço" : ""}` };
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
  const { lojaInfo, mesa = "", pedidoNumero = "", operador = "", parte = {} } = ctx;
  const { titulo, linha } = descricaoParteDividida(parte);
  const itensDaParte = parte.itens || [];
  return cupom(`
    ${cabecalhoCupom(lojaInfo, "PRÉ-CONTA", "Parte da divisão · não é documento fiscal")}
    <div class="row mesa b big"><span>${esc(rotuloMesa(mesa) || "—")}</span><span>Pedido Nº ${esc(pedidoNumero || "—")}</span></div>
    <div class="row sm"><span>Operador: ${esc(operador || "—")}</span><span>Emissão: ${esc(dataCurtaFmt(new Date().toISOString()))}</span></div>
    ${sep()}
    <div class="c b">${esc(titulo)}</div>
    <div class="c sm">${esc(linha)}</div>
    ${sep()}
    ${itensDaParte.map((it) => `<div class="row"><span>${esc(rotuloQuantidade(it))} ${esc(it.name)}</span><span>${moeda(it.total)}</span></div>`).join("")}
    ${destaqueValor("VALOR DESTA PARTE", parte.valor)}
    <div class="c sm b">Esta é só a pré-conta DESTA parte,</div><div class="c sm b">não a conta inteira.</div>
    ${rodapeCupom()}
  `);
}

// ─── 6. Comprovante de entrega / retirada ─────────────────────────
export function htmlComprovanteEntregaRetirada(ctx = {}) {
  const {
    lojaInfo,
    tipo = "retirada", // retirada | entrega
    pedidoNumero = "",
    codigoRastreio = "",
    cliente = "",
    telefone = "",
    endereco = "",
    realizadoISO = null,
    previstoISO = null,
    retiradoISO = null,
    itens = [],
    volumes = 1,
    conferidoPor = "",
    entreguePor = "",
    formaPagamento = "",
    statusPagamento = "PAGO",
    total = 0,
    pagamentos = [],
  } = ctx;
  const titulo = tipo === "entrega" ? "COMPROVANTE DE ENTREGA" : "COMPROVANTE DE RETIRADA";
  return cupom(`
    ${cabecalhoCupom(lojaInfo, titulo, "Documento não fiscal")}
    <div class="row mesa b big"><span>Pedido</span><span>Nº ${esc(pedidoNumero || "—")}</span></div>
    <div class="row"><span>Código</span><span class="b">${esc(codigoRastreio || pedidoNumero || "—")}</span></div>
    ${linhaValor("Cliente", esc(cliente || "—"))}
    ${telefone ? linhaValor("Telefone", esc(telefone)) : ""}
    ${endereco && tipo === "entrega" ? `<div class="b">Endereço</div><div>${esc(endereco)}</div>` : ""}
    ${linhaValor("Realizado", esc(dataHoraFmt(realizadoISO)))}
    ${linhaValor("Previsto", esc(dataHoraFmt(previstoISO)))}
    ${retiradoISO ? linhaValor(tipo === "entrega" ? "Entregue" : "Retirado", esc(dataHoraFmt(retiradoISO))) : ""}
    ${tituloSecao("ITENS")}
    ${itens.map((it) => `
      <div class="item">
        <div class="b">${esc(rotuloQuantidade(it))} ${esc(it.name)}</div>
        ${modsHtml(it)}
      </div>
    `).join("") || '<div class="c sm">Sem itens</div>'}
    ${sep()}
    ${linhaValor("Volumes", esc(volumes))}
    ${linhaValor("Conferido por", esc(conferidoPor || "—"))}
    ${linhaValor("Entregue por", esc(entreguePor || "—"))}
    ${linhaValor("Pagamento", esc(formaPagamento || "—"))}
    ${linhaValor("Status", esc(statusPagamento), "b")}
    ${total > 0 ? destaqueValor("TOTAL", total) : ""}
    ${temDetalhePagamento(pagamentos) ? `${tituloSecao("PAGAMENTOS")}${linhasPagamentosDetalhados(pagamentos, pagamentos.some((p) => p.itens?.length) ? "Pagamento por valor" : "")}` : ""}
    ${linhaAssinatura("Nome de quem recebeu")}
    ${linhaAssinatura("Assinatura")}
    ${linhaAssinatura("Data e hora")}
    ${rodapeCupom()}
  `);
}

// ─── 7. Comprovante de convênio (venda a prazo p/ empresa conveniada) ────
// 2 vias: 1ª fica com o cliente, 2ª com o estabelecimento (assinada). O nº do
// cupom fiscal pode não existir ainda (emissão roda em 2º plano) — por
// decisão de produto, imprime assim mesmo com "em emissão" e permite
// reimprimir depois, já com o número certo, pela tela "Convênio".
export function htmlComprovanteConvenio(ctx = {}) {
  const {
    lojaInfo,
    via = 1,
    mesa = "",
    comanda = "",
    cliente = "",
    documentoCliente = "",
    empresaRazaoSocial = "",
    empresaCnpj = "",
    itens = [],
    subtotal = 0,
    taxaServico = 0,
    total = 0,
    numeroCupomFiscal = "",
    dataHora = new Date(),
  } = ctx;
  return cupom(`
    ${cabecalhoCupom(lojaInfo, "COMPROVANTE DE CONVÊNIO", via === 2 ? `${via}ª VIA — FICA NO ESTABELECIMENTO` : `${via}ª VIA — CLIENTE`)}
    ${linhaValor("Data/Hora", esc(agoraFmt(dataHora)))}
    ${mesa ? `<div class="row"><span>Mesa</span><span class="b">${esc(mesa)}</span></div>` : ""}
    ${comandaVisivel(comanda) ? linhaValor("Comanda Nº", esc(comandaVisivel(comanda))) : ""}
    <div class="row"><span>Cliente</span><span class="b">${esc(cliente || "—")}</span></div>
    ${documentoCliente ? linhaValor("CPF", esc(documentoCliente)) : ""}
    ${tituloSecao("EMPRESA CONVENIADA")}
    <div class="b">${esc(empresaRazaoSocial || "—")}</div>
    ${empresaCnpj ? linhaValor("CNPJ", esc(empresaCnpj)) : ""}
    ${sep()}
    ${listaItens(itens)}
    ${blocoFinanceiro({ subtotal, taxaServico, total, labelTotal: "TOTAL EM CONVÊNIO" })}
    <div class="row"><span>Nº cupom fiscal</span><span class="b">${numeroCupomFiscal ? esc(numeroCupomFiscal) : "em emissão"}</span></div>
    <div class="c sm b">Este valor vira título a receber da empresa.</div>
    <div class="c sm b">Não é pago agora.</div>
    ${sep()}
    <div class="c sm">Confirmo o consumo acima, a débito da empresa indicada.</div>
    ${linhaAssinatura("Assinatura do cliente")}
    ${rodapeCupom()}
  `);
}

/** Imprime as 2 vias do comprovante de convênio (1ª cliente, 2ª estabelecimento). */
export async function imprimirComprovanteConvenio(ctx = {}) {
  const ok1 = await abrirCupomTermico("Convênio · 1ª via", htmlComprovanteConvenio({ ...ctx, via: 1 }));
  setTimeout(() => abrirCupomTermico("Convênio · 2ª via", htmlComprovanteConvenio({ ...ctx, via: 2 })), 400);
  return ok1;
}

// ─── 8. Comprovante de sangria de caixa (mockup do usuário, 05/12/2026) ──
// 2 vias com assinatura: 1ª fica com quem retirou o dinheiro, 2ª fica no
// caixa (assinada pelo operador e pelo supervisor que autorizou).
export function htmlComprovanteSangria(ctx = {}) {
  const {
    lojaInfo,
    via = 1,
    caixaNumero = "",
    operadorNome = "",
    autorizadoPorNome = "",
    valor = 0,
    motivo = "",
    observacao = "",
    dinheiroAntes = 0,
    dinheiroDepois = 0,
    dataHora = new Date(),
  } = ctx;
  return cupom(`
    ${cabecalhoCupom(lojaInfo, "COMPROVANTE DE SANGRIA", via === 2 ? `${via}ª VIA — FICA NO CAIXA` : `${via}ª VIA`)}
    ${linhaValor("Data/Hora", esc(agoraFmt(dataHora)))}
    ${caixaNumero ? `<div class="row"><span>Caixa</span><span class="b">${esc(caixaNumero)}</span></div>` : ""}
    ${linhaValor("Operador", esc(operadorNome || "—"))}
    ${autorizadoPorNome ? linhaValor("Autorizado por", esc(autorizadoPorNome)) : ""}
    ${sep()}
    ${linhaValor("Dinheiro antes", moeda(dinheiroAntes))}
    ${destaqueTexto("SANGRIA", `– ${moeda(valor)}`)}
    ${linhaValor("Fica na gaveta", moeda(dinheiroDepois), "b")}
    ${tituloSecao("MOTIVO")}
    <div class="b">${esc(motivo || "—")}</div>
    ${observacao ? `<div class="sm">Observação: ${esc(observacao)}</div>` : ""}
    ${linhaAssinatura("Assinatura (operador)")}
    ${linhaAssinatura("Assinatura (supervisor)")}
    ${rodapeCupom({ agradece: false })}
  `);
}

/** Imprime as 2 vias do comprovante de sangria (1ª quem retirou, 2ª fica no caixa). */
export async function imprimirComprovanteSangria(ctx = {}) {
  const ok1 = await abrirCupomTermico("Sangria · 1ª via", htmlComprovanteSangria({ ...ctx, via: 1 }));
  setTimeout(() => abrirCupomTermico("Sangria · 2ª via", htmlComprovanteSangria({ ...ctx, via: 2 })), 400);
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
export function htmlRelatorioFechamentoCaixa(relatorio, meta = {}) {
  const {
    lojaInfo, caixaNumero = "", operadorNome = "", supervisorNome = "",
    abertoEmISO = null, fechadoEmISO = new Date().toISOString(), codigoConferencia = "",
  } = meta;
  const { resumoVendas: rv, porTipo, movimentoDinheiro: md, conferencia, totalEsperado, totalInformado, quebraCaixa,
    avisosCompensacao, contagemDinheiro, repasses, notasFiscaisResumo } = relatorio;

  const totalPorTipo = arredHtml(porTipo.salao + porTipo.balcao + porTipo.retirada + porTipo.delivery + porTipo.naoClassificado);
  const tempoDeCaixa = abertoEmISO && fechadoEmISO ? tempoEntre(abertoEmISO, fechadoEmISO) : "—";

  const quebraTexto = `${quebraCaixa < 0 ? "-" : quebraCaixa > 0 ? "+" : ""}${moeda(Math.abs(quebraCaixa))}`;

  return cupom(`
    ${cabecalhoCupom(lojaInfo, "FECHAMENTO DE CAIXA", ["Conferência cega", "Relatório gerencial · não é documento fiscal"])}
    ${codigoConferencia ? `<div class="row"><span>Fechamento nº</span><span class="b">${esc(codigoConferencia)}</span></div>` : ""}
    ${caixaNumero ? `<div class="row"><span>Caixa / Terminal</span><span>${esc(caixaNumero)}</span></div>` : ""}
    <div class="row"><span>Operador</span><span>${esc(operadorNome || "—")}</span></div>
    <div class="row"><span>Supervisor</span><span>${esc(supervisorNome || "—")}</span></div>
    <div class="row"><span>Abertura</span><span>${abertoEmISO ? esc(dataHoraFmt(abertoEmISO)) : "—"}</span></div>
    <div class="row"><span>Fechamento</span><span>${esc(dataHoraFmt(fechadoEmISO))}</span></div>
    <div class="row"><span>Tempo de caixa</span><span>${esc(tempoDeCaixa)}</span></div>

    ${linhaSec(1, "Resumo de vendas")}
    <div class="row"><span>Vendas finalizadas</span><span>${rv.vendasFinalizadas}</span></div>
    <div class="row"><span>Ticket médio</span><span>${moeda(rv.ticketMedio)}</span></div>
    <div class="row"><span>NFC-e emitidas</span><span>${notasFiscaisResumo.emitidas}</span></div>
    <div class="row"><span>NFC-e em contingência</span><span>${notasFiscaisResumo.contingencia}</span></div>
    ${sep()}
    <div class="row"><span>(+) Total em produtos</span><span>${moeda(rv.totalProdutos)}</span></div>
    ${linhaQtdValor("(-) Descontos manuais", rv.descontosManuais.qtd, rv.descontosManuais.valor)}
    ${linhaQtdValor("(-) Cupons", rv.cupons.qtd, rv.cupons.valor)}
    ${linhaQtdValor("(+) Acréscimos", rv.acrescimos.qtd, rv.acrescimos.valor)}
    <div class="row"><span>(+) Taxa de serviço</span><span>${moeda(rv.taxaServico)}</span></div>
    <div class="row b"><span>(=) TOTAL LÍQUIDO</span><span>${moeda(rv.totalLiquido)}</span></div>
    ${sep()}
    ${linhaQtdValor("Itens cancelados", rv.itensCancelados.qtd, rv.itensCancelados.valor)}
    ${linhaQtdValor("Vendas canceladas", rv.vendasCanceladas.qtd, rv.vendasCanceladas.valor)}
    ${linhaQtdValor("Estornos de pagamento", rv.estornos.qtd, rv.estornos.valor)}

    ${linhaSec(2, "Vendas por tipo")}
    <div class="row"><span>Salão (mesas/comandas)</span><span>${moeda(porTipo.salao)}</span></div>
    <div class="row"><span>Balcão</span><span>${moeda(porTipo.balcao)}</span></div>
    <div class="row"><span>Retirada (pedido por link)</span><span>${moeda(porTipo.retirada)}</span></div>
    <div class="row"><span>Delivery</span><span>${moeda(porTipo.delivery)}</span></div>
    ${porTipo.naoClassificado ? `<div class="row"><span>Não classificado</span><span>${moeda(porTipo.naoClassificado)}</span></div>` : ""}
    <div class="row b"><span>TOTAL</span><span>${moeda(totalPorTipo)}</span></div>

    ${linhaSec(3, "Movimento de dinheiro")}
    <div class="row"><span>(+) Fundo de troco</span><span>${moeda(md.fundoDeTroco)}</span></div>
    <div class="row"><span>(+) Vendas em dinheiro</span><span>${moeda(md.vendasEmDinheiro)}</span></div>
    ${linhaQtdValor("(+) Suprimentos", md.suprimentos.qtd, md.suprimentos.valor)}
    ${linhaQtdValor("(-) Sangrias", md.sangrias.qtd, md.sangrias.valor)}
    <div class="row b"><span>(=) ESPERADO NA GAVETA</span><span>${moeda(md.esperadoNaGaveta)}</span></div>
    ${md.detalhe.length ? `<div class="sm" style="margin-top:3px">Detalhe:</div>${md.detalhe.map((m) => `<div class="row" style="font-size:9px"><span>${horaFmt(m.horaISO)} ${esc(m.tipo === "suprimento" ? "SUPRIM." : "SANGRIA")} ${esc(m.descricao)}</span><span>${moeda(m.valor)}</span></div>`).join("")}` : ""}

    ${linhaSec(4, "Conferência por finalizadora")}
    <table>
      <thead><tr><th>Finaliz.</th><th>Sistema</th><th>Inform.</th><th>Dif.</th></tr></thead>
      <tbody>
        ${conferencia.map((c) => `<tr><td>${esc(c.forma)}</td><td>${moeda(c.esperado)}</td><td>${moeda(c.informado)}</td><td>${c.diferenca < 0 ? "-" : c.diferenca > 0 ? "+" : ""}${moeda(Math.abs(c.diferenca))}</td></tr>`).join("")}
      </tbody>
      <tfoot><tr><td>TOTAL</td><td>${moeda(totalEsperado)}</td><td>${moeda(totalInformado)}</td><td>${quebraCaixa < 0 ? "-" : quebraCaixa > 0 ? "+" : ""}${moeda(Math.abs(quebraCaixa))}</td></tr></tfoot>
    </table>
    <div class="sm ">Sistema = esperado pelo PDV (dinheiro já com fundo, suprimentos e sangrias). Informado = contado pelo operador às cegas.</div>

    ${linhaSec(5, "Resultado do caixa")}
    <div class="row"><span>Total esperado</span><span>${moeda(totalEsperado)}</span></div>
    <div class="row"><span>Total informado</span><span>${moeda(totalInformado)}</span></div>
    ${destaqueTexto("QUEBRA DE CAIXA", quebraTexto)}
    <div class="c b">${quebraCaixa < 0 ? "(FALTA)" : quebraCaixa > 0 ? "(SOBRA)" : "(CONFERE)"}</div>
    ${avisosCompensacao.length || Math.abs(quebraCaixa) > 0.004 ? `
      <div class="sm b">Atenção tesouraria:</div>
      ${avisosCompensacao.map((a) => `<div class="aviso">* ${esc(a)}</div>`).join("")}
      ${avisosCompensacao.length ? `<div class="aviso">* Diferença real a apurar: dinheiro ${moeda(conferencia.find((c) => /dinheiro/i.test(c.forma))?.diferenca ?? quebraCaixa)}.</div>` : ""}
    ` : ""}

    ${contagemDinheiro ? `
      ${linhaSec(6, "Contagem do dinheiro")}
      <table>
        <thead><tr><th>Cédula</th><th>Qtd</th><th>Total</th></tr></thead>
        <tbody>
          ${[200, 100, 50, 20, 10, 5, 2].map((c) => `<tr><td>R$ ${c}</td><td>${contagemDinheiro[c]}</td><td>${moeda(contagemDinheiro[c] * c)}</td></tr>`).join("")}
          <tr><td>Moedas</td><td>-</td><td>${moeda(contagemDinheiro.moedas)}</td></tr>
        </tbody>
        <tfoot><tr><td>TOTAL</td><td></td><td>${moeda([200, 100, 50, 20, 10, 5, 2].reduce((s, c) => s + contagemDinheiro[c] * c, 0) + contagemDinheiro.moedas)}</td></tr></tfoot>
      </table>
    ` : `${linhaSec(6, "Contagem do dinheiro")}<div class="sm ">Contagem detalhada não informada — total digitado direto.</div>`}

    ${linhaSec(7, "Repasses e controles")}
    <div class="row"><span>Taxa de serviço a repassar</span><span>${moeda(repasses.taxaServico)}</span></div>
    ${Object.entries(repasses.porSupervisor).map(([nome, d]) => `<div class="row"><span>Descontos acima do limite autorizados por ${esc(nome)}</span><span>${d.qtd} / ${moeda(d.valor)}</span></div>`).join("") || `<div class="row"><span>Descontos acima do limite</span><span>0</span></div>`}
    <div class="row"><span>Cancelamentos c/ supervisor</span><span>${repasses.cancelamentosComSupervisor}</span></div>
    <div class="row"><span>Reimpressões de pré-conta</span><span>${repasses.reimpressoesPreConta}</span></div>

    ${linhaSec(8, "Tesouraria")}
    <div class="row"><span>Status</span><span class="b">PENDENTE DE CONFERÊNCIA</span></div>
    <div class="row"><span>Dinheiro a entregar</span><span>${moeda(conferencia.find((c) => /dinheiro/i.test(c.forma))?.informado ?? 0)}</span></div>
    <div class="row"><span>Próximo fundo de troco</span><span>[definir]</span></div>
    ${codigoConferencia ? `<div class="row"><span>Código p/ conferência</span><span class="b">${esc(codigoConferencia)}</span></div>` : ""}

    ${linhaAssinatura(`Operador: ${operadorNome || ""}`)}
    ${linhaAssinatura(`Supervisor: ${supervisorNome || ""}`)}
    ${linhaAssinatura("Tesouraria (nome e data)")}
    ${sep()}
    <div class="c sm">Impresso em ${esc(dataHoraFmt(new Date()))} · 1ª via</div>
    <div class="c sm">Valores não podem ser alterados no PDV</div>
    ${rodapeCupom({ agradece: false })}
  `);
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

/** Contexto padrão a partir da conta do PDV. */
export function montarCtxConta({
  lojaInfo,
  conta,
  pedidos = [],
  products = [],
  categories = [],
  setores = [],
  currentUser,
  caixaAberto,
  financeiros = {},
  pessoas = 0,
  observacaoGeral = "",
  garcom = "",
  cpfCliente = "",
  parcial = null,
} = {}) {
  const itens = achatarItens(pedidos);
  const comanda = (conta?.comandas || []).filter(Boolean).join(", ") || pedidos[0]?.command || "";
  const pedidoNumero = pedidos[0]?.id
    ? numeroPedidoDigitos(pedidos[0])
    : (comanda || "").replace(/\D/g, "").slice(-6);
  const atendimento = conta?.externo ? "Delivery / Retirada" : /balc/i.test(conta?.mesa || "") ? "Balcão" : "Salão";
  return {
    lojaInfo,
    mesa: conta?.mesa || "",
    comanda,
    pedidoNumero,
    atendimento,
    cliente: conta?.cliente || "",
    telefone: conta?.telefone || "",
    cpfCliente,
    aberturaISO: conta?.aberturaISO || pedidos[0]?.createdAtISO || null,
    operador: currentUser?.name || "",
    garcom,
    itens,
    products,
    categories,
    setores,
    pessoas,
    observacaoGeral,
    parcial, // o que já foi pago: sem isto a pré-conta aberta pelos botões não mostra o "JÁ PAGO"
    caixaId: caixaAberto?.id ? String(caixaAberto.id).slice(-6) : "",
    pdvId: "PDV-CAIXA",
    ...financeiros,
  };
}

/** Imprime um cupom por setor de cozinha (finalidade produção). */
export async function imprimirPedidosProducaoPorSetor(ctx = {}) {
  const { itens = [], products = [], setores = [], categories = [], lojaInfo } = ctx;
  const grupos = agruparItensPorSetor(itens, products, setores, categories);
  if (!grupos.length) {
    const ok = await abrirCupomTermico("Cozinha", htmlPedidoProducao({ ...ctx, setor: "Cozinha", itens: [] }));
    return ok ? 1 : 0;
  }
  let n = 0;
  grupos.forEach((g, i) => {
    // Pequeno atraso evita bloqueio de pop-up em sequência.
    const delay = i * 350;
    const setorCad = setores.find((s) => (s.nome || s.name) === g.setor);
    setTimeout(() => {
      abrirCupomTermico(
        `${g.setor} · Pedido #${ctx.pedidoNumero || ""}`,
        htmlPedidoProducao({
          ...ctx,
          lojaInfo,
          setor: g.setor,
          impressoraNome: setorCad?.impressoraNome || "",
          itens: g.itens,
        }),
      );
    }, delay);
    n += 1;
  });
  return n;
}

/** Imprime uma fila já montada (monitoramento / auto-impressão). */
export function imprimirFilaProducao(fila, ctx = {}) {
  return abrirCupomTermico(
    `${fila.setorNome || "Cozinha"} · Pedido Nº ${fila.pedidoNumero || fila.pedidoId || ""}`,
    htmlPedidoProducao({
      lojaInfo: ctx.lojaInfo,
      setor: fila.setorNome || "Cozinha",
      impressoraNome: fila.impressoraNome || "",
      pedidoNumero: fila.pedidoNumero || fila.pedidoId || "",
      mesa: fila.mesa || "",
      comanda: fila.comanda || "",
      atendimento: fila.atendimento || "Salão",
      garcom: fila.garcom || "",
      entradaISO: fila.criadoEmISO || null,
      itens: fila.itens || [],
      observacaoGeral: ctx.observacaoGeral || "",
    }),
  );
}

export const CUPONS_TERMICOS = {
  clienteSimplificado: "cliente_simplificado",
  pagamentoCompleto: "pagamento_completo",
  producao: "producao",
  conferencia: "conferencia",
  preConta: "pre_conta",
  entregaRetirada: "entrega_retirada",
  convenio: "convenio",
};

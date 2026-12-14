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

function sepDuplo() {
  return `<div class="sep2"></div>`;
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
  const telefone = lojaInfo.telefone || lojaInfo.configExterno?.telefone || lojaInfo.emailResponsavel || "";
  return { marca: MARCA, nome, doc, endereco, telefone, site: SITE, logoUrl: lojaInfo.logoUrl || "" };
}

function cabecalhoHtml(loja, tagLinhas = []) {
  const L = dadosLojaCupom(loja);
  const tags = (Array.isArray(tagLinhas) ? tagLinhas : [tagLinhas])
    .filter(Boolean)
    .map((t) => `<div class="c sm b">${esc(t)}</div>`)
    .join("");
  return `
    <div class="c brand">${esc(L.marca)}</div>
    <div class="c b big">${esc(L.nome)}</div>
    ${L.endereco ? `<div class="c sm mut">${esc(L.endereco)}</div>` : ""}
    ${L.telefone ? `<div class="c sm mut">${esc(L.telefone)}</div>` : ""}
    ${L.doc ? `<div class="c sm mut">${esc(L.doc)}</div>` : ""}
    ${sep()}
    ${tags}
    ${tags ? sep() : ""}
  `;
}

function rodapeMarca(extra = "") {
  return `
    ${sep()}
    <div class="c sm mut">${esc(SITE)}</div>
    <div class="c sm b">Obrigado pela preferência!</div>
    <div class="c sm mut">Sistema ${esc(MARCA)}</div>
    ${extra}
  `;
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
  const cls = grande ? "mod big-mod" : "mod";
  return linhas.map((l) => `<div class="${cls}">${esc(l)}</div>`).join("");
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
body{font-family:'Inter', system-ui, -apple-system, 'Segoe UI', Arial, sans-serif;font-size:12px;width:80mm;padding:3.5mm 3mm;color:#000;line-height:1.25;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.c{text-align:center}.b{font-weight:700}.big{font-size:14px}.xl{font-size:16px}.xxl{font-size:18px}
.sm{font-size:10px}.xs{font-size:9px}.mut{color:#222}
.brand{font-size:11px;font-weight:700;letter-spacing:.12em}
.sep{border-top:1px dashed #000;margin:5px 0}
.sep2{border-top:2px solid #000;margin:6px 0}
.row{display:flex;justify-content:space-between;gap:6px;margin:2px 0;align-items:flex-start}
.row span:last-child{white-space:nowrap}
.cols{display:flex;gap:4px;font-size:10px;font-weight:700;margin:2px 0}
.cols .q{width:28px}.cols .d{flex:1}.cols .u{width:52px;text-align:right}.cols .t{width:56px;text-align:right}
.item{margin:3px 0}
.item .nome{font-weight:700}
.mod{padding-left:14px;font-size:10px}
.big-mod{padding-left:10px;font-size:12px;font-weight:700}
.box{border:1px solid #000;padding:4px 5px;margin:6px 0;text-align:center;font-size:10px;font-weight:700}
.assin{margin-top:10px}.assin .ln{border-bottom:1px solid #000;height:18px;margin:8px 0 2px}
.qr{width:72px;height:72px;margin:6px auto;border:1px solid #000;display:flex;align-items:center;justify-content:center;font-size:9px;font-weight:700}
/* Pré-conta (.pc): sem faixa preta — títulos com linha fina e o total numa moldura. */
.pc .sm{font-size:11px}
.pc .row>span:first-child{min-width:0;overflow-wrap:anywhere}
.pc .loja{font-size:17px;font-weight:700;line-height:1.15;margin-bottom:2px}
.pc .titulo{font-size:15px;font-weight:700;letter-spacing:.16em;margin-top:2px}
.pc .mesa{font-size:15px;align-items:baseline}
.pc .row.grupo{border-bottom:1.5px solid #000;padding-bottom:2px;margin:9px 0 4px}
.pc .item{margin:5px 0}
.pc .ind{padding-left:12px}
.pc .destaque{border:2px solid #000;border-radius:6px;padding:6px 8px;margin:7px 0 4px}
.pc .destaque .row{font-size:17px;font-weight:700;margin:0;align-items:center}
@media print{body{padding:2.5mm 2mm}}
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
    janela.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>${esc(tituloDoc)}</title>
<style>${CSS_TERMICO}</style></head><body>${corpoHtml}
<script>window.onload=function(){window.print();setTimeout(function(){window.close()},400);}</scr` + `ipt>
</body></html>`);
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

function linhaItemSimples(it) {
  const tot = (Number(it.price) || 0) * (Number(it.quantity) || 0);
  return `<div class="item">
    <div class="row"><span class="nome">${esc(rotuloQuantidade(it))} ${esc(it.name)}</span><span>${moeda(tot)}</span></div>
    ${modsHtml(it)}
  </div>`;
}

function linhaItemCompleta(it) {
  const qtd = Number(it.quantity) || 0;
  const unit = Number(it.price) || 0;
  return `<div class="item">
    <div class="cols">
      <span class="q">${esc(itemPorPeso(it) ? rotuloQuantidade(it) : qtd)}</span>
      <span class="d">${esc(it.name)}</span>
      <span class="u">${moeda(unit)}</span>
      <span class="t">${moeda(unit * qtd)}</span>
    </div>
    ${modsHtml(it)}
  </div>`;
}

/** Linha de item da pré-conta: "2x Burger ........ R$ 77,80"; o preço unitário só quando ajuda. */
function linhaItemPreConta(it) {
  const qtd = Number(it.quantity) || 0;
  const unit = Number(it.price) || 0;
  const unitario = itemPorPeso(it) ? `${moeda(unit)}/KG` : (qtd > 1 ? `${moeda(unit)} cada` : "");
  return `<div class="item">
    <div class="row"><span>${esc(rotuloQuantidade(it))} ${esc(it.name)}</span><span class="b">${moeda(unit * qtd)}</span></div>
    ${unitario ? `<div class="sm ind">${esc(unitario)}</div>` : ""}
    ${modsHtml(it)}
  </div>`;
}

/** Título de seção da pré-conta (negrito com linha fina) — "COMANDA 101 · MARIA FERNANDES". */
function tituloSecao(esquerda, direita) {
  return `<div class="row grupo b"><span>${esc(esquerda)}</span><span>${esc(direita || "")}</span></div>`;
}

/** Valor principal da pré-conta, dentro de uma moldura. */
function destaqueValor(rotulo, valor) {
  return `<div class="destaque"><div class="row b big"><span>${esc(rotulo)}</span><span>${moeda(valor)}</span></div></div>`;
}

/** Cabeçalho da pré-conta: a loja em primeiro plano (a marca do sistema fica no rodapé). */
function cabecalhoPreConta(lojaInfo, subtitulo) {
  const L = dadosLojaCupom(lojaInfo);
  return `
    <div class="c b big loja">${esc(L.nome)}</div>
    ${[L.endereco, L.telefone, L.doc].filter(Boolean).map((t) => `<div class="c sm">${esc(t)}</div>`).join("")}
    ${sep()}
    <div class="c b titulo">PRÉ-CONTA</div>
    ${[].concat(subtitulo).map((t) => `<div class="c sm">${esc(t)}</div>`).join("")}
    ${sep()}
  `;
}

function rodapePreConta() {
  return `
    ${sep()}
    <div class="c b">Obrigado pela preferência!</div>
    <div class="c sm">Sistema ${esc(MARCA)} · ${esc(SITE)}</div>
  `;
}

/** "04/12 19:42" — data curta para caber numa linha do cupom. */
function dataCurtaFmt(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).replace(",", "");
}

function linhaItemComHora(it) {
  const tot = (Number(it.price) || 0) * (Number(it.quantity) || 0);
  return `<div class="item">
    <div class="cols">
      <span class="q" style="width:36px">${esc(horaFmt(it._hora))}</span>
      <span class="q">${esc(itemPorPeso(it) ? rotuloQuantidade(it) : it.quantity)}</span>
      <span class="d">${esc(it.name)}</span>
      <span class="t">${moeda(tot)}</span>
    </div>
    ${modsHtml(it)}
  </div>`;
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
    <div class="row"><span>Subtotal</span><span>${moeda(subtotal)}</span></div>
    ${desconto > 0 ? `<div class="row"><span>${esc(rotuloDesc)}</span><span>-${moeda(desconto)}</span></div>` : ""}
    ${acrescimo > 0 ? `<div class="row"><span>Acréscimo</span><span>${moeda(acrescimo)}</span></div>` : ""}
    ${taxaServico > 0 ? `<div class="row"><span>Taxa de serviço</span><span>${moeda(taxaServico)}</span></div>` : ""}
    ${taxaEntrega > 0 ? `<div class="row"><span>Taxa de entrega</span><span>${moeda(taxaEntrega)}</span></div>` : ""}
    ${sepDuplo()}
    <div class="row b big"><span>${esc(labelTotal)}</span><span>${moeda(total)}</span></div>
  `;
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
  const linhas = itens.map(linhaItemSimples).join("");
  return `
    ${cabecalhoHtml(lojaInfo, [
      "CUPOM DO CLIENTE",
      "COMPROVANTE NÃO FISCAL",
    ])}
    <div class="row"><span>Pedido</span><span class="b">Nº ${esc(pedidoNumero || "—")}</span></div>
    <div class="row"><span>Data/Hora</span><span>${esc(agoraFmt(dataHora))}</span></div>
    ${mesa ? `<div class="row"><span>Mesa</span><span class="b">${esc(mesa)}</span></div>` : ""}
    <div class="row"><span>Atendimento</span><span>${esc(atendimento)}</span></div>
    <div class="row"><span>Cliente</span><span>${esc(cliente || "—")}</span></div>
    ${sep()}
    <div class="cols"><span class="q">QTD</span><span class="d">DESCRIÇÃO</span><span class="t">TOTAL</span></div>
    ${sep()}
    ${linhas || '<div class="c sm mut">Sem itens</div>'}
    ${blocoFinanceiro({ subtotal, desconto, cupomCodigo, total, labelTotal: "TOTAL" })}
    ${formaPagamento ? `<div class="row"><span>Pagamento</span><span class="b">${esc(formaPagamento)}</span></div>` : ""}
    ${rodapeMarca(`<div class="qr">QR<br>${esc(SITE)}</div>`)}
  `;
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
  const linhasPag = (pagamentos || [])
    .map((p) => `<div class="row"><span>${esc(p.forma)}</span><span>${moeda(p.valor)}</span></div>`)
    .join("");
  return `
    ${cabecalhoHtml(lojaInfo, [
      "COMPROVANTE COMPLETO DE PAGAMENTO",
      "DOCUMENTO NÃO FISCAL",
    ])}
    <div class="row"><span>Mesa</span><span class="b">${esc(mesa || "—")}</span></div>
    ${comandaVisivel(comanda) ? `<div class="row"><span>Comanda Nº</span><span>${esc(comandaVisivel(comanda))}</span></div>` : ""}
    <div class="row"><span>Abertura</span><span>${esc(dataHoraFmt(aberturaISO))}</span></div>
    <div class="row"><span>Fechamento</span><span>${esc(dataHoraFmt(fechamentoISO || new Date().toISOString()))}</span></div>
    <div class="row"><span>Cliente</span><span>${esc(cliente || "—")}</span></div>
    ${telefone ? `<div class="row"><span>Telefone</span><span>${esc(telefone)}</span></div>` : ""}
    ${garcom ? `<div class="row"><span>Garçom</span><span>${esc(garcom)}</span></div>` : ""}
    <div class="row"><span>Operador</span><span>${esc(operador || "—")}</span></div>
    ${sep()}
    <div class="cols"><span class="q">QTD</span><span class="d">DESCRIÇÃO</span><span class="u">UNIT.</span><span class="t">TOTAL</span></div>
    ${sep()}
    ${itens.map(linhaItemCompleta).join("") || '<div class="c sm mut">Sem itens</div>'}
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
    ${sep()}
    <div class="c b">PAGAMENTOS</div>
    ${linhasPag || '<div class="c sm mut">—</div>'}
    <div class="row b"><span>Total recebido</span><span>${moeda(recebido)}</span></div>
    ${troco > 0 ? `<div class="row b"><span>Troco</span><span>${moeda(troco)}</span></div>` : ""}
    ${pendente > 0.009 ? `<div class="row"><span>Saldo pendente</span><span>${moeda(pendente)}</span></div>` : ""}
    ${sep()}
    <div class="c b sm">CONTROLE INTERNO</div>
    <div class="row sm"><span>Pagamento</span><span>${esc(pagamentoId || "—")}</span></div>
    <div class="row sm"><span>PDV</span><span>${esc(pdvId)}</span></div>
    <div class="row sm"><span>Caixa</span><span>${esc(caixaId || "—")}</span></div>
    ${autorizacao ? `<div class="row sm"><span>Autorização</span><span>${esc(autorizacao)}</span></div>` : ""}
    ${nsu ? `<div class="row sm"><span>NSU</span><span>${esc(nsu)}</span></div>` : ""}
    <div class="row sm"><span>Parcelas</span><span>${esc(parcelas)}</span></div>
    ${rodapeMarca()}
  `;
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
      <div class="xxl b">${esc(rotuloQuantidade(it))} ${esc(it.name)}</div>
      ${modsHtml(it, { grande: true })}
    </div>
  `).join("");
  return `
    ${cabecalhoHtml(lojaInfo, [])}
    <div class="c xxl b">*** ${esc(String(setor).toUpperCase())} ***</div>
    <div class="c sm">PEDIDO PARA PRODUÇÃO</div>
    ${impressoraNome ? `<div class="c xs mut">Impressora: ${esc(impressoraNome)}</div>` : ""}
    ${sepDuplo()}
    <div class="box" style="font-size:14px">
      ${esc(rotuloLocal)}: <span class="xxl">${esc(mesa || "—")}</span>
    </div>
    <div class="row"><span>Pedido</span><span class="b xl">Nº ${esc(pedidoNumero || "—")}</span></div>
    ${comandaVisivel(comanda) ? `<div class="row"><span>Comanda Nº</span><span class="b">${esc(comandaVisivel(comanda))}</span></div>` : ""}
    <div class="row"><span>Atendimento</span><span>${esc(atendimento)}</span></div>
    ${garcom ? `<div class="row"><span>Garçom / Entrega</span><span class="b">${esc(garcom)}</span></div>` : ""}
    <div class="row"><span>Entrada</span><span>${esc(dataHoraFmt(entradaISO))}</span></div>
    <div class="row"><span>Impressão</span><span>${esc(agoraFmt())}</span></div>
    ${sepDuplo()}
    <div class="c sm b">PRODUTOS DO SETOR</div>
    ${sep()}
    ${linhas || '<div class="c sm mut">Sem itens neste setor</div>'}
    ${observacaoGeral ? `${sep()}<div class="box">OBSERVAÇÃO: ${esc(observacaoGeral)}</div>` : ""}
    ${sepDuplo()}
    <div class="row b"><span>Itens do setor</span><span>${esc(qtdTotal)}</span></div>
    <div class="row b"><span>Prioritário</span><span>${prioridade ? "SIM" : "NÃO"}</span></div>
    <div class="box">Quando pronto: conferir ${esc(rotuloLocal.toLowerCase())} e chamar o garçom</div>
    <div class="c sm mut" style="margin-top:8px">${esc(MARCA)} · Produção</div>
  `;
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
  return `
    ${cabecalhoHtml(lojaInfo, [
      "CONFERÊNCIA DE MESA / COMANDA",
      "CONTA AINDA EM ABERTO",
    ])}
    <div class="row"><span>Mesa</span><span class="b">${esc(mesa || "—")}</span></div>
    ${comandaVisivel(comanda) ? `<div class="row"><span>Comanda Nº</span><span>${esc(comandaVisivel(comanda))}</span></div>` : ""}
    <div class="row"><span>Cliente</span><span>${esc(cliente || "—")}</span></div>
    <div class="row"><span>Impressão</span><span>${esc(agoraFmt())}</span></div>
    ${sep()}
    <div class="cols"><span class="q" style="width:36px">HORA</span><span class="q">QTD</span><span class="d">DESCRIÇÃO</span><span class="t">TOTAL</span></div>
    ${sep()}
    ${itens.map(linhaItemComHora).join("") || '<div class="c sm mut">Sem itens</div>'}
    ${sep()}
    <div class="row"><span>Qtd. itens</span><span>${esc(qtd)}</span></div>
    <div class="row"><span>Subtotal</span><span>${moeda(subtotal)}</span></div>
    ${descontoProvisorio > 0 ? `<div class="row"><span>Desconto (provisório)</span><span>-${moeda(descontoProvisorio)}</span></div>` : ""}
    ${taxaEstimada > 0 ? `<div class="row"><span>Taxa serviço (estimada)</span><span>${moeda(taxaEstimada)}</span></div>` : ""}
    ${sepDuplo()}
    <div class="row b big"><span>TOTAL ESTIMADO</span><span>${moeda(totalEstimado || subtotal + taxaEstimada - descontoProvisorio)}</span></div>
    <div class="box">CONTA EM ABERTO — valores podem alterar até o fechamento</div>
    ${rodapeMarca()}
  `;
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
  const itensPorComandaHtml = grupos.map((g) => `
      ${tituloSecao(comandaVisivel(g.comanda) ? `COMANDA ${g.comanda}` : "PEDIDO", (g.cliente || "Sem identificação").toUpperCase())}
      ${g.itens.map(linhaItemPreConta).join("")}
      ${variosGrupos ? `<div class="row b"><span>Subtotal ${comandaVisivel(g.comanda) ? `comanda ${esc(g.comanda)}` : "do pedido"}</span><span>${moeda(g.subtotal)}</span></div>` : ""}
    `).join("");
  // Só existe "ITENS DA MESA" separado quando há comanda(s) de verdade pra
  // dividir contra — sem nenhuma comanda (balcão/mesa direta), é só a conta
  // inteira, listada direto (ver `semComandas` logo abaixo).
  const itensCompartilhadosHtml = !semComandas && compartilhados.length ? `
    ${tituloSecao("ITENS DA MESA", "COMPARTILHADOS")}
    ${compartilhados.map(linhaItemPreConta).join("")}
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
  const linhaValor = (rotulo, valor) => `<div class="row"><span>${esc(rotulo)}</span><span>${valor}</span></div>`;

  return `<div class="pc">
    ${cabecalhoPreConta(lojaInfo, ["Não é documento fiscal", "Não vale como comprovante de pagamento"])}
    <div class="row mesa b big"><span>${esc(rotuloMesa(mesa) || "—")}</span><span>Pedido Nº ${esc(pedidoNumero || "—")}</span></div>
    <div class="row sm"><span>Abertura: ${esc(dataCurtaFmt(aberturaISO))}</span><span>Emissão: ${esc(dataCurtaFmt(new Date().toISOString()))}</span></div>
    ${nPessoas > 0 || garcom ? `<div class="row sm"><span>${garcom ? `Garçom: ${esc(garcom)}` : ""}</span><span>${nPessoas > 0 ? `Pessoas: ${esc(nPessoas)}` : ""}</span></div>` : ""}
    <div class="row sm"><span>Operador: ${esc(operador || "—")}</span><span>${esc(via)}ª via</span></div>
    ${sep()}
    <div class="row sm b"><span>ITEM</span><span>VALOR</span></div>
    ${itensPorComandaHtml}
    ${itensCompartilhadosHtml}
    ${semComandas ? `${sep()}${itens.map(linhaItemPreConta).join("") || '<div class="c sm">Sem itens</div>'}` : ""}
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
    ${rodapePreConta()}
  </div>`;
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
    ${pagamentos.map((p) => `
      <div class="row b"><span>${esc([p.criadoEm ? horaFmt(p.criadoEm) : "", p.forma, p.pagador].filter(Boolean).join(" · "))}</span><span>${moeda(p.valor)}</span></div>
      ${(p.itens || []).map((i) => `<div class="row sm ind" data-ind="2"><span>${esc(quantidade(i.qtd, i.porPeso))} ${esc(i.nome)}</span><span>${moeda(i.valor)}</span></div>`).join("") || '<div class="sm ind">Pagamento por valor</div>'}
    `).join("")}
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
  return `<div class="pc">
    ${cabecalhoPreConta(lojaInfo, "Parte da divisão · não é documento fiscal")}
    <div class="row mesa b big"><span>${esc(rotuloMesa(mesa) || "—")}</span><span>Pedido Nº ${esc(pedidoNumero || "—")}</span></div>
    <div class="row sm"><span>Operador: ${esc(operador || "—")}</span><span>Emissão: ${esc(dataCurtaFmt(new Date().toISOString()))}</span></div>
    ${sep()}
    <div class="c b">${esc(titulo)}</div>
    <div class="c sm">${esc(linha)}</div>
    ${sep()}
    ${itensDaParte.map((it) => `<div class="row"><span>${esc(rotuloQuantidade(it))} ${esc(it.name)}</span><span>${moeda(it.total)}</span></div>`).join("")}
    ${destaqueValor("VALOR DESTA PARTE", parte.valor)}
    <div class="c sm b">Esta é só a pré-conta DESTA parte,</div><div class="c sm b">não a conta inteira.</div>
    ${rodapePreConta()}
  </div>`;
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
  } = ctx;
  const titulo = tipo === "entrega" ? "COMPROVANTE DE ENTREGA" : "COMPROVANTE DE RETIRADA";
  return `
    ${cabecalhoHtml(lojaInfo, [titulo, "DOCUMENTO NÃO FISCAL"])}
    <div class="row"><span>Pedido</span><span class="b xl">Nº ${esc(pedidoNumero || "—")}</span></div>
    <div class="row"><span>Código</span><span class="b">${esc(codigoRastreio || pedidoNumero || "—")}</span></div>
    <div class="row"><span>Cliente</span><span>${esc(cliente || "—")}</span></div>
    ${telefone ? `<div class="row"><span>Telefone</span><span>${esc(telefone)}</span></div>` : ""}
    ${endereco && tipo === "entrega" ? `<div class="sm" style="margin:4px 0"><span class="b">Endereço</span><br>${esc(endereco)}</div>` : ""}
    <div class="row"><span>Realizado</span><span>${esc(dataHoraFmt(realizadoISO))}</span></div>
    <div class="row"><span>Previsto</span><span>${esc(dataHoraFmt(previstoISO))}</span></div>
    ${retiradoISO ? `<div class="row"><span>${tipo === "entrega" ? "Entregue" : "Retirado"}</span><span>${esc(dataHoraFmt(retiradoISO))}</span></div>` : ""}
    ${sep()}
    <div class="cols"><span class="q">QTD</span><span class="d">DESCRIÇÃO</span></div>
    ${sep()}
    ${itens.map((it) => `
      <div class="item">
        <div class="row"><span class="nome">${esc(rotuloQuantidade(it))} ${esc(it.name)}</span></div>
        ${modsHtml(it)}
      </div>
    `).join("") || '<div class="c sm mut">Sem itens</div>'}
    ${sep()}
    <div class="row"><span>Volumes</span><span>${esc(volumes)}</span></div>
    <div class="row"><span>Conferido por</span><span>${esc(conferidoPor || "—")}</span></div>
    <div class="row"><span>Entregue por</span><span>${esc(entreguePor || "—")}</span></div>
    <div class="row"><span>Pagamento</span><span>${esc(formaPagamento || "—")}</span></div>
    <div class="row b"><span>Status</span><span>${esc(statusPagamento)}</span></div>
    ${total > 0 ? `<div class="row b"><span>Total</span><span>${moeda(total)}</span></div>` : ""}
    ${sep()}
    <div class="assin">
      <div class="sm">Nome: ________________________________</div>
      <div class="sm" style="margin-top:10px">Assinatura: ___________________________</div>
      <div class="sm" style="margin-top:10px">Data e hora: __________________________</div>
    </div>
    ${rodapeMarca()}
  `;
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
  const linhas = itens.map(linhaItemSimples).join("");
  return `
    ${cabecalhoHtml(lojaInfo, [
      "COMPROVANTE DE CONVÊNIO",
      via === 2 ? `${esc(via)}ª VIA — FICA NO ESTABELECIMENTO` : `${esc(via)}ª VIA — CLIENTE`,
    ])}
    <div class="row"><span>Data/Hora</span><span>${esc(agoraFmt(dataHora))}</span></div>
    ${mesa ? `<div class="row"><span>Mesa</span><span class="b">${esc(mesa)}</span></div>` : ""}
    ${comandaVisivel(comanda) ? `<div class="row"><span>Comanda Nº</span><span>${esc(comandaVisivel(comanda))}</span></div>` : ""}
    <div class="row"><span>Cliente</span><span class="b">${esc(cliente || "—")}</span></div>
    ${documentoCliente ? `<div class="row"><span>CPF</span><span>${esc(documentoCliente)}</span></div>` : ""}
    ${sep()}
    <div class="row"><span>Empresa conveniada</span><span class="b">${esc(empresaRazaoSocial || "—")}</span></div>
    ${empresaCnpj ? `<div class="row"><span>CNPJ</span><span>${esc(empresaCnpj)}</span></div>` : ""}
    ${sep()}
    <div class="cols"><span class="q">QTD</span><span class="d">DESCRIÇÃO</span><span class="t">TOTAL</span></div>
    ${sep()}
    ${linhas || '<div class="c sm mut">Sem itens</div>'}
    ${blocoFinanceiro({ subtotal, taxaServico, total, labelTotal: "TOTAL EM CONVÊNIO" })}
    ${sep()}
    <div class="row"><span>Nº cupom fiscal</span><span class="b">${numeroCupomFiscal ? esc(numeroCupomFiscal) : "em emissão"}</span></div>
    <div class="box">Este valor vira título a receber da empresa — não é pago agora.</div>
    <div class="assin">
      <div class="sm">Confirmo o consumo acima, a débito da empresa indicada.</div>
      <div class="ln"></div>
      <div class="sm">Assinatura do cliente</div>
    </div>
    ${rodapeMarca()}
  `;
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
  return `
    ${cabecalhoHtml(lojaInfo, [
      "COMPROVANTE DE SANGRIA",
      via === 2 ? `${esc(via)}ª VIA — FICA NO CAIXA` : `${esc(via)}ª VIA`,
    ])}
    <div class="row"><span>Data/Hora</span><span>${esc(agoraFmt(dataHora))}</span></div>
    ${caixaNumero ? `<div class="row"><span>Caixa</span><span class="b">${esc(caixaNumero)}</span></div>` : ""}
    <div class="row"><span>Operador</span><span>${esc(operadorNome || "—")}</span></div>
    ${autorizadoPorNome ? `<div class="row"><span>Autorizado por</span><span>${esc(autorizadoPorNome)}</span></div>` : ""}
    ${sep()}
    <div class="row"><span>Dinheiro antes</span><span>${moeda(dinheiroAntes)}</span></div>
    <div class="row b"><span>Sangria</span><span>– ${moeda(valor)}</span></div>
    <div class="row b"><span>Fica na gaveta</span><span>${moeda(dinheiroDepois)}</span></div>
    ${sep()}
    <div class="row"><span>Motivo</span><span class="b">${esc(motivo || "—")}</span></div>
    ${observacao ? `<div class="row"><span>Observação</span><span>${esc(observacao)}</span></div>` : ""}
    <div class="assin">
      <div class="sm">Assinatura (operador): ___________________</div>
      <div class="sm" style="margin-top:10px">Assinatura (supervisor): _________________</div>
    </div>
    ${rodapeMarca()}
  `;
}

/** Imprime as 2 vias do comprovante de sangria (1ª quem retirou, 2ª fica no caixa). */
export async function imprimirComprovanteSangria(ctx = {}) {
  const ok1 = await abrirCupomTermico("Sangria · 1ª via", htmlComprovanteSangria({ ...ctx, via: 1 }));
  setTimeout(() => abrirCupomTermico("Sangria · 2ª via", htmlComprovanteSangria({ ...ctx, via: 2 })), 400);
  return ok1;
}

// ════════════════════════════════════════════════════════════════════════
//  Relatório de Fechamento de Caixa (F12) — mockup do usuário, 05/12/2026.
//  Documento gerencial (NÃO é cupom fiscal) com 8 seções, bem maior e mais
//  largo que os cupons de 80mm acima — usa seu próprio CSS (monoespaçado,
//  barras pretas de seção) em vez de CSS_TERMICO, pra não arriscar quebrar
//  os outros cupons. `relatorio` vem de montarRelatorioFechamento
//  (src/lib/relatorioFechamentoCaixa.js) — este arquivo só formata em HTML,
//  nenhuma conta é refeita aqui.
// ════════════════════════════════════════════════════════════════════════
const CSS_RELATORIO_FECHAMENTO = `
*{margin:0;padding:0;box-sizing:border-box}
@page{size:80mm auto;margin:0}
body{font-family:'Courier New',ui-monospace,monospace;font-size:11px;width:80mm;padding:3mm;color:#000;line-height:1.35;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.c{text-align:center}.b{font-weight:700}.mut{color:#333}
.sep{border-top:1px dashed #000;margin:4px 0}
.row{display:flex;justify-content:space-between;gap:6px;margin:1px 0}
.row span:last-child{white-space:nowrap;text-align:right}
.sec{background:#000;color:#fff;font-weight:700;padding:3px 4px;margin:7px 0 4px;font-size:11px}
table{width:100%;border-collapse:collapse;font-size:10px;margin:3px 0}
th,td{text-align:right;padding:1px 2px}
th:first-child,td:first-child{text-align:left}
thead tr{border-bottom:1px solid #000}
tfoot tr{border-top:1px solid #000;font-weight:700}
.box{border:2px solid #000;padding:6px;margin:6px 0;text-align:center}
.box .tit{font-size:11px;font-weight:700}
.box .val{font-size:15px;font-weight:700;margin-top:2px}
.aviso{font-size:10px;margin:3px 0}
.assin{margin-top:14px;font-size:10px}
.assin .ln{border-bottom:1px solid #000;margin:14px 0 2px}
@media print{body{padding:2.5mm 2mm}}
`;

function linhaSec(numero, titulo) {
  return `<div class="sec">${esc(numero)}. ${esc(titulo).toUpperCase()}</div>`;
}
function linhaQtdValor(label, qtd, valor, sinal = "") {
  return `<div class="row"><span>${esc(label)}${qtd != null ? ` (${qtd})` : ""}</span><span>${sinal}${moeda(valor)}</span></div>`;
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

  return `
    ${cabecalhoHtml(lojaInfo, ["FECHAMENTO DE CAIXA", "CONFERÊNCIA CEGA", "Relatório gerencial · não é documento fiscal"])}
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
    ${md.detalhe.length ? `<div class="sm mut" style="margin-top:3px">Detalhe:</div>${md.detalhe.map((m) => `<div class="row" style="font-size:9px"><span>${horaFmt(m.horaISO)} ${esc(m.tipo === "suprimento" ? "SUPRIM." : "SANGRIA")} ${esc(m.descricao)}</span><span>${moeda(m.valor)}</span></div>`).join("")}` : ""}

    ${linhaSec(4, "Conferência por finalizadora")}
    <table>
      <thead><tr><th>Finaliz.</th><th>Sistema</th><th>Inform.</th><th>Dif.</th></tr></thead>
      <tbody>
        ${conferencia.map((c) => `<tr><td>${esc(c.forma)}</td><td>${moeda(c.esperado)}</td><td>${moeda(c.informado)}</td><td>${c.diferenca < 0 ? "-" : c.diferenca > 0 ? "+" : ""}${moeda(Math.abs(c.diferenca))}</td></tr>`).join("")}
      </tbody>
      <tfoot><tr><td>TOTAL</td><td>${moeda(totalEsperado)}</td><td>${moeda(totalInformado)}</td><td>${quebraCaixa < 0 ? "-" : quebraCaixa > 0 ? "+" : ""}${moeda(Math.abs(quebraCaixa))}</td></tr></tfoot>
    </table>
    <div class="sm mut">Sistema = esperado pelo PDV (dinheiro já com fundo, suprimentos e sangrias). Informado = contado pelo operador às cegas.</div>

    ${linhaSec(5, "Resultado do caixa")}
    <div class="row"><span>Total esperado</span><span>${moeda(totalEsperado)}</span></div>
    <div class="row"><span>Total informado</span><span>${moeda(totalInformado)}</span></div>
    <div class="box">
      <div class="tit">QUEBRA DE CAIXA: ${quebraCaixa < 0 ? "-" : quebraCaixa > 0 ? "+" : ""}${moeda(Math.abs(quebraCaixa)).replace("R$", "").trim()}</div>
      <div class="val">${quebraCaixa < 0 ? "(FALTA)" : quebraCaixa > 0 ? "(SOBRA)" : "(CONFERE)"}</div>
    </div>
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
    ` : `${linhaSec(6, "Contagem do dinheiro")}<div class="sm mut">Contagem detalhada não informada — total digitado direto.</div>`}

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

    <div class="assin">
      <div class="ln"></div>Operador: ${esc(operadorNome || "")}
      <div class="ln"></div>Supervisor: ${esc(supervisorNome || "")}
      <div class="ln"></div>Tesouraria (nome e data)
    </div>
    <div class="sep"></div>
    <div class="c sm mut">Impresso em ${esc(dataHoraFmt(new Date()))} · 1ª via</div>
    <div class="c sm mut">Valores não podem ser alterados no PDV</div>
  `;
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
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>Fechamento de Caixa</title><style>${CSS_RELATORIO_FECHAMENTO}</style></head><body>${htmlRelatorioFechamentoCaixa(relatorio, meta)}</body></html>`;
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

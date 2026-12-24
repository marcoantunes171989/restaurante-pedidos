// Textos e documentos do cupom não fiscal: mensagem de WhatsApp, corpo da
// bobina de 80 mm, versão A4 e a lista de cupons em PDF. Funções puras: quem
// chama decide abrir a janela de impressão ou o WhatsApp.
import { formatCurrency } from "../../lib/formatCurrency.js";
import { estiloFonteImpressao } from "../../lib/fonteImpressao.js";
import { comandaVisivel, rotuloComanda, rotuloMesa, rotuloNumeroPedidoDia } from "../../lib/numeroPedido.js";
import { escHtml } from "../../lib/relatorios/exportacao.js";
import { BRANCO_CSS, GRADIENTE_PETROLEO, PETROLEO } from "../../lib/estilosAdmin.js";
import { ajustePedido, taxaPedido } from "../../lib/relatorios/analiseVendas.js";
import { itemDetails, orderTotal, totalComTaxa } from "../pedidoUtil";
import { statusMap } from "../statusPedido";

const dataHoraBr = (valor) => new Date(valor).toLocaleString("pt-BR");

// Data do cupom: o instante ISO formatado, ou o texto já gravado no pedido.
export function dataDoCupom(pedido) {
  return pedido.createdAtISO ? dataHoraBr(pedido.createdAtISO) : pedido.createdAt;
}

// Mesa e comanda numa linha só, com o separador pedido por quem chama.
function mesaEComanda(pedido, separador) {
  return [rotuloMesa(pedido.table), rotuloComanda(pedido.command)].filter(Boolean).join(separador);
}

// Valores que as três saídas (texto, bobina, A4) calculam do mesmo jeito.
function valoresDoCupom(pedido) {
  const ajuste = ajustePedido(pedido);
  return {
    subtotal: orderTotal(pedido),
    taxa: taxaPedido(pedido),
    ajuste,
    total: totalComTaxa(pedido),
    rotuloAjuste: ajuste < 0 ? "Desconto" : "Acréscimo",
  };
}

export function textoDoCupomParaWhatsApp(pedido, empresa) {
  const { subtotal, taxa, ajuste, total, rotuloAjuste } = valoresDoCupom(pedido);
  const linhas = [
    `*${empresa.toUpperCase()} — CUPOM NÃO FISCAL*`,
    "Documento sem valor fiscal",
    `Cupom: ${rotuloNumeroPedidoDia(pedido)}`,
    `Data: ${dataDoCupom(pedido)}`,
    mesaEComanda(pedido, " • "),
  ];
  if (pedido.customer) linhas.push(`Cliente: ${pedido.customer}`);
  linhas.push("------------------------------");
  for (const it of pedido.items) {
    linhas.push(`${it.quantity}x ${it.name} - ${formatCurrency(it.price * it.quantity)}`);
    if (it.removedIngredients?.length) linhas.push(`   Sem: ${it.removedIngredients.join(", ")}`);
    if (it.extraIngredients?.length) linhas.push(`   Extra: ${it.extraIngredients.join(", ")}`);
  }
  linhas.push("------------------------------", `Subtotal: ${formatCurrency(subtotal)}`, `Taxa de servico: ${formatCurrency(taxa)}`);
  if (ajuste) linhas.push(`${rotuloAjuste}: ${formatCurrency(ajuste)}`);
  linhas.push(`*TOTAL: ${formatCurrency(total)}*`);
  return linhas.join("\n") + "\n\nObrigado pela preferencia!";
}

const NOVA_LINHA_DO_CORPO = "\n      ";
const linhaDeValor = (rotulo, valor) => `<div class="row"><span>${rotulo}</span><span>${valor}</span></div>`;

// Corpo da bobina (80 mm) do cupom aberto pela janela "Cupom não fiscal".
export function corpoTermicoDoCupom(seguro, empresa, dataStr, emitidoEm) {
  const { subtotal, taxa, ajuste, total, rotuloAjuste } = valoresDoCupom(seguro);
  const linhasDosItens = seguro.items.map((it) =>
    linhaDeValor(`${it.quantity}x ${it.name}`, formatCurrency(it.price * it.quantity))
    + (it.removedIngredients?.length ? `<div class="obs">Sem: ${it.removedIngredients.join(", ")}</div>` : "")
    + (it.extraIngredients?.length ? `<div class="obs">Extra: ${it.extraIngredients.join(", ")}</div>` : "")
    + (it.observation ? `<div class="obs">Obs: ${it.observation}</div>` : "")
  ).join("");
  return NOVA_LINHA_DO_CORPO + [
    `<p class="c b big">${escHtml(empresa)}</p>`,
    '<p class="c">CUPOM NÃO FISCAL</p>',
    '<p class="c sm mut">Documento sem valor fiscal</p>',
    '<div class="hr2"></div>',
    `<p>Cupom: ${rotuloNumeroPedidoDia(seguro)}</p>`,
    `<p>Data: ${dataStr}</p>`,
    `<p>${mesaEComanda(seguro, " &nbsp;•&nbsp; ")}</p>`,
    seguro.customer ? `<p>Cliente: ${seguro.customer}</p>` : "",
    '<div class="hr"></div>',
    linhasDosItens,
    '<div class="hr"></div>',
    linhaDeValor("Subtotal", formatCurrency(subtotal)),
    linhaDeValor("Taxa de servico", formatCurrency(taxa)),
    ajuste ? linhaDeValor(rotuloAjuste, formatCurrency(ajuste)) : "",
    `<div class="row b big"><span>TOTAL</span><span>${formatCurrency(total)}</span></div>`,
    '<div class="hr2"></div>',
    '<p class="c">Obrigado pela preferencia!</p>',
    `<p class="c sm">Emitido em ${emitidoEm}</p>`,
  ].join(NOVA_LINHA_DO_CORPO);
}

// Versão resumida usada na impressão em lote, direto da lista de cupons.
export function corpoTermicoResumido(original, empresaBruta) {
  const empresa = escHtml(empresaBruta);
  const { subtotal, taxa, ajuste, total } = valoresDoCupom(original);
  const linhasDosItens = original.items.map((it) => linhaDeValor(`${it.quantity}x ${it.name}`, formatCurrency(it.price * it.quantity))).join("");
  return NOVA_LINHA_DO_CORPO + [
    `<p class="c b big">${empresa}</p>`,
    '<p class="c">CUPOM NÃO FISCAL</p>',
    '<p class="c sm mut">Documento sem valor fiscal</p>',
    '<div class="hr2"></div>',
    `<p>Cupom: ${rotuloNumeroPedidoDia(original)}</p>`,
    `<p>Data: ${dataDoCupom(original)}</p>`,
    `<p>${mesaEComanda(original, " &nbsp;•&nbsp; ")}</p>`,
    original.customer ? `<p>Cliente: ${original.customer}</p>` : "",
    '<div class="hr"></div>',
    linhasDosItens,
    '<div class="hr"></div>',
    linhaDeValor("Subtotal", formatCurrency(subtotal)),
    linhaDeValor("Taxa de serviço", formatCurrency(taxa)),
    ajuste ? linhaDeValor(ajuste < 0 ? "Desconto" : "Acréscimo", formatCurrency(ajuste)) : "",
    `<div class="row b big"><span>TOTAL</span><span>${formatCurrency(total)}</span></div>`,
    '<div class="hr2"></div>',
    '<p class="c">Obrigado pela preferência!</p>',
  ].join(NOVA_LINHA_DO_CORPO);
}

// Regras de estilo do cupom A4: [seletor, declarações].
const REGRAS_A4 = [
  ["*", "margin:0;padding:0;box-sizing:border-box"],
  ["body", "font-family: 'Inter', 'Segoe UI', Arial, sans-serif;color:#0f172a;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact"],
  [".doc", "max-width:680px;margin:0 auto"],
  [".top", `display:flex;align-items:center;gap:16px;border-bottom:3px solid ${PETROLEO};padding-bottom:16px`],
  [".logo", `width:56px;height:56px;border-radius:16px;background:${GRADIENTE_PETROLEO};color:#fff;display:flex;align-items:center;justify-content:center;font-size:26px;font-weight:800`],
  [".emp", "flex:1"],
  [".emp h1", "font-size:24px;font-weight:800;letter-spacing:-.5px;line-height:1.1"],
  [".emp p", "font-size:12px;color:#667085;margin-top:2px"],
  [".pill", `align-self:flex-start;background:#DCE8EA;color:${PETROLEO};border:1px solid #9BB4C0;border-radius:999px;padding:6px 14px;font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:1px`],
  [".info", "display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:20px 0"],
  [".card", `border:1px solid #e2e8f0;border-radius:12px;padding:10px 12px;background:${BRANCO_CSS}`],
  [".card .l", "font-size:9px;font-weight:800;text-transform:uppercase;letter-spacing:1.2px;color:#94a3b8"],
  [".card .v", "font-size:14px;font-weight:700;margin-top:3px;word-break:break-word"],
  ["table", "width:100%;border-collapse:collapse;margin-top:6px"],
  ["thead th", "font-size:10px;text-transform:uppercase;letter-spacing:1px;color:#667085;text-align:left;padding:10px 8px;border-bottom:2px solid #e2e8f0"],
  ["thead th.r,tbody td.un,tbody td.tt", "text-align:right"],
  ["tbody td", "padding:11px 8px;border-bottom:1px solid #f1f5f9;vertical-align:top;font-size:13px"],
  ["tbody tr.alt td", `background:${BRANCO_CSS}`],
  ["td.qt", `font-weight:800;color:${PETROLEO};width:48px`],
  [".np", "font-weight:700;display:block"],
  [".dt", "display:block;font-size:11px;color:#667085;margin-top:2px"],
  ["td.un", "color:#667085"],
  ["td.tt", "font-weight:800"],
  [".tot", "margin-top:18px;display:flex;justify-content:flex-end"],
  [".totbox", "width:300px"],
  [".tr", "display:flex;justify-content:space-between;padding:7px 0;font-size:13px;color:#475569"],
  [".tr.grand", `margin-top:6px;padding:14px 16px;background:linear-gradient(135deg,${PETROLEO},#012e46);color:#fff;border-radius:14px;font-size:18px;font-weight:800`],
  [".ft", "margin-top:26px;border-top:1px dashed #cbd5e1;padding-top:16px;text-align:center;color:#667085"],
  [".ft .ty", "font-size:15px;font-weight:800;color:#0f172a"],
  [".ft .nf", "font-size:10px;text-transform:uppercase;letter-spacing:1px;margin-top:6px"],
];

function estiloDoCupomA4() {
  const regras = REGRAS_A4.map(([seletor, declaracoes]) => `  ${seletor}{${declaracoes}}`);
  return ["  @page { size: A4; margin: 14mm; }", ...regras].join("\n");
}

const AUTO_IMPRIMIR = "<script>window.onload=function(){window.print();}</script>";

export function htmlDoCupomA4(seguro, empresa, dataStr, emitidoEm) {
  const { subtotal, taxa, ajuste, total, rotuloAjuste } = valoresDoCupom(seguro);
  const totalItens = seguro.items.reduce((s, it) => s + it.quantity, 0);
  const linhas = seguro.items.map((it, i) => {
    const detalhe = itemDetails(it);
    return [
      `<tr class="${i % 2 ? "alt" : ""}">`,
      `<td class="qt">${it.quantity}×</td>`,
      `<td class="nm"><span class="np">${it.name}</span>${detalhe ? `<span class="dt">${detalhe}</span>` : ""}</td>`,
      `<td class="un">${formatCurrency(it.price)}</td>`,
      `<td class="tt">${formatCurrency(it.price * it.quantity)}</td>`,
    ].join("\n        ") + "\n      </tr>";
  }).join("");
  const inicial = (empresa || "R").charAt(0).toUpperCase();
  const numero = rotuloNumeroPedidoDia(seguro);
  const cartao = (rotulo, valor) => `<div class="card"><div class="l">${rotulo}</div><div class="v">${valor}</div></div>`;
  const linhaTotal = (rotulo, valor) => `<div class="tr"><span>${rotulo}</span><span>${valor}</span></div>`;
  return [
    `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8">${estiloFonteImpressao()}<title>Cupom · ${numero}</title>`,
    "<style>",
    estiloDoCupomA4(),
    "</style></head><body>",
    '  <div class="doc">',
    '    <div class="top">',
    `      <div class="logo">${inicial}</div>`,
    `      <div class="emp"><h1>${escHtml(empresa)}</h1><p>Cupom de venda · automação comercial</p></div>`,
    '      <span class="pill">Não fiscal</span>',
    "    </div>",
    '    <div class="info">',
    `      ${cartao("Cupom", numero)}`,
    `      ${cartao("Data / Hora", dataStr)}`,
    `      ${cartao(rotuloMesa(seguro.table) || "Mesa", rotuloComanda(seguro.command) || "—")}`,
    `      ${cartao("Cliente", seguro.customer || "—")}`,
    "    </div>",
    "    <table>",
    '      <thead><tr><th>Qtd</th><th>Item</th><th class="r">Unitário</th><th class="r">Total</th></tr></thead>',
    `      <tbody>${linhas}</tbody>`,
    "    </table>",
    '    <div class="tot"><div class="totbox">',
    `      ${linhaTotal(`Subtotal (${totalItens} ${totalItens === 1 ? "item" : "itens"})`, formatCurrency(subtotal))}`,
    `      ${linhaTotal("Taxa de serviço", formatCurrency(taxa))}`,
    `      ${ajuste ? linhaTotal(rotuloAjuste, formatCurrency(ajuste)) : ""}`,
    `      <div class="tr grand"><span>TOTAL</span><span>${formatCurrency(total)}</span></div>`,
    "    </div></div>",
    '    <div class="ft">',
    '      <p class="ty">Obrigado pela preferência!</p>',
    `      <p class="nf">Documento sem valor fiscal · emitido em ${emitidoEm}</p>`,
    "    </div>",
    "  </div>",
    `  ${AUTO_IMPRIMIR}`,
    "</body></html>",
  ].join("\n");
}

// Lista de cupons para imprimir/salvar como PDF (A4, uma linha por cupom).
export function htmlDaListaDeCupons(lista, empresa) {
  const linhas = lista.map((o) => {
    const celulas = [
      rotuloNumeroPedidoDia(o), o.table || "—", comandaVisivel(o.command) || "—", o.customer || "—",
      dataDoCupom(o), statusMap[o.status]?.label || o.status,
    ].map((c) => `<td>${c}</td>`).join("");
    return `<tr>${celulas}<td class="r">${formatCurrency(totalComTaxa(o))}</td></tr>`;
  }).join("");
  const faturamento = formatCurrency(lista.reduce((s, o) => s + totalComTaxa(o), 0));
  const css = [
    "@page { size: A4; margin: 14mm; }",
    "* { box-sizing: border-box; }",
    "body { font-family: 'Inter', 'Segoe UI', Arial, sans-serif; color:#0f172a; margin:0; }",
    "h1 { font-size: 18px; margin-bottom: 4px; }",
    "p.sub { color:#64748b; font-size: 11px; margin-bottom: 16px; }",
    "table { width: 100%; border-collapse: collapse; font-size: 11px; }",
    "th { text-align: left; text-transform: uppercase; letter-spacing: .5px; font-size: 9px; color: #64748b; border-bottom: 2px solid #e2e8f0; padding: 6px 8px; }",
    "td { padding: 7px 8px; border-bottom: 1px solid #f1f5f9; }",
    "td.r, th.r { text-align: right; }",
  ].join("\n      ");
  return [
    `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8">${estiloFonteImpressao()}<title>Cupons — ${escHtml(empresa)}</title>`,
    "    <style>",
    `      ${css}`,
    "    </style></head><body>",
    `      <h1>Relatório de Cupons — ${escHtml(empresa)}</h1>`,
    `      <p class="sub">${lista.length} cupom(ns) · Faturamento ${faturamento}</p>`,
    '      <table><thead><tr><th>Cupom</th><th>Mesa</th><th>Comanda</th><th>Cliente</th><th>Data/Hora</th><th>Status</th><th class="r">Valor</th></tr></thead>',
    `      <tbody>${linhas}</tbody></table>`,
    `      ${AUTO_IMPRIMIR}`,
    "    </body></html>",
  ].join("\n");
}

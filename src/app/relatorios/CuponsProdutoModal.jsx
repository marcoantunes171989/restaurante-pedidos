// Cupons em que um produto foi vendido no período, com impressão do relatório
// (bobina de 80 mm ou A4) e acesso ao cupom não fiscal de cada venda.
import { useState } from "react";
import { estiloFonteImpressao } from "../../lib/fonteImpressao.js";
import PainelDetalhe from "../../components/ModalCentral.jsx";
import { BRANCO_CSS, GRADIENTE_PETROLEO, PETROLEO } from "../../lib/estilosAdmin.js";
import { formatCurrency } from "../../lib/formatCurrency.js";
import { pedidoSeguro } from "../../lib/impressaoSegura.js";
import { identificacaoPedido, rotuloComanda, rotuloMesa, rotuloNumeroPedidoDia } from "../../lib/numeroPedido.js";
import { escHtml } from "../../lib/relatorios/exportacao.js";
import { abrirImpressaoTermica } from "../pedidoUtil";
import { CupomNaoFiscalModal } from "./CupomNaoFiscalModal.jsx";
import { dataDoCupom } from "./cupomImpressao.js";

const agora = () => new Date().toLocaleString("pt-BR");
const somar = (lista, valorDe) => lista.reduce((soma, x) => soma + valorDe(x), 0);

// Quantidade e valor do produto dentro de um cupom.
function vendaDoProduto(pedido, nome) {
  const itens = pedido.items.filter((it) => it.name === nome);
  return { qtd: somar(itens, (it) => it.quantity), valor: somar(itens, (it) => it.price * it.quantity) };
}

const mesaEComanda = (o, separador) => [rotuloMesa(o.table), rotuloComanda(o.command)].filter(Boolean).join(separador);

// Cada linha do estilo A4 reúne uma ou mais regras [seletor, declarações].
const LINHAS_DO_ESTILO_A4 = [
  [["@page", "size:A4;margin:14mm"], ["*", "margin:0;padding:0;box-sizing:border-box"]],
  [["body", "font-family: 'Inter', 'Segoe UI', Arial, sans-serif;color:#0f172a;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact"]],
  [[".doc", "max-width:720px;margin:0 auto"]],
  [[".top", `display:flex;align-items:center;gap:16px;border-bottom:3px solid ${PETROLEO};padding-bottom:16px`]],
  [[".logo", `width:56px;height:56px;border-radius:16px;background:${GRADIENTE_PETROLEO};color:#fff;display:flex;align-items:center;justify-content:center;font-size:26px;font-weight:800`]],
  [[".emp", "flex:1"], [".emp h1", "font-size:22px;font-weight:800;letter-spacing:-.5px"], [".emp p", "font-size:12px;color:#667085;margin-top:2px"]],
  [[".pill", `align-self:flex-start;background:#DCE8EA;color:${PETROLEO};border:1px solid #9BB4C0;border-radius:999px;padding:6px 14px;font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:1px`]],
  [[".info", "display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:20px 0"]],
  [[".card", `border:1px solid #e2e8f0;border-radius:12px;padding:12px 14px;background:${BRANCO_CSS}`]],
  [[".card .l", "font-size:9px;font-weight:800;text-transform:uppercase;letter-spacing:1.2px;color:#94a3b8"]],
  [[".card .v", "font-size:16px;font-weight:800;margin-top:3px"]],
  [["table", "width:100%;border-collapse:collapse;margin-top:6px"]],
  [["thead th", "font-size:10px;text-transform:uppercase;letter-spacing:1px;color:#667085;text-align:left;padding:10px 8px;border-bottom:2px solid #e2e8f0"]],
  [["thead th.qt,thead th.tt,tbody td.qt,tbody td.tt", "text-align:right"]],
  [["tbody td", "padding:11px 8px;border-bottom:1px solid #f1f5f9;vertical-align:top;font-size:12px"]],
  [["tbody tr.alt td", `background:${BRANCO_CSS}`]],
  [[".np", "font-weight:800;display:block"], [".dt", "display:block;font-size:10px;color:#94a3b8;margin-top:2px"]],
  [["td.dh", "color:#667085"], ["td.qt", `font-weight:800;color:${PETROLEO}`], ["td.tt", "font-weight:800"]],
  [["tfoot td", "padding:14px 8px;font-size:14px;font-weight:800;border-top:2px solid #0f172a"]],
  [["tfoot td.tt", `text-align:right;color:${PETROLEO};font-size:16px`]],
  [[".ft", "margin-top:24px;border-top:1px dashed #cbd5e1;padding-top:14px;text-align:center;color:#667085;font-size:10px;text-transform:uppercase;letter-spacing:1px"]],
];

function estiloA4() {
  return LINHAS_DO_ESTILO_A4
    .map((regras) => "  " + regras.map(([seletor, corpo]) => (seletor === "@page" ? `@page{${corpo}}` : `${seletor}{${corpo}}`)).join(""))
    .join("\n");
}

function documentoA4(nome, cupons, lojaInfo, totais) {
  const produto = escHtml(nome);
  const empresa = escHtml(lojaInfo?.nome || "Restaurante");
  const inicial = (empresa || "R").charAt(0).toUpperCase();
  const linhas = cupons.map(pedidoSeguro).map((o, i) => {
    const { qtd, valor } = vendaDoProduto(o, produto);
    return [
      `<tr class="${i % 2 ? "alt" : ""}">`,
      `<td class="cp"><span class="np">${rotuloNumeroPedidoDia(o)}</span><span class="dt">${mesaEComanda(o, " · ")}</span></td>`,
      `<td>${o.customer || "—"}</td>`,
      `<td class="dh">${dataDoCupom(o)}</td>`,
      `<td class="qt">${qtd}</td>`,
      `<td class="tt">${formatCurrency(valor)}</td>`,
    ].join("\n        ") + "\n      </tr>";
  }).join("");
  const cartao = (rotulo, valor, estilo = "") => `<div class="card"><div class="l">${rotulo}</div><div class="v"${estilo}>${valor}</div></div>`;
  return [
    `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8">${estiloFonteImpressao()}<title>Relatório — ${produto}</title>`,
    "<style>",
    estiloA4(),
    "</style></head><body>",
    '  <div class="doc">',
    '    <div class="top">',
    `      <div class="logo">${inicial}</div>`,
    `      <div class="emp"><h1>${empresa}</h1><p>Relatório de vendas por produto</p></div>`,
    '      <span class="pill">Uso interno</span>',
    "    </div>",
    '    <div class="info">',
    `      ${cartao("Produto", produto)}`,
    `      ${cartao("Cupons", cupons.length)}`,
    `      ${cartao("Total vendido", formatCurrency(totais.valor), ' style="color:#059669"')}`,
    "    </div>",
    "    <table>",
    '      <thead><tr><th>Cupom</th><th>Cliente</th><th>Data / Hora</th><th class="qt">Qtd</th><th class="tt">Valor</th></tr></thead>',
    `      <tbody>${linhas}</tbody>`,
    `      <tfoot><tr><td colspan="3">TOTAL</td><td class="qt">${totais.qtd} un</td><td class="tt">${formatCurrency(totais.valor)}</td></tr></tfoot>`,
    "    </table>",
    `    <div class="ft">Documento sem valor fiscal · emitido em ${agora()}</div>`,
    "  </div>",
    "  <script>window.onload=function(){window.print();}</script>",
    "</body></html>",
  ].join("\n");
}

function corpoDaBobina(nome, cupons, lojaInfo, totais) {
  const produto = escHtml(nome);
  const empresa = escHtml(lojaInfo?.nome || "Restaurante");
  const linhas = cupons.map(pedidoSeguro).map((o) => {
    const { qtd, valor } = vendaDoProduto(o, produto);
    return [
      '<div style="margin-bottom:5px">',
      `<div class="b">${rotuloNumeroPedidoDia(o)}</div>`,
      `<div class="sm mut">${mesaEComanda(o, " • ")}</div>`,
      `<div class="sm mut">${o.customer || "-"} • ${dataDoCupom(o)}</div>`,
      `<div class="row"><span>${qtd}x ${produto}</span><span>${formatCurrency(valor)}</span></div>`,
      '<div class="hr"></div>',
    ].join("\n        ") + "\n      </div>";
  }).join("");
  const margem = "\n      ";
  return margem + [
    `<p class="c b big">${empresa}</p>`,
    '<p class="c">RELATÓRIO DE VENDAS</p>',
    '<p class="c sm mut">Documento sem valor fiscal</p>',
    '<div class="hr2"></div>',
    `<p>Produto: <span class="b">${produto}</span></p>`,
    `<p class="sm">Cupons: ${cupons.length}</p>`,
    `<p class="sm">Emitido em ${agora()}</p>`,
    '<div class="hr2"></div>',
    linhas,
    '<div class="hr2"></div>',
    `<div class="row b"><span>TOTAL (${totais.qtd} un)</span><span>${formatCurrency(totais.valor)}</span></div>`,
    '<div class="hr2"></div>',
    '<p class="c sm">Relatório por produto — uso interno</p>',
  ].join(margem);
}

const OPCOES_DE_FORMATO = [["80mm", "80mm"], ["a4", "A4"]];

function CartaoDoCupom({ o, nome, aoAbrir }) {
  const { qtd, valor } = vendaDoProduto(o, nome);
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-[var(--pp-border)] bg-[rgba(1,46,70,0.035)] px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="pp-cabe text-xs font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">{identificacaoPedido(o)}</p>
        <p className="pp-cabe text-sm text-[var(--pp-text)]">{o.customer || "-"} • {dataDoCupom(o)}</p>
      </div>
      <div className="text-right shrink-0">
        <p className="text-sm font-semibold text-[var(--pp-text)]">{qtd} un</p>
        <p className="text-sm font-semibold text-[#2F9E52]">{formatCurrency(valor)}</p>
      </div>
      <button onClick={aoAbrir} title="Ver cupom não fiscal (imprimir / WhatsApp)"
        className="shrink-0 rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2 text-xs font-semibold text-[#012E46] transition hover:bg-[rgba(1,46,70,0.06)]">Cupom</button>
    </div>
  );
}

export function CuponsProdutoModal({ nome, cupons, lojaInfo, onFechar }) {
  const [cupomSel, setCupomSel] = useState(null); // pedido aberto no cupom não fiscal
  const [formato, setFormato] = useState("80mm"); // "80mm" | "a4"
  const totais = {
    qtd: somar(cupons, (o) => vendaDoProduto(o, nome).qtd),
    valor: somar(cupons, (o) => vendaDoProduto(o, nome).valor),
  };

  function imprimirRelatorio() {
    if (formato === "a4") {
      const html = documentoA4(nome, cupons, lojaInfo, totais);
      const janela = window.open("", "_blank", "width=860,height=900");
      if (!janela) return;
      janela.document.write(html);
      janela.document.close();
      return;
    }
    abrirImpressaoTermica(`Relatório — ${escHtml(nome)}`, corpoDaBobina(nome, cupons, lojaInfo, totais));
  }

  const botaoDeFormato = ([id, rotulo]) => (
    <button key={id} onClick={() => setFormato(id)}
      className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${formato === id ? "bg-[#012E46] text-white" : "text-[var(--pp-text-muted)] hover:bg-white"}`}>{rotulo}</button>
  );

  return (
    <>
      <PainelDetalhe aberto ariaLabel={`Cupons do produto ${nome}`} onFechar={onFechar}
        titulo={`Cupons — ${nome}`} subtitulo={`${cupons.length} cupom(ns) • ${totais.qtd} un • ${formatCurrency(totais.valor)}`}
        acoes={<>
          <div className="flex items-center gap-1 rounded-xl border border-[var(--pp-border)] bg-[rgba(1,46,70,0.035)] p-1">
            {OPCOES_DE_FORMATO.map(botaoDeFormato)}
          </div>
          <button onClick={imprimirRelatorio} className="btn-imprimir rounded-xl px-4 py-2 text-xs font-semibold">Imprimir</button>
        </>}
        rodape={null}>
        {cupons.length === 0 && <p className="py-8 text-center text-sm text-[var(--pp-text-muted)]">Nenhum cupom pago com este produto no período.</p>}
        <div className="space-y-2">
          {cupons.map((o) => <CartaoDoCupom key={o.id} o={o} nome={nome} aoAbrir={() => setCupomSel(o)} />)}
        </div>
      </PainelDetalhe>
      {cupomSel && <CupomNaoFiscalModal pedido={cupomSel} lojaInfo={lojaInfo} onFechar={() => setCupomSel(null)} />}
    </>
  );
}

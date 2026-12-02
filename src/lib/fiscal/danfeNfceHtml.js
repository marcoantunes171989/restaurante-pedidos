// ════════════════════════════════════════════════════════════
//  DANFE NFC-e em papel de 80 mm (Etapa E8, parte 2).
//  Fonte: Manual de Especificações Técnicas do DANFE NFC-e e QR Code v6.0
//  (mar/2025), item 3 — divisões I a IX, QR Code centralizado (figura 5),
//  QR com no mínimo 25 mm, valores com vírgula decimal e ponto de milhar,
//  datas no horário local, chave em 11 blocos de 4.
//  Recebe os dados que o servidor tirou do XML (server/fiscal/danfeNfce.js):
//  nada é acrescentado além do XML e do protocolo.
// ════════════════════════════════════════════════════════════

import { nomeMeioPagamento } from "./meiosPagamento.js";

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const brl = (v) => (Number(v) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qtd = (v) => (Number(v) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 4 });
const so = (v) => String(v ?? "").replace(/\D/g, "");

export function mascaraCnpj(v) {
  const s = String(v ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "");
  return s.length === 14 ? `${s.slice(0, 2)}.${s.slice(2, 5)}.${s.slice(5, 8)}/${s.slice(8, 12)}-${s.slice(12)}` : s;
}
export function mascaraCpf(v) {
  const s = so(v);
  return s.length === 11 ? `${s.slice(0, 3)}.${s.slice(3, 6)}.${s.slice(6, 9)}-${s.slice(9)}` : s;
}
/** Chave de acesso em 11 blocos de 4 posições. */
export function chaveEmBlocos(chave) {
  return (String(chave || "").match(/.{1,4}/g) || []).join(" ");
}
/** Data/hora no horário local de Brasília (o XML traz o fuso). */
export function dataHoraLocal(iso, fuso = "America/Sao_Paulo") {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("pt-BR", { timeZone: fuso, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" }).replace(",", "");
}

export const CSS_DANFE_NFCE = `
@page{size:80mm auto;margin:0}
*{box-sizing:border-box}
body{margin:0;font-family:Arial,Helvetica,sans-serif;color:#000;background:#fff}
.danfe{width:80mm;padding:3mm 3mm 6mm;font-size:10px;line-height:1.3}
.c{text-align:center}.b{font-weight:700}.sep{border-top:1px dashed #000;margin:2mm 0}
.alerta{text-align:center;font-weight:700;font-size:11px;border:1px solid #000;padding:1.5mm;margin:2mm 0}
table{width:100%;border-collapse:collapse}th,td{padding:.3mm 0;vertical-align:top}
th{font-size:9px;text-align:left;border-bottom:1px solid #000}
.trib{font-size:9px;text-align:center;margin-top:1mm}
th:nth-child(4),td:nth-child(4){padding-left:1.2mm}
.n{text-align:right;white-space:nowrap}
.row{display:flex;justify-content:space-between;gap:2mm}
.chave{font-family:"Courier New",monospace;font-size:10px;text-align:center;word-break:break-all}
.qr{display:block;margin:2mm auto;width:32mm;height:32mm;image-rendering:pixelated}
.quebra{page-break-after:always;break-after:page}
.sm{font-size:9px}
.assin{margin-top:2mm}.assin .ln{border-bottom:1px solid #000;height:7mm;margin:2mm 3mm 1mm}
`;

function vias(d) {
  // Contingência: 2ª via fica no estabelecimento até a autorização (item 3.1.8).
  return d.contingencia ? ["consumidor", "estabelecimento"] : ["consumidor"];
}

function umaVia(d, qrDataUrl, via) {
  const e = d.emitente || {};
  const t = d.totais || {};
  const aviso = d.contingencia ? `<div class="alerta">EMITIDA EM CONTINGÊNCIA<br>Pendente de autorização</div>` : "";
  const itens = (d.itens || []).map((it) => `<tr><td>${esc(it.cProd)}</td><td>${esc(it.xProd)}</td><td class="n">${qtd(it.qCom)}</td><td>${esc(it.uCom)}</td><td class="n">${brl(it.vUnCom)}</td><td class="n">${brl(it.vProd)}</td></tr>`).join("");
  const temAjuste = (t.vAcresc || 0) > 0 || (t.vDesc || 0) > 0;
  const c = d.consumidor;
  const consumidor = c?.cnpj ? `CONSUMIDOR CNPJ: ${esc(mascaraCnpj(c.cnpj))}`
    : c?.cpf ? `CONSUMIDOR CPF: ${esc(mascaraCpf(c.cpf))}`
    : c?.idEstrangeiro ? `CONSUMIDOR Id. Estrangeiro: ${esc(c.idEstrangeiro)}`
    : "CONSUMIDOR NÃO IDENTIFICADO";
  return `<div class="danfe">
  <div class="c"><div>CNPJ: ${esc(mascaraCnpj(e.cnpj || e.cpf))}</div><div class="b">${esc(e.nome)}</div><div>${esc(e.endereco)}</div>
  <div class="b">Documento Auxiliar da Nota Fiscal de Consumidor Eletrônica</div></div>
  ${aviso}
  <div class="sep"></div>
  <table><thead><tr><th>Código</th><th>Descrição</th><th class="n">Qtde</th><th>Un</th><th class="n">Vl Unit</th><th class="n">Vl Total</th></tr></thead><tbody>${itens}</tbody></table>
  <div class="sep"></div>
  <div class="row"><span>Qtde. total de itens</span><span>${esc(t.qtdItens)}</span></div>
  <div class="row"><span>Valor total R$</span><span>${brl(t.vProd)}</span></div>
  ${(t.vAcresc || 0) > 0 ? `<div class="row"><span>Acréscimos R$</span><span>${brl(t.vAcresc)}</span></div>` : ""}
  ${(t.vDesc || 0) > 0 ? `<div class="row"><span>Desconto R$</span><span>${brl(t.vDesc)}</span></div>` : ""}
  ${temAjuste ? `<div class="row b"><span>Valor a Pagar R$</span><span>${brl(t.vNF)}</span></div>` : ""}
  <div class="row b" style="margin-top:1mm"><span>FORMA DE PAGAMENTO</span><span>VALOR PAGO R$</span></div>
  ${(d.pagamentos || []).map((p) => `<div class="row"><span>${esc(nomeMeioPagamento(p.tPag, p.xPag))}</span><span>${brl(p.vPag)}</span></div>`).join("")}
  ${(d.troco || 0) > 0 ? `<div class="row"><span>Troco R$</span><span>${brl(d.troco)}</span></div>` : ""}
  ${(t.vTotTrib || 0) > 0 ? `<div class="trib">Informação dos Tributos Totais Incidentes<br>(Lei Federal 12.741/2012) R$ ${brl(t.vTotTrib)}</div>` : ""}
  <div class="sep"></div>
  <div class="c b">Consulte pela Chave de Acesso em</div><div class="c">${esc(d.urlChave)}</div>
  <div class="chave">${esc(chaveEmBlocos(d.chave))}</div>
  <div class="sep"></div>
  <div class="c">${consumidor}</div>${c?.nome ? `<div class="c">${esc(c.nome)}</div>` : ""}${c?.endereco ? `<div class="c">${d.entrega ? "ENTREGA A DOMICÍLIO: " : ""}${esc(c.endereco)}</div>` : ""}
  <div class="c b">NFC-e nº ${esc(d.numero)} Série ${esc(d.serie)} ${esc(dataHoraLocal(d.dhEmi))}${via === "estabelecimento" ? " · Via do Estabelecimento" : ""}</div>
  ${d.protocolo ? `<div class="c">Protocolo de autorização: ${esc(d.protocolo.nProt)}</div><div class="c">Data de autorização: ${esc(dataHoraLocal(d.protocolo.dhRecbto))}</div>` : ""}
  ${(d.numeroCupom || d.pdv || d.operadorNome || d.dataImpressao) ? `<div class="sep"></div>
  ${d.numeroCupom ? `<div class="row"><span>Cupom nº</span><span>${esc(d.numeroCupom)}</span></div>` : ""}
  ${d.pdv ? `<div class="row"><span>PDV</span><span>${esc(d.pdv)}</span></div>` : ""}
  ${(d.operadorNome || d.operadorCodigo) ? `<div class="row"><span>Operador</span><span>${esc(d.operadorNome || "—")}${d.operadorCodigo ? ` (${esc(d.operadorCodigo)})` : ""}</span></div>` : ""}
  ${d.dataImpressao ? `<div class="row"><span>Impresso em</span><span>${esc(dataHoraLocal(d.dataImpressao))}</span></div>` : ""}` : ""}
  ${aviso}
  ${qrDataUrl ? `<img class="qr" alt="QR Code da NFC-e" src="${esc(qrDataUrl)}">` : ""}
  ${d.homologacao ? `<div class="alerta">EMITIDA EM AMBIENTE DE HOMOLOGAÇÃO – SEM VALOR FISCAL</div>` : ""}
  ${d.infAdFisco ? `<div class="c">${esc(d.infAdFisco)}</div>` : ""}
  ${d.xMsg ? `<div class="c">${esc(d.xMsg)}</div>` : ""}
  ${d.infCpl ? `<div class="sep"></div><div class="c">${esc(d.infCpl)}</div>` : ""}
</div>`;
}

export const AVISO_CUPOM_NAO_FISCAL = "NÃO É DOCUMENTO FISCAL";

/**
 * Cupom da tela Venda Balcão: o MESMO layout do DANFE NFC-e (cabeçalho, tabela de itens, totais e pagamentos), sem nada que é
 * da nota: título de documento auxiliar, tributos, chave de acesso, número/série, protocolo e QR Code.
 * @param {object} d { emitente:{cnpj,nome,endereco}, itens:[{cProd,xProd,qCom,uCom,vUnCom,vProd}], totais:{qtdItens,vProd,vAcresc,vDesc,vNF},
 *                     pagamentos:[{forma,valor}], troco, identificacao, dhVenda }
 */
export function htmlCupomSemValorFiscal(d) {
  const e = d.emitente || {};
  const t = d.totais || {};
  const aviso = `<div class="alerta">${AVISO_CUPOM_NAO_FISCAL}</div>`;
  const itens = (d.itens || []).map((it) => `<tr><td>${esc(it.cProd)}</td><td>${esc(it.xProd)}</td><td class="n">${qtd(it.qCom)}</td><td>${esc(it.uCom)}</td><td class="n">${brl(it.vUnCom)}</td><td class="n">${brl(it.vProd)}</td></tr>`).join("");
  const temAjuste = (t.vAcresc || 0) > 0 || (t.vDesc || 0) > 0;
  const cli = d.cliente || null;
  return `<div class="danfe">
  <div class="c">${so(e.cnpj) ? `<div>CNPJ: ${esc(mascaraCnpj(e.cnpj))}</div>` : ""}<div class="b">${esc(e.nome)}</div>${e.endereco ? `<div>${esc(e.endereco)}</div>` : ""}
  <div class="b">${esc(d.titulo || "Cupom de conferência da venda")}</div></div>
  ${aviso}
  <div class="sep"></div>
  <table><thead><tr><th>Código</th><th>Descrição</th><th class="n">Qtde</th><th>Un</th><th class="n">Vl Unit</th><th class="n">Vl Total</th></tr></thead><tbody>${itens}</tbody></table>
  <div class="sep"></div>
  <div class="row"><span>Qtde. total de itens</span><span>${esc(t.qtdItens)}</span></div>
  <div class="row"><span>Valor total R$</span><span>${brl(t.vProd)}</span></div>
  ${(t.vAcresc || 0) > 0 ? `<div class="row"><span>Acréscimos R$</span><span>${brl(t.vAcresc)}</span></div>` : ""}
  ${(t.vDesc || 0) > 0 ? `<div class="row"><span>Desconto R$</span><span>${brl(t.vDesc)}</span></div>` : ""}
  ${temAjuste ? `<div class="row b"><span>Valor a Pagar R$</span><span>${brl(t.vNF)}</span></div>` : ""}
  ${(d.pagamentos || []).length ? `<div class="row b" style="margin-top:1mm"><span>FORMA DE PAGAMENTO</span><span>VALOR PAGO R$</span></div>
  ${d.pagamentos.map((p) => `<div class="row"><span>${esc(p.forma)}</span><span>${brl(p.valor)}</span></div>`).join("")}` : ""}
  ${(d.troco || 0) > 0 ? `<div class="row"><span>Troco R$</span><span>${brl(d.troco)}</span></div>` : ""}
  <div class="sep"></div>
  ${d.identificacao ? `<div class="c">${esc(d.identificacao)}</div>` : ""}${d.dhVenda ? `<div class="c b">Venda em ${esc(dataHoraLocal(d.dhVenda))}</div>` : ""}
  ${cli?.nome || cli?.telefone ? `<div class="sep"></div>${cli.nome ? `<div class="row"><span>Cliente</span><span class="b">${esc(cli.nome)}</span></div>` : ""}${cli.telefone ? `<div class="row"><span>Telefone</span><span>${esc(cli.telefone)}</span></div>` : ""}` : ""}
  ${d.assinatura ? `<div class="assin"><div class="sm c">Confirmo o recebimento dos itens e valores acima — via de controle do estabelecimento.</div><div class="ln"></div><div class="sm c">Assinatura do cliente${cli?.documento ? ` · CPF ${esc(cli.documento)}` : ""}</div></div>` : ""}
  ${aviso}
</div>`;
}

/**
 * Monta os dados da 2ª via "cupom não fiscal" (mesmo layout do DANFE NFC-e) a partir do
 * danfe JÁ AUTORIZADO pela SEFAZ (mesmo objeto usado em `umaVia`/`escreverDanfeNfce`) — reaproveita
 * emitente/itens/totais/pagamentos, só remapeando o formato de pagamento pro esperado por
 * `htmlCupomSemValorFiscal`. Fica com o estabelecimento, assinada pelo cliente, como prova
 * do consumo (cobrar depois, se precisar comprovar algo) — nunca é o documento fiscal em si.
 */
export function dadosSegundaViaNaoFiscal(d, { cliente = null, titulo = "2ª via — comprovante não fiscal" } = {}) {
  return {
    emitente: d.emitente, titulo,
    itens: d.itens || [],
    totais: d.totais || {},
    pagamentos: (d.pagamentos || []).map((p) => ({ forma: nomeMeioPagamento(p.tPag, p.xPag), valor: p.vPag })),
    troco: d.troco || 0,
    identificacao: d.numero ? `Referente à NFC-e nº ${d.numero}` : "",
    dhVenda: d.dhEmi,
    cliente,
    assinatura: true,
  };
}

/** Página completa do cupom sem valor fiscal. `imprimir`: abre o diálogo de impressão ao carregar. */
export function documentoCupomSemValorFiscal(d, { imprimir = false } = {}) {
  const script = imprimir ? `<script>window.onload=function(){window.print();setTimeout(function(){window.close()},400);}</scr` + `ipt>` : "";
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Cupom de conferência</title><style>${CSS_DANFE_NFCE}</style></head><body>${htmlCupomSemValorFiscal(d)}${script}</body></html>`;
}

/** Corpo HTML do DANFE (uma ou duas vias). */
export function htmlDanfeNfce(d, { qrDataUrl = "" } = {}) {
  const lista = vias(d);
  return lista.map((v, i) => `${umaVia(d, qrDataUrl, v)}${i < lista.length - 1 ? '<div class="quebra"></div>' : ""}`).join("");
}

/** Imagem do QR Code (data URL PNG) com margem segura. */
export async function qrCodeDataUrl(texto, gerar) {
  if (!texto) return "";
  const lib = gerar || (await import("qrcode")).default;
  return lib.toDataURL(String(texto), { errorCorrectionLevel: "M", margin: 4, width: 320 });
}

// Botão "Imprimir" visível só na tela (some na folha impressa): usado quando o operador escolheu
// visualizar antes de imprimir, em vez do print() automático ao carregar.
const BARRA_VISUALIZAR = `<div class="pp-barra" style="position:sticky;top:0;z-index:9;display:flex;justify-content:center;padding:6px;background:#012E46"><button onclick="window.print()" style="min-height:38px;padding:0 16px;border-radius:9px;border:0;background:#F38525;color:#012E46;font-weight:700;font-size:13px;cursor:pointer">Imprimir</button></div>`;

/**
 * Escreve o DANFE numa janela já aberta (aberta no clique, por causa do bloqueio de pop-up).
 * `imprimir`: true (padrão) dispara o diálogo de impressão sozinho ao carregar e fecha a janela
 * em seguida — reimpressão e o caminho antigo continuam assim. false: só mostra o cupom para o
 * operador conferir, com um botão "Imprimir" na tela e sem fechar a janela sozinho.
 */
export function escreverDanfeNfce(janela, d, qrDataUrl, { imprimir = true } = {}) {
  const barra = imprimir ? "" : BARRA_VISUALIZAR;
  const script = imprimir ? `<script>window.onload=function(){window.print();setTimeout(function(){window.close()},400);}</scr` + `ipt>` : "";
  janela.document.open();
  janela.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>NFC-e ${esc(d.numero)}</title><style>${CSS_DANFE_NFCE}@media print{.pp-barra{display:none}}</style></head><body>${barra}${htmlDanfeNfce(d, { qrDataUrl })}${script}</body></html>`);
  janela.document.close();
}

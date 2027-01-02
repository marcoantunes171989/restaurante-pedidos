// ════════════════════════════════════════════════════════════
//  DANFE NFC-e em papel de 80 mm (Etapa E8, parte 2).
//  Fonte: Manual de Especificações Técnicas do DANFE NFC-e e QR Code v6.0
//  (mar/2025) e v6.1 (dez/2026: bloco "TRIBUTOS MERAMENTE INFORMATIVOS"), item 3 — divisões I a IX, QR Code centralizado (figura 5),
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

/** Regras de estilo do cupom de 80 mm, uma por linha (o texto final começa e termina com quebra de linha). */
const REGRAS_CSS_DANFE_NFCE = [
  "@page{size:80mm auto;margin:0}",
  "*{box-sizing:border-box}",
  "body{margin:0;font-family:Arial,Helvetica,sans-serif;color:#000;background:#fff}",
  ".danfe{width:80mm;padding:3mm 3mm 6mm;font-size:10px;line-height:1.3}",
  ".c{text-align:center}.b{font-weight:700}.sep{border-top:1px dashed #000;margin:2mm 0}",
  ".alerta{text-align:center;font-weight:700;font-size:11px;border:1px solid #000;padding:1.5mm;margin:2mm 0}",
  "table{width:100%;border-collapse:collapse}th,td{padding:.3mm 0;vertical-align:top}",
  "th{font-size:9px;text-align:left;border-bottom:1px solid #000}",
  ".trib{font-size:9px;text-align:center;margin-top:1mm}",
  "th+th,td+td{padding-left:1.2mm}",
  ".n{text-align:right;white-space:nowrap}",
  ".row{display:flex;justify-content:space-between;gap:2mm}",
  '.chave{font-family:"Courier New",monospace;font-size:10px;text-align:center}',
  ".qr{display:block;margin:2mm auto;width:32mm;height:32mm;image-rendering:pixelated}",
  ".quebra{page-break-after:always;break-after:page}",
  ".sm{font-size:9px}",
  ".assin{margin-top:2mm}.assin .ln{border-bottom:1px solid #000;height:7mm;margin:2mm 3mm 1mm}",
];
export const CSS_DANFE_NFCE = `\n${REGRAS_CSS_DANFE_NFCE.join("\n")}\n`;

// ─── Pedaços de HTML compartilhados ──────────────────────────

/** Faz a janela abrir o diálogo de impressão ao carregar e fechar logo depois (o "</script>" é partido para não encerrar o <script> do navegador). */
const SCRIPT_IMPRIMIR_AO_CARREGAR = `<script>window.onload=function(){window.print();setTimeout(function(){window.close()},400);}</scr` + `ipt>`;

const CABECALHO_TABELA_ITENS = `<table><thead><tr><th>Código</th><th>Descrição</th><th class="n">Qtde</th><th>Un</th><th class="n">Vl Unit</th><th class="n">Vl Total</th></tr></thead>`;

/** Linha de rótulo + valor, nas duas pontas. `classe` (ex.: "b" para negrito) e `estilo` são opcionais. */
function linhaRotuloValor(rotulo, valor, classe = "", estilo = "") {
  const atributoClasse = classe ? `row ${classe}` : "row";
  const atributoEstilo = estilo ? ` style="${estilo}"` : "";
  return `<div class="${atributoClasse}"${atributoEstilo}><span>${rotulo}</span><span>${valor}</span></div>`;
}

/** Uma linha da tabela de itens (igual no DANFE e no cupom sem valor fiscal). */
function linhaDeItem(item) {
  return `<tr><td>${esc(item.cProd)}</td><td>${esc(item.xProd)}</td><td class="n">${qtd(item.qCom)}</td><td>${esc(item.uCom)}</td><td class="n">${brl(item.vUnCom)}</td><td class="n">${brl(item.vProd)}</td></tr>`;
}

const tabelaDeItens = (itens) => `${CABECALHO_TABELA_ITENS}<tbody>${(itens || []).map(linhaDeItem).join("")}</tbody></table>`;

/** Acréscimos, desconto e "Valor a Pagar" (este só quando houve acréscimo ou desconto). Mesmo texto no DANFE e no cupom. */
function linhasDeAjuste(totais) {
  const temAcrescimo = (totais.vAcresc || 0) > 0;
  const temDesconto = (totais.vDesc || 0) > 0;
  return {
    acrescimo: temAcrescimo ? linhaRotuloValor("Acréscimos R$", brl(totais.vAcresc)) : "",
    desconto: temDesconto ? linhaRotuloValor("Desconto R$", brl(totais.vDesc)) : "",
    valorAPagar: temAcrescimo || temDesconto ? linhaRotuloValor("Valor a Pagar R$", brl(totais.vNF), "b") : "",
  };
}

const linhaTroco = (troco) => ((troco || 0) > 0 ? linhaRotuloValor("Troco R$", brl(troco)) : "");

const cabecalhoDeFormasDePagamento = () => linhaRotuloValor("FORMA PAGAMENTO", "VALOR PAGO R$", "b", "margin-top:1mm");

// ─── DANFE NFC-e ─────────────────────────────────────────────

const VIA_CONSUMIDOR = "consumidor";
const VIA_ESTABELECIMENTO = "estabelecimento";

function vias(d) {
  // Contingência: 2ª via fica no estabelecimento até a autorização (item 3.1.8).
  return d.contingencia ? [VIA_CONSUMIDOR, VIA_ESTABELECIMENTO] : [VIA_CONSUMIDOR];
}

/** Linha de identificação do consumidor: CNPJ, CPF, identificação de estrangeiro ou "não identificado". */
function textoDoConsumidor(consumidor) {
  if (consumidor?.cnpj) return `CONSUMIDOR CNPJ: ${esc(mascaraCnpj(consumidor.cnpj))}`;
  if (consumidor?.cpf) return `CONSUMIDOR CPF: ${esc(mascaraCpf(consumidor.cpf))}`;
  if (consumidor?.idEstrangeiro) return `CONSUMIDOR Id. Estrangeiro: ${esc(consumidor.idEstrangeiro)}`;
  return "CONSUMIDOR NÃO IDENTIFICADO";
}

/**
 * Informações de controle do estabelecimento (cupom, PDV, operador, hora da impressão): nunca fazem parte do XML autorizado,
 * por isso saem no fim, depois das nove divisões do manual.
 * Sem nenhuma delas, o bloco inteiro some.
 */
function blocoDeControle(d) {
  if (!(d.numeroCupom || d.pdv || d.operadorNome || d.dataImpressao)) return "";
  const cupom = d.numeroCupom ? linhaRotuloValor("Cupom nº", esc(d.numeroCupom)) : "";
  const pdv = d.pdv ? linhaRotuloValor("PDV", esc(d.pdv)) : "";
  const codigoDoOperador = d.operadorCodigo ? ` (${esc(d.operadorCodigo)})` : "";
  const operador = d.operadorNome || d.operadorCodigo ? linhaRotuloValor("Operador", `${esc(d.operadorNome || "—")}${codigoDoOperador}`) : "";
  const impressao = d.dataImpressao ? linhaRotuloValor("Impresso em", esc(dataHoraLocal(d.dataImpressao))) : "";
  return `<div class="sep"></div>
  ${cupom}
  ${pdv}
  ${operador}
  ${impressao}`;
}

/** IBS, CBS e IS do XML, logo após os pagamentos (manual v6.1). Já estão no preço: nada é somado. Some quando a nota não traz valor (MEI, por exemplo). */
function blocoDeTributosInformativos(tributos) {
  if (!(tributos || []).length) return "";
  return `<div class="sep"></div>
  <div class="c b">TRIBUTOS MERAMENTE INFORMATIVOS</div>
  ${tributos.map((x) => linhaRotuloValor(esc(x.nome), `R$ ${brl(x.valor)}`)).join("")}
  <div class="trib">Valores exibidos apenas para transparência tributária.</div>
  <div class="trib">Não alteram o valor total da NF-e nem o valor a pagar.</div>`;
}

function umaVia(d, qrDataUrl, via) {
  const e = d.emitente || {};
  const t = d.totais || {};
  const c = d.consumidor;
  const aviso = d.contingencia ? `<div class="alerta">EMITIDA EM CONTINGÊNCIA<br>Pendente de autorização</div>` : "";
  const ajuste = linhasDeAjuste(t);
  const nomeDaVia = via === VIA_ESTABELECIMENTO ? "Via do Estabelecimento" : "Via consumidor";
  const sufixoDaVia = d.contingencia ? ` · ${nomeDaVia}` : "";
  const pagamentos = (d.pagamentos || []).map((p) => linhaRotuloValor(esc(nomeMeioPagamento(p.tPag, p.xPag)), brl(p.vPag))).join("");
  const tributos = (t.vTotTrib || 0) > 0
    ? `<div class="trib">Tributos Totais Incidentes (Lei Federal 12.741/2012): R$ ${brl(t.vTotTrib)}</div>`
    : "";
  const protocolo = d.protocolo
    ? `<div class="c">Protocolo de autorização: ${esc(d.protocolo.nProt)}</div><div class="c">Data de autorização: ${esc(dataHoraLocal(d.protocolo.dhRecbto))}</div>`
    : "";
  const nomeDoConsumidor = c?.nome ? `<div class="c">${esc(c.nome)}</div>` : "";
  const enderecoDoConsumidor = c?.endereco ? `<div class="c">${d.entrega ? "ENTREGA A DOMICÍLIO: " : ""}${esc(c.endereco)}</div>` : "";
  const qrCode = qrDataUrl ? `<img class="qr" alt="QR Code da NFC-e" src="${esc(qrDataUrl)}">` : "";
  const homologacao = d.homologacao ? `<div class="alerta">EMITIDA EM AMBIENTE DE HOMOLOGAÇÃO – SEM VALOR FISCAL</div>` : "";
  const infAdFisco = d.infAdFisco ? `<div class="c">${esc(d.infAdFisco)}</div>` : "";
  const mensagem = d.xMsg ? `<div class="c">${esc(d.xMsg)}</div>` : "";
  const infCpl = d.infCpl ? `<div class="sep"></div><div class="c">${esc(d.infCpl)}</div>` : "";
  return `<div class="danfe">
  <div class="c"><div>CNPJ: ${esc(mascaraCnpj(e.cnpj || e.cpf))}</div><div class="b">${esc(e.nome)}</div><div>${esc(e.endereco)}</div>
  <div class="b">Documento Auxiliar da Nota Fiscal de Consumidor Eletrônica</div></div>
  ${aviso}
  <div class="sep"></div>
  ${tabelaDeItens(d.itens)}
  <div class="sep"></div>
  ${linhaRotuloValor("Qtde. total de itens", esc(t.qtdItens))}
  ${linhaRotuloValor("Valor total R$", brl(t.vProd))}
  ${ajuste.acrescimo.replace("Acréscimos R$", "Acréscimos (frete, seguro e outras despesas) R$")}
  ${ajuste.desconto}
  ${linhaRotuloValor("Valor a Pagar R$", brl(t.vNF), "b")}
  ${cabecalhoDeFormasDePagamento()}
  ${pagamentos}
  ${linhaTroco(d.troco)}
  ${blocoDeTributosInformativos(t.tributos)}
  <div class="sep"></div>
  <div class="c b">Consulte pela Chave de Acesso em</div><div class="c">${esc(d.urlChave)}</div>
  <div class="chave">${esc(chaveEmBlocos(d.chave))}</div>
  <div class="sep"></div>
  <div class="c">${textoDoConsumidor(c)}</div>${nomeDoConsumidor}${enderecoDoConsumidor}
  <div class="c b">NFC-e nº ${esc(d.numero)} Série ${esc(d.serie)} ${esc(dataHoraLocal(d.dhEmi))}${sufixoDaVia}</div>
  ${protocolo}
  ${aviso}
  ${qrCode}
  ${homologacao}
  ${infAdFisco}
  ${mensagem}
  ${infCpl}
  ${tributos}
  ${blocoDeControle(d)}
</div>`;
}

/** Corpo HTML do DANFE (uma ou duas vias). */
export function htmlDanfeNfce(d, { qrDataUrl = "" } = {}) {
  const lista = vias(d);
  const ultima = lista.length - 1;
  return lista.map((via, i) => `${umaVia(d, qrDataUrl, via)}${i < ultima ? '<div class="quebra"></div>' : ""}`).join("");
}

// ─── Cupom sem valor fiscal (venda balcão e 2ª via) ──────────

export const AVISO_CUPOM_NAO_FISCAL = "NÃO É DOCUMENTO FISCAL";

/** Formas de pagamento do cupom: cabeçalho + uma linha por forma (some se não houver pagamentos). */
function blocoDePagamentosDoCupom(pagamentos) {
  if (!(pagamentos || []).length) return "";
  return `${cabecalhoDeFormasDePagamento()}
  ${pagamentos.map((p) => linhaRotuloValor(esc(p.forma), brl(p.valor))).join("")}`;
}

/** Nome e telefone do cliente (só quando houver um dos dois). */
function blocoDoCliente(cliente) {
  if (!(cliente?.nome || cliente?.telefone)) return "";
  const nome = cliente.nome ? `<div class="row"><span>Cliente</span><span class="b">${esc(cliente.nome)}</span></div>` : "";
  const telefone = cliente.telefone ? linhaRotuloValor("Telefone", esc(cliente.telefone)) : "";
  return `<div class="sep"></div>${nome}${telefone}`;
}

/** Linhas de assinatura do cliente (2ª via guardada pelo estabelecimento). */
function blocoDeAssinatura(d, cliente) {
  if (!d.assinatura) return "";
  const cpf = cliente?.documento ? ` · CPF ${esc(cliente.documento)}` : "";
  return `<div class="assin"><div class="sm c">Confirmo o recebimento dos itens e valores acima — via de controle do estabelecimento.</div><div class="ln"></div><div class="sm c">Assinatura do cliente${cpf}</div></div>`;
}

/**
 * Cupom da tela Venda Balcão: o MESMO layout do DANFE NFC-e (cabeçalho, tabela de itens, totais e pagamentos), sem nada que é
 * da nota: título de documento auxiliar, tributos, chave de acesso, número/série, protocolo e QR Code.
 * @param {object} d { emitente:{cnpj,nome,endereco}, itens:[{cProd,xProd,qCom,uCom,vUnCom,vProd}], totais:{qtdItens,vProd,vAcresc,vDesc,vNF},
 *                     pagamentos:[{forma,valor}], troco, identificacao, dhVenda }
 */
export function htmlCupomSemValorFiscal(d) {
  const e = d.emitente || {};
  const t = d.totais || {};
  const cliente = d.cliente || null;
  const aviso = `<div class="alerta">${AVISO_CUPOM_NAO_FISCAL}</div>`;
  const ajuste = linhasDeAjuste(t);
  const tituloDoCupom = esc(d.titulo || "Cupom de conferência da venda");
  const linhaDoCnpj = so(e.cnpj) ? `<div>CNPJ: ${esc(mascaraCnpj(e.cnpj))}</div>` : "";
  const linhaDoEndereco = e.endereco ? `<div>${esc(e.endereco)}</div>` : "";
  const identificacao = d.identificacao ? `<div class="c">${esc(d.identificacao)}</div>` : "";
  const dataDaVenda = d.dhVenda ? `<div class="c b">Venda em ${esc(dataHoraLocal(d.dhVenda))}</div>` : "";
  return `<div class="danfe">
  <div class="c">${linhaDoCnpj}<div class="b">${esc(e.nome)}</div>${linhaDoEndereco}
  <div class="b">${tituloDoCupom}</div></div>
  ${aviso}
  <div class="sep"></div>
  ${tabelaDeItens(d.itens)}
  <div class="sep"></div>
  ${linhaRotuloValor("Qtde. total de itens", esc(t.qtdItens))}
  ${linhaRotuloValor("Valor total R$", brl(t.vProd))}
  ${ajuste.acrescimo}
  ${ajuste.desconto}
  ${ajuste.valorAPagar}
  ${blocoDePagamentosDoCupom(d.pagamentos)}
  ${linhaTroco(d.troco)}
  <div class="sep"></div>
  ${identificacao}${dataDaVenda}
  ${blocoDoCliente(cliente)}
  ${blocoDeAssinatura(d, cliente)}
  ${aviso}
</div>`;
}

/** Prepara os dados da 2ª via "cupom não fiscal", que usa o layout do DANFE NFC-e.
 * A origem é o danfe já autorizado pela SEFAZ (o mesmo objeto de `umaVia` e de
 * `escreverDanfeNfce`): emitente, itens e totais seguem como estão e apenas os pagamentos
 * são convertidos para o formato de `htmlCupomSemValorFiscal`. O estabelecimento guarda
 * a via assinada pelo cliente como comprovante de consumo; ela nunca vale como documento fiscal. */
export function dadosSegundaViaNaoFiscal(
  d,
  { cliente = null, titulo = "2ª via — comprovante não fiscal" } = {},
) {
  const emitente = d.emitente;
  const itens = d.itens || [];
  const totais = d.totais || {};
  const troco = d.troco || 0;
  const dhVenda = d.dhEmi;
  const pagamentos = (d.pagamentos || []).map((p) => ({
    forma: nomeMeioPagamento(p.tPag, p.xPag),
    valor: p.vPag,
  }));
  const identificacao = d.numero ? `Referente à NFC-e nº ${d.numero}` : "";
  const via = {
    emitente, titulo,
    itens, totais, pagamentos, troco,
    identificacao, dhVenda,
    cliente, assinatura: true,
  };
  return via;
}

/** Página completa do cupom sem valor fiscal. `imprimir`: abre o diálogo de impressão ao carregar. */
export function documentoCupomSemValorFiscal(d, { imprimir = false } = {}) {
  const script = imprimir ? SCRIPT_IMPRIMIR_AO_CARREGAR : "";
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Cupom de conferência</title><style>${CSS_DANFE_NFCE}</style></head><body>${htmlCupomSemValorFiscal(d)}${script}</body></html>`;
}

// ─── QR Code e janela de impressão ───────────────────────────

/** Imagem do QR Code (data URL PNG) com margem segura. */
export async function qrCodeDataUrl(texto, gerar) {
  if (!texto) return "";
  const biblioteca = gerar || (await import("qrcode")).default;
  return biblioteca.toDataURL(String(texto), { errorCorrectionLevel: "M", margin: 4, width: 320 });
}

// Barra com o botão "Imprimir", visível apenas na tela (a regra de impressão a esconde na folha).
// Entra no modo "visualizar antes de imprimir", no lugar do print() automático.
const BARRA_VISUALIZAR = [
  `<div class="pp-barra" style="position:sticky;top:0;z-index:9;display:flex;justify-content:center;padding:6px;background:#012E46">`,
  `<button onclick="window.print()" style="min-height:38px;padding:0 16px;border-radius:9px;border:0;background:#F38525;color:#012E46;font-weight:700;font-size:13px;cursor:pointer">Imprimir</button>`,
  "</div>",
].join("");

/** Grava o cupom numa janela que já foi aberta pelo clique do operador (assim o
 * navegador não bloqueia o pop-up).
 * Com `imprimir` = true (padrão), o diálogo de impressão abre sozinho ao carregar e a
 * janela se fecha depois, como na reimpressão e no fluxo antigo. Com false, o cupom só é
 * exibido para conferência, com o botão "Imprimir" na tela, e a janela permanece aberta. */
export function escreverDanfeNfce(
  janela,
  d,
  qrDataUrl,
  { imprimir = true } = {},
) {
  const faixaImprimir = imprimir ? "" : BARRA_VISUALIZAR;
  const script = imprimir ? SCRIPT_IMPRIMIR_AO_CARREGAR : "";
  const ocultarBarraNaImpressao = "@media print{.pp-barra{display:none!important}}";
  janela.document.open();
  janela.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>NFC-e ${esc(d.numero)}</title><style>${CSS_DANFE_NFCE}${ocultarBarraNaImpressao}</style></head><body>${faixaImprimir}${htmlDanfeNfce(d, { qrDataUrl })}${script}</body></html>`);
  janela.document.close();
}

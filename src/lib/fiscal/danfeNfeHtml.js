// ════════════════════════════════════════════════════════════
//  DANFE NF-e (modelo 55) em A4 retrato, folhas soltas (Etapa E8, parte 3).
//  Fonte: MOC 7.0 — Anexo II (DANFE e Código de Barras, v7.00):
//   3.1 campos (só o que consta do XML; chave em 11 blocos), 3.1.3 emitente
//   (nome, endereço completo e telefone), 3.1.7 colunas que não podem ser
//   suprimidas, 3.1.8 informações complementares, 3.3.1–3.3.3 supressões
//   permitidas (canhoto, fatura e ISSQN não usados), 3.7 fontes (Times New
//   Roman; rótulos em caixa alta), 3.9.1/3.9.3 campo do protocolo (uso ou
//   EPEC), 3.10.2 número da folha em todas as folhas, item 2 (CODE-128C:
//   ≥ 6 cm × 0,8 cm). "SEM VALOR FISCAL" em homologação (item 3).
//  EPEC: MOC 7.0 Visão Geral 3.3.4 — duas vias, protocolo do EPEC, motivo e
//  hora da contingência e a expressão obrigatória.
//  IBS/CBS/Imposto Seletivo (Reforma Tributária, NT 2026.010 v1.10): CRT no
//  quadro do emitente (em toda nota), campo reservado do regime de apuração do IBS/CBS
//  (sem tag definida ainda — a NT manda não imprimir nada nele até uma nota
//  técnica futura definir a origem do dado), quadro "Total do IBS/CBS/IS"
//  logo após o cálculo do ICMS/IPI, e detalhamento por item. Só aparece
//  quando o XML já traz os grupos IBSCBS/IS (nota sem a Reforma não muda).
// ════════════════════════════════════════════════════════════

import { svgCode128c } from "./code128c.js";
import { mascaraCnpj, mascaraCpf, chaveEmBlocos, dataHoraLocal } from "./danfeNfceHtml.js";
import { rotuloCrt } from "../emitenteFiscalService.js";

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const brl = (v) => (Number(v) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qtd = (v) => (Number(v) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 4 });
const doc = (cnpj, cpf) => (cnpj ? mascaraCnpj(cnpj) : cpf ? mascaraCpf(cpf) : "");
const cep = (v) => { const s = String(v || "").replace(/\D/g, ""); return s.length === 8 ? `${s.slice(0, 5)}-${s.slice(5)}` : s; };
const data = (iso) => dataHoraLocal(iso).slice(0, 10);
const hora = (iso) => dataHoraLocal(iso).slice(11);

export const EXPRESSAO_EPEC = "DANFE impresso em contingência - EPEC regularmente recebida pela Receita Federal do Brasil";
export const ITENS_POR_FOLHA = 22;
// O quadro da chave tem 79 mm úteis (84/196 dos 190 mm, menos as margens): com os 85 mm padrão as barras finais saíam cortadas e o leitor não lia.
export const LARGURA_BARRAS_MM = 78;
const FRETE = { 0: "0 - Remetente (CIF)", 1: "1 - Destinatário (FOB)", 2: "2 - Terceiros", 3: "3 - Próprio Remetente", 4: "4 - Próprio Destinatário", 9: "9 - Sem Ocorrência de Transporte" };

export const CSS_DANFE_NFE = `
@page{size:A4 portrait;margin:10mm}
*{box-sizing:border-box}
body{margin:0;background:#fff;color:#000;font-family:"Times New Roman",Times,serif}
.folha{width:100%;min-height:275mm;display:flex;flex-direction:column;font-size:10pt}
.folha{padding-right:.3mm}
.itensbox{flex:1 1 auto;display:flex;flex-direction:column;min-height:40mm}
.itensbox table.itens{flex:1 1 auto}
.fill td{border-bottom:0!important}
@media screen{body{background:#e5e7eb;padding:6mm 0}.folha{width:190mm;margin:0 auto 6mm;background:#fff;padding:10mm;min-height:297mm;box-shadow:0 1px 6px rgba(0,0,0,.25)}}
.folha+.folha,.via+.via{page-break-before:always;break-before:page}
.bloco{font-size:6pt;font-weight:700;text-transform:uppercase;margin:1.2mm 0 .3mm}
.g{display:grid;border:1px solid #000;border-bottom:0;border-right:0}
.c{border-right:1px solid #000;border-bottom:1px solid #000;padding:.4mm 1mm;min-height:7mm;overflow:hidden}
.r{display:block;font-size:6pt;text-transform:uppercase}
.v{display:block;font-size:10pt;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.n{text-align:right}
.v.longo{font-size:8pt;line-height:1.1;white-space:normal;overflow-wrap:anywhere}
.emit .nome{font-size:12pt;font-weight:700}.emit .end{font-size:8pt;font-weight:700}
.danfe{text-align:center}.danfe .t{font-size:12pt;font-weight:700}.danfe .s{font-size:8pt}.danfe .b{font-size:10pt;font-weight:700}
.chave{font-weight:700;font-size:10pt;letter-spacing:.2mm}
table.itens{width:100%;border-collapse:collapse;font-size:6.5pt}
table.itens th{font-size:5.5pt;text-transform:uppercase;border:1px solid #000;padding:.3mm .5mm;font-weight:700}
table.itens td{border-left:1px solid #000;border-right:1px solid #000;border-bottom:1px solid #000;padding:.3mm .5mm;vertical-align:top}
.adic{font-size:7pt;white-space:pre-wrap}
.ibscbs{font-size:5.5pt;font-style:italic}
.marca{font-size:10pt;font-weight:700;text-align:center;border:1px solid #000;padding:1mm;margin-top:1mm}
`;

function campo(rotulo, valor, extra = "") {
  return `<div class="c ${extra}"><span class="r">${esc(rotulo)}</span><span class="v">${esc(valor)}</span></div>`;
}

// Textos que não podem sair cortados (nome do destinatário, até 60 caracteres no leiaute; modalidade do frete): acima do
// limite, letra menor e quebra de linha em vez de reticências.
function campoLongo(rotulo, valor, limite = 40) {
  const longo = String(valor ?? "").length > limite ? " longo" : "";
  return `<div class="c"><span class="r">${esc(rotulo)}</span><span class="v${longo}">${esc(valor)}</span></div>`;
}

function cabecalho(d, folha, total) {
  const e = d.emitente || {}, en = e.ender || {};
  const end1 = [[en.xLgr, en.nro].filter(Boolean).join(", "), en.xCpl].filter(Boolean).join(" - ");
  const end2 = [en.xBairro, cep(en.CEP)].filter(Boolean).join(" - ");
  const end3 = [en.xMun, en.UF].filter(Boolean).join(" - ") + (en.fone ? ` · Fone: ${en.fone}` : "");
  const protRotulo = d.epec ? "PROTOCOLO DE AUTORIZAÇÃO DO EPEC" : "PROTOCOLO DE AUTORIZAÇÃO DE USO";
  const prot = d.epec ? `${d.epec.nProt} ${dataHoraLocal(d.epec.dhRegistro)}`.trim() : d.protocolo ? `${d.protocolo.nProt} ${dataHoraLocal(d.protocolo.dhRecbto)}` : "";
  return `
  <div class="g" style="grid-template-columns:78fr 34fr 84fr">
    <div class="c emit" style="min-height:30mm"><span class="r">Identificação do emitente</span>
      <div class="nome">${esc(e.nome)}</div><div class="end">${esc(end1)}</div><div class="end">${esc(end2)}</div><div class="end">${esc(end3)}</div></div>
    <div class="c danfe"><div class="t">DANFE</div><div class="s">DOCUMENTO AUXILIAR DA NOTA FISCAL ELETRÔNICA</div>
      <div class="s" style="margin-top:1mm">0 - ENTRADA<br>1 - SAÍDA <span class="b" style="border:1px solid #000;padding:0 1.5mm">${esc(d.tpNF)}</span></div>
      <div class="b" style="margin-top:1mm">Nº ${esc(String(d.numero).padStart(9, "0").replace(/(\d{3})(\d{3})(\d{3})/, "$1.$2.$3"))}</div>
      <div class="b">SÉRIE ${esc(String(d.serie).padStart(3, "0"))}</div><div class="b">FOLHA ${folha}/${total}</div></div>
    <div class="c" style="text-align:center">
      <div style="margin:1mm auto">${svgCode128c(d.chave, { larguraMm: LARGURA_BARRAS_MM })}</div>
      <span class="r">Chave de acesso</span><div class="chave">${esc(chaveEmBlocos(d.chave))}</div>
      <div style="font-size:8pt;margin-top:1mm">Consulta de autenticidade no portal nacional da NF-e www.nfe.fazenda.gov.br/portal ou no site da Sefaz Autorizadora</div></div>
  </div>
  <div class="g" style="grid-template-columns:112fr 84fr">${campo("Natureza da operação", d.natOp)}${campo(protRotulo, prot)}</div>
  <div class="g" style="grid-template-columns:65fr 65fr 66fr">${campo("Inscrição estadual", e.ie)}${campo("Insc. estadual do subst. trib.", e.iest || "")}${campo("CNPJ", doc(e.cnpj, e.cpf))}</div>
  <div class="g" style="grid-template-columns:98fr 98fr">${campo("Código do Regime Tributário (CRT)", rotuloCrt(e.crt))}${campo("Tipo de regime de apuração do IBS e da CBS", "")}</div>`;
}

function destinatario(d) {
  const x = d.destinatario || {}, en = x.ender || {};
  return `<div class="bloco">Destinatário / remetente</div>
  <div class="g" style="grid-template-columns:118fr 46fr 32fr">${campoLongo("Nome / razão social", x.nome)}${campo("CNPJ / CPF", doc(x.cnpj, x.cpf))}${campo("Data da emissão", data(d.dhEmi))}</div>
  <div class="g" style="grid-template-columns:90fr 48fr 26fr 32fr">${campo("Endereço", [[en.xLgr, en.nro].filter(Boolean).join(", "), en.xCpl].filter(Boolean).join(" - "))}${campo("Bairro / distrito", en.xBairro)}${campo("CEP", cep(en.CEP))}${campo("Data da saída/entrada", d.dhSaiEnt ? data(d.dhSaiEnt) : "")}</div>
  <div class="g" style="grid-template-columns:78fr 38fr 12fr 36fr 32fr">${campo("Município", en.xMun)}${campo("Fone / fax", en.fone || "")}${campo("UF", en.UF)}${campo("Inscrição estadual", x.ie || "")}${campo("Hora da saída/entrada", d.dhSaiEnt ? hora(d.dhSaiEnt) : "")}</div>`;
}

function imposto(d) {
  const t = d.totais || {};
  return `<div class="bloco">Cálculo do imposto</div>
  <div class="g" style="grid-template-columns:repeat(5,1fr) 1fr">${campo("Base de cálc. do ICMS", brl(t.vBC), "n")}${campo("Valor do ICMS", brl(t.vICMS), "n")}${campo("Base de cálc. ICMS S.T.", brl(t.vBCST), "n")}${campo("Valor do ICMS subst.", brl(t.vST), "n")}${campo("Valor total dos produtos", brl(t.vProd), "n")}<div class="c" style="border:0"></div></div>
  <div class="g" style="grid-template-columns:repeat(6,1fr)">${campo("Valor do frete", brl(t.vFrete), "n")}${campo("Valor do seguro", brl(t.vSeg), "n")}${campo("Desconto", brl(t.vDesc), "n")}${campo("Outras despesas", brl(t.vOutro), "n")}${campo("Valor do IPI", brl(t.vIPI), "n")}${campo("Valor total da nota", brl(t.vNF), "n")}</div>
  <div class="bloco">Transportador / volumes transportados</div>
  <div class="g" style="grid-template-columns:90fr 56fr 50fr">${campo("Nome / razão social", "")}${campoLongo("Frete por conta", FRETE[d.modFrete] || d.modFrete || "", 24)}${campo("CNPJ / CPF", "")}</div>`;
}

// Quadro novo "Total do IBS/CBS/IS" (NT 2026.010), logo após o cálculo do ICMS/IPI — só quando o XML traz os grupos.
function totalIbsCbsIs(x) {
  if (!x) return "";
  const campos = [campo("Base de cálc. do IBS/CBS", brl(x.vBCIBSCBS), "n"), campo("Valor do IBS (UF)", brl(x.vIBSUF), "n"),
    campo("Valor do IBS (Município)", brl(x.vIBSMun), "n"), campo("Valor total do IBS", brl(x.vIBS), "n"), campo("Valor da CBS", brl(x.vCBS), "n")];
  if (x.sn) campos.push(campo("Valor do IBS (Simples)", brl(x.sn.vIBSSN), "n"), campo("Valor da CBS (Simples)", brl(x.sn.vCBSSN), "n"));
  if (x.vIS) campos.push(campo("Valor do Imposto Seletivo", brl(x.vIS), "n"));
  if (x.mono) campos.push(campo("IBS monofásico", brl(x.mono.vIBSMono), "n"), campo("CBS monofásica", brl(x.mono.vCBSMono), "n"),
    campo("IBS monofásico (retenção)", brl(x.mono.vIBSMonoReten), "n"), campo("CBS monofásica (retenção)", brl(x.mono.vCBSMonoReten), "n"));
  return `<div class="bloco">Total do IBS/CBS/IS</div>
  <div class="g" style="grid-template-columns:repeat(${campos.length},1fr)">${campos.join("")}</div>`;
}

// Item: linha de detalhamento do IBS/CBS/IS (NT 2026.010) — só quando o item tem o grupo.
function detalheIbsCbsIs(it) {
  const partes = [];
  if (it.ibscbs) {
    partes.push(`cClassTrib ${it.ibscbs.cClassTrib}`);
    if (it.ibscbs.sn) {
      const { pIBSSN, vIBSSN, pCBSSN, vCBSSN } = it.ibscbs.sn;
      partes.push(`IBS ${pIBSSN}% R$ ${brl(vIBSSN)}`, `CBS ${pCBSSN}% R$ ${brl(vCBSSN)}`);
    } else if (it.ibscbs.regular) {
      const { ibsUF, ibsMun, cbs } = it.ibscbs.regular;
      partes.push(`IBS UF ${ibsUF.p}% R$ ${brl(ibsUF.v)}`, `IBS Mun. ${ibsMun.p}% R$ ${brl(ibsMun.v)}`, `CBS ${cbs.p}% R$ ${brl(cbs.v)}`);
    }
  }
  if (it.is) partes.push(`IS ${it.is.p}% R$ ${brl(it.is.v)}`);
  return partes.length ? `<br><span class="ibscbs">${esc(partes.join(" · "))}</span>` : "";
}

function itens(lista) {
  const linhas = lista.map((it) => `<tr><td>${esc(it.cProd)}</td><td>${esc(it.xProd)}${it.infAdProd ? `<br><i>${esc(it.infAdProd)}</i>` : ""}${detalheIbsCbsIs(it)}</td><td>${esc(it.NCM)}</td><td>${esc(it.cst)}</td><td>${esc(it.CFOP)}</td><td>${esc(it.uCom)}</td><td class="n">${qtd(it.qCom)}</td><td class="n">${brl(it.vUnCom)}</td><td class="n">${brl(it.vProd)}</td><td class="n">${brl(it.vBC)}</td><td class="n">${brl(it.vICMS)}</td><td class="n">${brl(it.vIPI)}</td><td class="n">${brl(it.pICMS)}</td><td class="n">${brl(it.pIPI)}</td></tr>`).join("");
  const cst = lista.some((it) => it.csosn) ? "O/CSOSN" : "O/CST";
  return `<div class="bloco">Dados dos produtos / serviços</div>
  <div class="itensbox"><table class="itens" style="height:100%"><thead><tr><th>Código</th><th>Descrição do produto / serviço</th><th>NCM/SH</th><th>${cst}</th><th>CFOP</th><th>Un</th><th>Quant.</th><th>Valor unit.</th><th>Valor total</th><th>BC ICMS</th><th>Valor ICMS</th><th>Valor IPI</th><th>Alíq. ICMS</th><th>Alíq. IPI</th></tr></thead><tbody>${linhas}<tr class="fill" style="height:100%">${"<td></td>".repeat(14)}</tr></tbody></table></div>`;
}

function adicionais(d) {
  const linhas = [];
  if (d.homologacao) linhas.push("EMITIDA EM AMBIENTE DE HOMOLOGAÇÃO - SEM VALOR FISCAL");
  if (d.epec) {
    linhas.push(EXPRESSAO_EPEC);
    if (d.dhCont || d.xJust) linhas.push(`Entrada em contingência: ${dataHoraLocal(d.dhCont)}${d.xJust ? ` - Motivo: ${d.xJust}` : ""}`);
  }
  if (d.infAdFisco) linhas.push(d.infAdFisco);
  if (d.infCpl) linhas.push(d.infCpl);
  return `<div class="bloco">Dados adicionais</div>
  <div class="g" style="grid-template-columns:130fr 66fr"><div class="c" style="min-height:28mm"><span class="r">Informações complementares</span><div class="adic">${esc(linhas.join("\n"))}</div></div><div class="c"><span class="r">Reservado ao fisco</span></div></div>`;
}

// Quantas linhas um texto ocupa (estimativa folgada, em letras maiúsculas).
const linhasDe = (textoLivre, porLinha) => String(textoLivre || "").split("\n").reduce((n, t) => n + Math.ceil(t.length / porLinha), 0);
const ALTURA_LINHA_MM = 2.8;
const alturaDoItem = (it) => 0.7 + ALTURA_LINHA_MM * (Math.max(1, linhasDe(it.xProd, 40)) + linhasDe(it.infAdProd, 44) + (it.ibscbs || it.is ? 2 : 0));
/** Altura livre para os itens na folha A4: diminui com o quadro de IBS/CBS, a contingência e as informações complementares longas. */
function alturaParaItens(d) {
  const linhasExtras = Math.max(0, linhasDe(d.infCpl, 95) + linhasDe(d.infAdFisco, 95) + (d.homologacao ? 1 : 0) + (d.epec ? 5 : 0) - 8);
  return 98 - (d.ibsCbsIs ? 20 : 0) - (d.epec ? 7 : 0) - linhasExtras * 3;
}

/** Separa os itens por folha, pela altura e no máximo ITENS_POR_FOLHA: item que não cabe empurrava uma folha sem cabeçalho. */
export function itensPorFolha(d) {
  const limite = alturaParaItens(d);
  const lotes = [[]];
  let usada = 0;
  for (const it of d.itens || []) {
    const h = alturaDoItem(it);
    const atual = lotes[lotes.length - 1];
    if (atual.length && (usada + h > limite || atual.length >= ITENS_POR_FOLHA)) { lotes.push([it]); usada = h; }
    else { atual.push(it); usada += h; }
  }
  return lotes;
}

/** Corpo HTML do DANFE (uma via; EPEC = duas vias). */
export function htmlDanfeNfe(d) {
  const lotes = itensPorFolha(d);
  const via = (nomeVia) => `<div class="via">${lotes.map((lote, i) => `<div class="folha">
    ${cabecalho(d, i + 1, lotes.length)}
    ${destinatario(d)}${imposto(d)}${totalIbsCbsIs(d.ibsCbsIs)}${itens(lote)}${adicionais(d)}
    ${d.epec ? `<div class="marca">CONTINGÊNCIA EPEC · ${esc(nomeVia)}</div>` : ""}
    ${d.homologacao ? `<div class="marca">SEM VALOR FISCAL</div>` : ""}
  </div>`).join("")}</div>`;
  return d.epec ? via("Via do destinatário") + via("Via do emitente") : via("");
}

// Faz a janela abrir o diálogo de impressão ao carregar (o "</script>" é partido para não encerrar o <script> do navegador).
const SCRIPT_IMPRIMIR_AO_CARREGAR = `<script>window.onload=function(){window.print();}</scr` + `ipt>`;
// Regra de estilo que esconde a barra de "Imprimir" na folha impressa.
const OCULTAR_BARRA_NA_IMPRESSAO = "@media print{.pp-barra{display:none!important}}";

// Barra com o botão "Imprimir", visível apenas na tela (a regra de impressão a esconde na folha).
// Entra no modo "visualizar antes de imprimir", no lugar do print() automático.
const BARRA_VISUALIZAR = [
  `<div class="pp-barra" style="position:sticky;top:0;z-index:9;display:flex;justify-content:center;padding:8px;background:#012E46">`,
  `<button onclick="window.print()" style="min-height:40px;padding:0 18px;border-radius:10px;border:0;background:#F38525;color:#012E46;font-weight:700;font-size:14px;cursor:pointer">Imprimir</button>`,
  "</div>",
].join("");

/** Grava o DANFE numa janela que já foi aberta pelo clique do operador.
 * Com `imprimir` = true (padrão), o diálogo de impressão abre sozinho quando a página
 * carrega, como na reimpressão e no fluxo antigo. Com false, o DANFE só é exibido para
 * conferência e o operador decide quando imprimir, pelo botão "Imprimir" da barra. */
export function escreverDanfeNfe(
  janela,
  d,
  { imprimir = true } = {},
) {
  const faixaImprimir = imprimir ? "" : BARRA_VISUALIZAR;
  const script = imprimir ? SCRIPT_IMPRIMIR_AO_CARREGAR : "";
  janela.document.open();
  janela.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>NF-e ${esc(d.numero)}</title><style>${CSS_DANFE_NFE}${OCULTAR_BARRA_NA_IMPRESSAO}</style></head><body>${faixaImprimir}${htmlDanfeNfe(d)}${script}</body></html>`);
  janela.document.close();
}

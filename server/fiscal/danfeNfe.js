// ════════════════════════════════════════════════════════════
//  DANFE NF-e (modelo 55), A4 retrato (Etapa E8, parte 3) — dados para
//  impressão tirados do XML guardado da nota.
//  Fonte: MOC 7.0 — Anexo II (DANFE e Código de Barras): item 3.1 (só o que
//  consta do XML), 3.9.1 (normal e SVC: protocolo de autorização de uso),
//  3.9.3 (EPEC: protocolo de autorização do EPEC); MOC 7.0 — Visão Geral,
//  3.3.4 (EPEC: protocolo, motivo e hora da contingência; duas vias e a
//  expressão "DANFE impresso em contingência - EPEC regularmente recebida
//  pela Receita Federal do Brasil").
//  IBS/CBS/Imposto Seletivo (Reforma Tributária, NT 2026.010): totais e dados
//  por item lidos dos grupos IBSCBS/IS (leiaute NFe v4.00 — DFeTiposBasicos:
//  TTribNFe, TIS, TISTot, TIBSCBSMonoTot). O que não consta do XML volta null,
//  e o DANFE deixa em branco (item 4.4: não criar nem inferir dado).
// ════════════════════════════════════════════════════════════

import { precoComercialDoItem, tributosPorFora } from "./precoComercial.js";

const ENT = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'" };
const desc = (v) => (v == null ? null : String(v).replace(/&(amp|lt|gt|quot|apos);/g, (m) => ENT[m]));
const bloco = (xml, n) => (new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`).exec(xml || "") || [])[1] || "";
const blocos = (xml, n) => [...String(xml || "").matchAll(new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`, "g"))].map((m) => m[1]);
const de = (xml, n) => desc((new RegExp(`<${n}>([\\s\\S]*?)</${n}>`).exec(xml || "") || [])[1] ?? null);
const num = (v) => (v == null || v === "" ? 0 : Number(v));
// Mantém a diferença entre "zero no XML" (imprime 0,00) e "não consta do XML" (fica em branco).
const numOuNulo = (v) => (v == null || v === "" ? null : Number(v));

function endereco(xml) {
  return { xLgr: de(xml, "xLgr"), nro: de(xml, "nro"), xCpl: de(xml, "xCpl"), xBairro: de(xml, "xBairro"),
    xMun: de(xml, "xMun"), UF: de(xml, "UF"), CEP: de(xml, "CEP"), fone: de(xml, "fone") };
}

// Alíquota efetiva (gRed/pAliqEfet) quando a redução estiver informada; senão a alíquota cheia do grupo.
function aliquotaImpressa(grupo, pTag) {
  const red = bloco(grupo, "gRed");
  return red ? num(de(red, "pAliqEfet")) : num(de(grupo, pTag));
}

// Item: grupo IBSCBS (NT 2026.010) — Simples Nacional (gTribSN) ou regime regular (gIBSCBS).
function ibsCbsDoItem(impostoXml) {
  const g = bloco(impostoXml, "IBSCBS");
  if (!g) return null;
  const cClassTrib = de(g, "cClassTrib");
  // Simples: CRT 1 só com o gTribSN; CRT 2 com o gTribSN (CBS) e o gIBSCBS (IBS).
  const snXml = bloco(g, "gTribSN");
  let sn = null;
  if (snXml) {
    const ibsSn = bloco(snXml, "gIBSSN"), cbsSn = bloco(snXml, "gCBSSN");
    sn = { pIBSSN: numOuNulo(de(ibsSn, "pIBSSN")), vIBSSN: numOuNulo(de(ibsSn, "vIBSSN")),
      pCBSSN: num(de(cbsSn, "pCBSSN")), vCBSSN: num(de(cbsSn, "vCBSSN")) };
  }
  const reg = bloco(g, "gIBSCBS");
  if (!reg) return { cClassTrib, ...(sn ? { sn } : {}) }; // imune, isento, monofásico: só a classificação
  const ibsUF = bloco(reg, "gIBSUF"), ibsMun = bloco(reg, "gIBSMun"), cbs = bloco(reg, "gCBS");
  return { cClassTrib, ...(sn ? { sn } : {}), regular: {
    vBC: num(de(reg, "vBC")),
    ibsUF: { p: aliquotaImpressa(ibsUF, "pIBSUF"), v: num(de(ibsUF, "vIBSUF")) },
    ibsMun: { p: aliquotaImpressa(ibsMun, "pIBSMun"), v: num(de(ibsMun, "vIBSMun")) },
    vIBS: num(de(reg, "vIBS")),
    cbs: { p: aliquotaImpressa(cbs, "pCBS"), v: num(de(cbs, "vCBS")) },
  } };
}

// Item: grupo IS — Imposto Seletivo (NT 2026.010).
function isDoItem(impostoXml) {
  const g = bloco(impostoXml, "IS");
  if (!g) return null;
  const adRem = de(g, "adRemIS"); // alíquota em reais por unidade: a base é a quantidade tributada
  return { vBC: numOuNulo(de(g, "vBCIS") ?? (adRem != null ? de(g, "qTrib") : null)), p: numOuNulo(adRem ?? de(g, "pIS")),
    adRem: adRem != null, v: numOuNulo(de(g, "vIS")) };
}

// Totais: quadro novo "Total do IBS/CBS/IS" (IBSCBSTot) e ISTot — leiaute NFe v4.00 TIBSCBSMonoTot/TISTot.
function totaisIbsCbsIs(totalXml) {
  const ibsTot = bloco(totalXml, "IBSCBSTot");
  const isTot = bloco(totalXml, "ISTot");
  if (!ibsTot && !isTot) return null;
  const gIBS = bloco(ibsTot, "gIBS"), gCBS = bloco(ibsTot, "gCBS"), gMono = bloco(ibsTot, "gMono"), gTribSN = bloco(ibsTot, "gTribSN");
  return {
    vIBSUF: numOuNulo(de(bloco(gIBS, "gIBSUF"), "vIBSUF")), vIBSMun: numOuNulo(de(bloco(gIBS, "gIBSMun"), "vIBSMun")),
    vCBS: numOuNulo(de(gCBS, "vCBS")), vIS: numOuNulo(de(isTot, "vIS")),
    mono: gMono ? { vIBSMono: num(de(gMono, "vIBSMono")), vCBSMono: num(de(gMono, "vCBSMono")),
      vIBSMonoReten: num(de(gMono, "vIBSMonoReten")), vCBSMonoReten: num(de(gMono, "vCBSMonoReten")) } : null,
    sn: gTribSN ? { vIBSSN: gCBS || gIBS ? num(de(gTribSN, "vIBSSN")) || null : num(de(gTribSN, "vIBSSN")), vCBSSN: num(de(gTribSN, "vCBSSN")) } : null,
  };
}

// Transportador e volumes: o que constar do XML (o grupo é facultativo no DANFE).
function transporte(infXml) {
  const g = bloco(infXml, "transp"), x = bloco(g, "transporta"), veic = bloco(g, "veicTransp");
  return {
    modFrete: de(g, "modFrete"),
    transportador: x ? { cnpj: de(x, "CNPJ"), cpf: de(x, "CPF"), nome: de(x, "xNome"), ie: de(x, "IE"), endereco: de(x, "xEnder"), mun: de(x, "xMun"), UF: de(x, "UF") } : null,
    veiculo: veic ? { placa: de(veic, "placa"), UF: de(veic, "UF"), antt: de(veic, "RNTC") } : null,
    volumes: blocos(g, "vol").map((v) => ({ qVol: de(v, "qVol"), esp: de(v, "esp"), marca: de(v, "marca"), nVol: de(v, "nVol"),
      pesoB: numOuNulo(de(v, "pesoB")), pesoL: numOuNulo(de(v, "pesoL")) })),
  };
}

// Totais que só vão ao papel quando existem na nota (NT 2026.010, item 4.4): FCP, DIFAL e ICMS monofásico.
const TOTAIS_CONDICIONADOS = ["vFCP", "vFCPST", "vICMSUFDest", "vFCPUFDest", "qBCMono", "vICMSMono", "qBCMonoReten", "vICMSMonoReten"];

/**
 * @param {object} p
 * @param {string} p.xml        XML guardado (nfeProc autorizado ou NFe de contingência EPEC).
 * @param {object} p.documento  metadados da nota (migration 185), com epec_protocolo/epec_dh_registro.
 * @param {string} p.fonte      'autorizada' | 'contingencia'
 */
export function dadosDanfeNfe({ xml, documento = {}, fonte } = {}) {
  const x = String(xml || "");
  const inf = bloco(x, "infNFe");
  const ide = bloco(inf, "ide");
  if (de(ide, "mod") !== "55") throw new Error("DANFE A4 só para o modelo 55.");
  const chave = (/<infNFe[^>]*\sId="NFe([0-9A-Z]{44})"/.exec(x) || [])[1];
  if (!chave) throw new Error("XML sem chave de acesso.");
  const tpEmis = Number(de(ide, "tpEmis") || 1);
  const prot = bloco(x, "infProt");
  const autorizada = fonte === "autorizada" && de(prot, "cStat") === "100";
  // Sem autorização, só o EPEC registrado permite imprimir (NT 2014.001).
  const epec = !autorizada && tpEmis === 4 && documento.epec_protocolo
    ? { nProt: String(documento.epec_protocolo), dhRegistro: documento.epec_dh_registro || null } : null;
  if (!autorizada && !epec) throw new Error("NF-e sem autorização de uso (nem EPEC registrado): não pode ser impressa.");

  const emit = bloco(inf, "emit"), dest = bloco(inf, "dest");
  const totalXml = bloco(inf, "total"), tot = bloco(totalXml, "ICMSTot");
  const infAdic = bloco(inf, "infAdic");
  const ibsCbsIs = totaisIbsCbsIs(totalXml);
  const porFora = tributosPorFora(totalXml);
  const itens = blocos(inf, "det").map((d) => {
    const imp = bloco(d, "imposto");
    const p = bloco(d, "prod"), icms = bloco(imp, "ICMS"), ipi = bloco(imp, "IPI");
    return {
      cProd: de(p, "cProd"), xProd: de(p, "xProd"), NCM: de(p, "NCM"), CFOP: de(p, "CFOP"), uCom: de(p, "uCom"),
      qCom: num(de(p, "qCom")), // Preço comercial (NT 2026.010 v1.10): com IBS e CBS por fora, o do XML mais os tributos do item.
      ...precoComercialDoItem(d, porFora > 0), vDesc: num(de(p, "vDesc")),
      cst: de(icms, "CSOSN") ? `${de(icms, "orig") ?? ""}${de(icms, "CSOSN")}` : `${de(icms, "orig") ?? ""}${de(icms, "CST") ?? ""}`,
      csosn: !!de(icms, "CSOSN"),
      vBC: numOuNulo(de(icms, "vBC")), vICMS: numOuNulo(de(icms, "vICMS")), pICMS: numOuNulo(de(icms, "pICMS")),
      vBCIPI: numOuNulo(de(ipi, "vBC")), vIPI: numOuNulo(de(ipi, "vIPI")), pIPI: numOuNulo(de(ipi, "pIPI")), infAdProd: de(d, "infAdProd"),
      ibscbs: ibsCbsDoItem(imp), is: isDoItem(imp),
    };
  });

  return {
    chave, tpEmis, numero: Number(de(ide, "nNF")), serie: Number(de(ide, "serie")), tpNF: de(ide, "tpNF"),
    natOp: de(ide, "natOp"), dhEmi: de(ide, "dhEmi"), dhSaiEnt: de(ide, "dhSaiEnt"),
    dhCont: de(ide, "dhCont"), xJust: de(ide, "xJust"),
    homologacao: de(ide, "tpAmb") === "2",
    emitente: { cnpj: de(emit, "CNPJ"), cpf: de(emit, "CPF"), nome: de(emit, "xNome"), fantasia: de(emit, "xFant"),
      ie: de(emit, "IE"), iest: de(emit, "IEST"), crt: de(emit, "CRT"), ender: endereco(bloco(emit, "enderEmit")) },
    destinatario: { cnpj: de(dest, "CNPJ"), cpf: de(dest, "CPF"), nome: de(dest, "xNome"), ie: de(dest, "IE"),
      ender: endereco(bloco(dest, "enderDest")) },
    totais: {
      vBC: num(de(tot, "vBC")), vICMS: num(de(tot, "vICMS")), vBCST: num(de(tot, "vBCST")), vST: num(de(tot, "vST")),
      vProd: de(totalXml, "vProdFinalTot") ? num(de(totalXml, "vProdFinalTot")) : Math.round((num(de(tot, "vProd")) + porFora) * 100) / 100, vFrete: num(de(tot, "vFrete")), vSeg: num(de(tot, "vSeg")), vDesc: num(de(tot, "vDesc")),
      vOutro: num(de(tot, "vOutro")), vIPI: num(de(tot, "vIPI")), vNF: num(de(totalXml, "vNFTot") ?? de(tot, "vNF")),
      condicionados: Object.fromEntries(TOTAIS_CONDICIONADOS.map((n) => [n, num(de(tot, n))]).filter(([, v]) => v > 0)),
    },
    transporte: transporte(inf),
    itens,
    ibsCbsIs,
    infAdFisco: de(infAdic, "infAdFisco"), infCpl: de(infAdic, "infCpl"),
    protocolo: autorizada ? { nProt: de(prot, "nProt"), dhRecbto: de(prot, "dhRecbto") } : null,
    epec,
    documentoId: documento.id ?? null,
  };
}

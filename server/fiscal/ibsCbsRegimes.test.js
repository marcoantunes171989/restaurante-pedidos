// @vitest-environment node
// Nota completa por regime: gera o XML pelo caminho da venda, valida no schema oficial e refaz as contas da SEFAZ a partir do XML.
import { describe, it, expect } from "vitest";
import { montarVendaFiscal } from "../../src/lib/fiscal/vendaFiscal.js";
import { dadosNFeDaVenda } from "../../src/lib/fiscal/nfeDaVenda.js";
import { validarAntesDeEmitir } from "../../src/lib/fiscal/validacaoPreEmissao.js";
import { montarXmlNFe } from "../../src/lib/fiscal/nfeXml.js";
import { htmlDanfeNfce } from "../../src/lib/fiscal/danfeNfceHtml.js";
import { htmlDanfeNfe } from "../../src/lib/fiscal/danfeNfeHtml.js";
import { validarNFeXsd } from "./validarXsd.js";
import { dadosDanfeNfce } from "./danfeNfce.js";
import { dadosDanfeNfe } from "./danfeNfe.js";

const EMIT = { razaoSocial: "Restaurante Teste Ltda", nomeFantasia: "Teste", inscricaoEstadual: "110042490114", logradouro: "Rua das Flores", numero: "100", bairro: "Centro",
  municipio: "São Paulo", codigoMunicipioIbge: "3550308", uf: "SP", cep: "01001000", telefoneFiscal: "1133334444" };
const REGRA = { id: 50, ncmCodigo: "21069090", cfopCodigo: "5102", cstIcms: "00", icmsAliquota: 12, cstPis: "01", pisAliquota: 0.65, cstCofins: "01", cofinsAliquota: 3 };
const PRODUTOS = [{ id: 10, name: "Almoço executivo", lojaId: 7, lojaFiscalRegraId: 50 }, { id: 11, name: "Refrigerante lata", lojaId: 7, lojaFiscalRegraId: 50, fiscal: { cClassTrib: "000001" } }];
const CFG = { ativo: true, inicio: "2027-03-01", cst: "200", cClassTrib: "200047", cAtivSN: "01", pCBSSN: "0.9" };
const DEST = { documento: "11.222.333/0001-81", nome: "Empresa Cliente Ltda", ie: "111222333444", ender: { xLgr: "Av Paulista", nro: "1000", xBairro: "Bela Vista", cMun: "3550308", xMun: "São Paulo", UF: "SP", CEP: "01310100" } };
const JANEIRO = "2027-01-15T15:30:00.000Z", MARCO = "2027-03-02T15:30:00.000Z";
const ASSINATURA = (chave) => `<Signature xmlns="http://www.w3.org/2000/09/xmldsig#"><SignedInfo><CanonicalizationMethod Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"/><SignatureMethod Algorithm="http://www.w3.org/2000/09/xmldsig#rsa-sha1"/><Reference URI="#NFe${chave}"><Transforms><Transform Algorithm="http://www.w3.org/2000/09/xmldsig#enveloped-signature"/><Transform Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"/></Transforms><DigestMethod Algorithm="http://www.w3.org/2000/09/xmldsig#sha1"/><DigestValue>AAAAAAAAAAAAAAAAAAAAAAAAAAA=</DigestValue></Reference></SignedInfo><SignatureValue>AAAA</SignatureValue><KeyInfo><X509Data><X509Certificate>AAAA</X509Certificate></X509Data></KeyInfo></Signature>`;

function nota({ crt, quando, modelo = 65, config = CFG, produtos = PRODUTOS, regra = REGRA, outrasRegras = [] }) {
  // 2 × 45,00 + 3 × 7,90 = 113,70; cupom 5,00; taxa 10,87 → 119,57; paga 120,00 e leva 0,43 de troco
  const venda = montarVendaFiscal({
    pedidos: [{ id: "P1", lojaId: 7, status: "delivered", items: [{ productId: 10, name: "Almoço executivo", price: 45, quantity: 2 }, { productId: 11, name: "Refrigerante lata", price: 7.9, quantity: 3 }] }],
    produtos, ctxFiscal: { lojaFiscalRegras: [regra, ...outrasRegras] }, formas: [{ id: 1, nome: "Dinheiro", tipo: "dinheiro" }], mapaMeios: { dinheiro: "01" }, ajustes: { descontoCupom: 5, taxaServico: 10.87 },
    regras: { taxaServico: "outras_despesas" }, pagamento: { total: 119.57, troco: 0.43, detalhes: [{ forma: "Dinheiro", valor: 120 }] } });
  expect(venda.pendencias).toEqual([]);
  return { venda, ...dadosNFeDaVenda({ venda, emitente: { ...EMIT, crt }, documento: "12345678000195", modelo, serie: 1, numero: 9, ambiente: "homologacao", dhEmi: quando, cNF: "48213580",
    destinatario: modelo === 55 ? DEST : null, ibsCbsSn: config }) };
}
const cent = (v) => Math.round(Number(v) * 100);
const todos = (xml, tag) => [...xml.matchAll(new RegExp(`<${tag}>([^<]+)</${tag}>`, "g"))].map((m) => m[1]);
const um = (xml, tag) => todos(xml, tag)[0];
const grupo = (xml, tag) => (new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`).exec(xml) || [])[1] || "";

/** Refaz, só com o XML, as contas que a SEFAZ confere. */
function conferirContas(xml, { cobranca }) {
  const soma = { base: 0, uf: 0, mun: 0, cbs: 0, cbsSn: 0, item: 0, prod: 0 };
  for (const [, det] of xml.matchAll(/<det nItem="\d+">([\s\S]*?)<\/det>/g)) {
    const prod = grupo(det, "prod"), reg = grupo(det, "gIBSCBS"), base = cent(um(reg, "vBC"));
    const esfera = (g, p, v) => { const x = grupo(reg, g); const a = Number(um(x, "pAliqEfet") ?? um(x, p)); expect(Math.abs(cent(um(x, v)) - base * a / 100), `${g} na tolerância`).toBeLessThanOrEqual(1.0001); return cent(um(x, v)); };
    const uf = esfera("gIBSUF", "pIBSUF", "vIBSUF"), mun = esfera("gIBSMun", "pIBSMun", "vIBSMun"), cbs = esfera("gCBS", "pCBS", "vCBS");
    expect(cent(um(reg, "vIBS"))).toBe(uf + mun);
    const liquido = cent(um(prod, "vProd")) - cent(um(prod, "vDesc") || 0) + cent(um(prod, "vOutro") || 0);
    expect(cent(um(det, "vItem"))).toBe(liquido + (cobranca ? uf + mun + cbs : 0)); // VB01-10
    expect(base).toBe(liquido - cent(um(grupo(det, "ICMS"), "vICMS") || 0) - cent(um(grupo(det, "PIS"), "vPIS") || 0) - cent(um(grupo(det, "COFINS"), "vCOFINS") || 0));
    expect(Math.abs(Number(um(prod, "vUnCom")) * Number(um(prod, "qCom")) * 100 - cent(um(prod, "vProd")))).toBeLessThan(0.5); // I11-10
    soma.base += base; soma.uf += uf; soma.mun += mun; soma.cbs += cbs; soma.cbsSn += cent(um(grupo(det, "gCBSSN"), "vCBSSN") || 0); soma.item += cent(um(det, "vItem")); soma.prod += liquido;
  }
  const t = grupo(xml, "total"), ib = grupo(t, "IBSCBSTot");
  expect(cent(um(ib, "vBCIBSCBS"))).toBe(soma.base);
  expect(cent(um(ib, "vIBSUF"))).toBe(soma.uf);
  expect(cent(um(ib, "vIBSMun"))).toBe(soma.mun);
  expect(cent(um(ib, "vCBS") || 0)).toBe(soma.cbs);
  expect(cent(um(ib, "vCBSSN") || 0)).toBe(soma.cbsSn);
  expect(cent(um(t, "vNF"))).toBe(soma.prod); // W16-10
  expect(cent(um(t, "vNFTot"))).toBe(soma.item); // W60-10
  expect(cent(um(t, "vNFTot"))).toBe(11957); // o cliente paga o mesmo valor
  expect(todos(xml, "vPag").reduce((s, v) => s + cent(v), 0) - cent(um(xml, "vTroco"))).toBe(11957); // YA03 e YA09
}

describe.each([["2", "excesso de sublimite"], ["3", "regime normal"]])("CRT %s (%s)", (crt) => {
  it.each([[65, JANEIRO], [65, MARCO], [55, JANEIRO], [55, MARCO]])("modelo %i emitido em %s: schema oficial e contas da SEFAZ", async (modelo, quando) => {
    const r = nota({ crt, quando, modelo });
    expect(r.ok, r.erro).toBe(true);
    const { xml } = montarXmlNFe(r.dados);
    const supl = modelo === 65 ? "<infNFeSupl><qrCode>https://www.homologacao.nfce.fazenda.sp.gov.br/qrcode?p=" + r.chave + "|3|2</qrCode><urlChave>https://www.homologacao.nfce.fazenda.sp.gov.br/consulta</urlChave></infNFeSupl>" : "";
    const v = await validarNFeXsd(xml.replace("</infNFe></NFe>", `</infNFe>${supl}${ASSINATURA(r.chave)}</NFe>`));
    expect(v.erros).toEqual([]);
    const cobranca = quando === MARCO;
    conferirContas(xml, { cobranca });
    expect(xml).toContain(`<CRT>${crt}</CRT>`);
    expect(xml).toContain("<CST>00</CST>");
    expect(xml).not.toContain("CSOSN"); // rejeição 591
    // alíquota da lei, redução de 40% no prato e nenhuma na lata comprada pronta
    expect(xml).toContain("<pIBSUF>0.05</pIBSUF><gRed><pRedAliq>40.0000</pRedAliq><pAliqEfet>0.0300</pAliqEfet></gRed>");
    expect(xml).toMatch(/<cClassTrib>000001<\/cClassTrib><gIBSCBS><vBC>[\d.]+<\/vBC><gIBSUF><pIBSUF>0\.05<\/pIBSUF><vIBSUF>/);
    if (crt === "2") {
      expect(todos(xml, "pCBS")).toEqual(["0.00", "0.00"]);
      expect(xml).not.toContain("gIBSSN");
      expect(todos(xml, "cAtivSN")).toEqual(["01", "01"]);
      expect(grupo(grupo(xml, "total"), "IBSCBSTot")).not.toContain("<gCBS>");
    } else {
      expect(todos(xml, "pCBS")).toEqual(["10.40", "10.40"]);
      expect(xml).not.toContain("gTribSN");
      expect(xml).not.toContain("cAtivSN");
    }
    // PIS e COFINS: acabam no regime normal com a cobrança da CBS
    expect(xml.includes("<PIS>")).toBe(!(crt === "3" && cobranca));
  });

  it.each([JANEIRO, MARCO])("impressão em %s: preço do cardápio, total cobrado e tributos do XML", (quando) => {
    for (const modelo of [65, 55]) {
      const r = nota({ crt, quando, modelo });
      const { xml } = montarXmlNFe(r.dados);
      const proc = `<nfeProc>${xml}<protNFe><infProt><dhRecbto>${quando}</dhRecbto><nProt>135270000000009</nProt><cStat>100</cStat></infProt></protNFe></nfeProc>`;
      const d = (modelo === 65 ? dadosDanfeNfce : dadosDanfeNfe)({ xml: proc, fonte: "autorizada" });
      expect(d.itens.map((i) => [i.vUnCom.toFixed(4), i.vProd])).toEqual([["45.0000", 90], ["7.9000", 23.7]]);
      expect(d.totais).toMatchObject({ vProd: 113.7, vDesc: 5, vNF: 119.57 });
      const h = modelo === 65 ? htmlDanfeNfce(d) : htmlDanfeNfe(d);
      for (const t of ["45,00", "7,90", "113,70", "119,57"]) expect(h).toContain(t);
      if (modelo === 65) expect(d.totais.tributos.map((x) => x.nome)).toEqual(crt === "2" ? ["IBSUF", "IBSMun", "CBS - Simples Nacional"] : ["CBS", "IBSUF", "IBSMun"]);
      else {
        expect(h).toContain("IBS UF");
        expect(h.includes("Valor da CBS - Simples Nacional")).toBe(crt === "2");
        expect(h).not.toContain("IBS Simples Nac.");
      }
    }
  });

  it("barra antes de gastar número: CSOSN no lugar do CST, código sem regra, parâmetro incompleto e ano sem alíquota", () => {
    const conferir = (extra, agora = MARCO) => {
      const { venda } = nota({ crt, quando: MARCO, ...extra });
      return validarAntesDeEmitir({ emitente: { ...EMIT, crt }, documento: "12345678000195", modelo: 65, ambiente: "homologacao", venda, ibsCbsSn: extra.config || CFG, agora: new Date(agora) }).problemas.map((p) => p.codigo);
    };
    expect(conferir({})).toEqual([]);
    expect(conferir({ config: { ...CFG, cClassTrib: "200022" } })).toContain("IBSCBS_ITEM");
    expect(conferir({ config: { ...CFG, cClassTrib: "" } })).toContain("IBSCBS_SN");
    expect(conferir({}, "2028-01-02T15:00:00Z")).toContain("IBSCBS_SN");
    const semCst = validarAntesDeEmitir({ emitente: { ...EMIT, crt }, documento: "12345678000195", modelo: 65, ambiente: "homologacao", agora: new Date(MARCO), ibsCbsSn: CFG,
      venda: { itens: [{ nome: "X", quantidade: 1, valorBruto: 10, fiscal: { ncm: "21069090", cfop: "5102", csosn: "102", cstPis: "49", cstCofins: "49" } }], totais: { vNF: 10 } } });
    expect(semCst.problemas.map((p) => p.codigo)).toContain("CST_ICMS");
  });

  // Uma nota com dois itens: o prato com o CST em teste e a lata já com ST paga (CST 60).
  const CASOS = [
    ["20", { cstIcms: "20", icmsReducao: 33.33, beneficioCbenef: "SP020030" }, /<ICMS20><orig>0<\/orig><CST>20<\/CST><modBC>3<\/modBC><pRedBC>33\.3300<\/pRedBC><vBC>/],
    ["40", { cstIcms: "40", beneficioCbenef: "SP010190" }, /<ICMS40><orig>0<\/orig><CST>40<\/CST><\/ICMS40>/],
    ["41", { cstIcms: "41", beneficioCbenef: "SP030010" }, /<ICMS40><orig>0<\/orig><CST>41<\/CST><\/ICMS40>/],
    ["90 com ICMS", { cstIcms: "90", icmsReducao: 10 }, /<ICMS90><orig>0<\/orig><CST>90<\/CST><modBC>3<\/modBC><vBC>[\d.]+<\/vBC><pRedBC>10\.0000<\/pRedBC><pICMS>/],
    ["90 regime de alimentação SP", { cstIcms: "90", icmsAliquota: 0, beneficioCbenef: "SP040100" }, /<ICMS90><orig>0<\/orig><CST>90<\/CST><\/ICMS90>/],
  ];
  const LATA_ST = { id: 51, ncmCodigo: "22021000", cestCodigo: "0300700", cfopCodigo: "5405", cstIcms: "60", icmsAliquota: 18, cstPis: "04", pisAliquota: 0, cstCofins: "04", cofinsAliquota: 0 };
  it.each(CASOS.flatMap(([nome, extra, re]) => [[65, JANEIRO], [65, MARCO], [55, JANEIRO], [55, MARCO]].map(([m, q]) => [nome, m, q, extra, re])))("CST %s e CST 60, modelo %i em %s: schema, contas e totais do ICMS", async (nome, modelo, quando, extra, re) => {
    const regra = { ...REGRA, ...extra };
    const r = nota({ crt, quando, modelo, regra, outrasRegras: [LATA_ST], produtos: [PRODUTOS[0], { ...PRODUTOS[1], lojaFiscalRegraId: 51 }] });
    expect(r.ok, r.erro).toBe(true);
    const { xml } = montarXmlNFe(r.dados);
    const supl = modelo === 65 ? "<infNFeSupl><qrCode>https://www.homologacao.nfce.fazenda.sp.gov.br/qrcode?p=" + r.chave + "|3|2</qrCode><urlChave>https://www.homologacao.nfce.fazenda.sp.gov.br/consulta</urlChave></infNFeSupl>" : "";
    expect((await validarNFeXsd(xml.replace("</infNFe></NFe>", `</infNFe>${supl}${ASSINATURA(r.chave)}</NFe>`))).erros).toEqual([]);
    conferirContas(xml, { cobranca: quando === MARCO });
    expect(xml).toMatch(re);
    expect(xml).toContain("<ICMS60><orig>0</orig><CST>60</CST></ICMS60>");
    // totais do ICMS = soma dos itens (rejeições 531 e 532), e valor = base × alíquota (528)
    const icms = [...xml.matchAll(/<ICMS>([\s\S]*?)<\/ICMS>/g)].map((m) => m[1]);
    const soma = (tag) => icms.reduce((s, x) => s + cent(um(x, tag) || 0), 0);
    expect(cent(um(grupo(xml, "ICMSTot"), "vBC"))).toBe(soma("vBC"));
    expect(cent(um(grupo(xml, "ICMSTot"), "vICMS"))).toBe(soma("vICMS"));
    for (const x of icms) if (um(x, "vBC")) expect(Math.abs(cent(um(x, "vICMS")) - cent(um(x, "vBC")) * Number(um(x, "pICMS")) / 100)).toBeLessThanOrEqual(0.5001);
    // cBenef só no item que tem benefício
    expect(todos(xml, "cBenef")).toEqual(extra.beneficioCbenef ? [extra.beneficioCbenef] : []);
    expect(xml.includes("DECRETO 51.597/2007")).toBe(extra.beneficioCbenef === "SP040100");
    // a impressão mostra o CST de cada item
    const proc = `<nfeProc>${xml}<protNFe><infProt><dhRecbto>${quando}</dhRecbto><nProt>135270000000009</nProt><cStat>100</cStat></infProt></protNFe></nfeProc>`;
    if (modelo === 55) {
      expect(dadosDanfeNfe({ xml: proc, fonte: "autorizada" }).itens.map((i) => i.cst)).toEqual([`0${regra.cstIcms}`, "060"]);
      expect(htmlDanfeNfe(dadosDanfeNfe({ xml: proc, fonte: "autorizada" }))).toContain("CST 060");
    } else expect(htmlDanfeNfce(dadosDanfeNfce({ xml: proc, fonte: "autorizada" }))).toContain("119,57");
  });

  it("desligado: a nota sai sem o grupo e avisa quando já é obrigatório", () => {
    const r = nota({ crt, quando: MARCO, config: null });
    expect(montarXmlNFe(r.dados).xml).not.toContain("IBSCBS");
    expect(r.avisos.join(" ")).toMatch(/não está ligado/);
  });
});

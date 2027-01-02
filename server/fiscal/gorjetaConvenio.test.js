// @vitest-environment node
// NF-e do fechamento do convênio: entrega no frete, acréscimo em outras despesas e gorjeta em item próprio.
// Percurso completo: venda → conferência do servidor → dados → XML (XSD oficial) → DANFE.
import { readFileSync } from "node:fs";
import { Buffer } from "node:buffer";
import { describe, it, expect, vi } from "vitest";
import { montarVendaFiscal, refazerFiscalDaVenda } from "../../src/lib/fiscal/vendaFiscal.js";
import { composicaoDasVendas } from "../../src/lib/convenioControle.js";
import { montarXmlNFe } from "../../src/lib/fiscal/nfeXml.js";
import { regrasParaEmitente } from "../../src/lib/fiscal/gorjeta.js";
import { htmlDanfeNfe } from "../../src/lib/fiscal/danfeNfeHtml.js";
import { dadosDanfeNfe } from "./danfeNfe.js";
import { dadosDaNota, conferirVenda } from "./dadosDaVenda.js";
import { validarNFeXsd } from "./validarXsd.js";

const EMIT = { razaoSocial: "Hamburgueria Teste Ltda", nomeFantasia: "Burger Teste", inscricaoEstadual: "110042490114", crt: "1",
  logradouro: "Rua das Flores", numero: "100", bairro: "Centro", municipio: "São Paulo", codigoMunicipioIbge: "3550308", uf: "SP", cep: "01001000" };
const DEST = { documento: "11222333000181", nome: "Empresa Cliente Ltda", ie: "111.222.333.444",
  ender: { xLgr: "Av Paulista", nro: "1000", xBairro: "Bela Vista", cMun: "3550308", xMun: "São Paulo", UF: "SP", CEP: "01310-100" } };
const REGRA = { id: 50, ncmCodigo: "21069090", cfopCodigo: "5102", csosn: "102", cstPis: "49", cstCofins: "49" };
const PRODUTOS = [{ id: 10, name: "X-Burger", lojaId: 7, lojaFiscalRegraId: 50 }, { id: 11, name: "Batata", lojaId: 7, lojaFiscalRegraId: 50 }];
const ITENS = { A: [{ productId: 10, name: "X-Burger", price: 20, quantity: 3 }], B: [{ productId: 11, name: "Batata", price: 19.9, quantity: 1 }] };
// Venda A: 60 + 6 de serviço (10%) + 6 de acréscimo. Venda B: 19,90 + 3 de serviço (15%) + 8 de entrega.
const PAGAMENTOS = [
  { id: 1, composicao: { subtotal: 60, taxaServico: 6, acrescimo: 6 } },
  { id: 2, composicao: { subtotal: 19.9, taxaServico: 3, taxaEntrega: 8 } },
];
const TITULOS = [{ pagamentoId: 1 }, { pagamentoId: 2 }];
const TOTAL = 102.9;
const SN = { ativo: true, cst: "200", cClassTrib: "200047", cAtivSN: "01", pIBSSN: "0,1", pCBSSN: "0,9" };

const vendaDoLote = ({ taxaServico = "item_separado", taxaEntrega, convenio = { modFrete: "3" }, total = TOTAL, regra = REGRA } = {}) => montarVendaFiscal({
  pedidos: ["A", "B"].map((id) => ({ id, lojaId: 7, status: "delivered", items: ITENS[id] })), produtos: PRODUTOS,
  ctxFiscal: { lojaFiscalRegras: [regra] }, regras: { taxaServico, taxaEntrega }, ajustes: composicaoDasVendas(TITULOS, PAGAMENTOS), convenio,
  formas: [{ id: 1, nome: "Convênio", tipo: "convenio" }], mapaMeios: { convenio: "05" },
  pagamento: { total, troco: 0, detalhes: [{ forma: "Convênio", valor: total }] },
});
const PEDIDOS = ["A", "B"].map((id) => ({ id, loja_id: 7, status: "entregue", status_pagamento: "pago", itens: ITENS[id] }));
const documento = (venda, modelo = 55) => ({ id: "d1", loja_id: 7, modelo, serie: 1, numero: 9, ambiente: "homologacao", status: "reservado",
  pedidos_ids: ["A", "B"], valor_total: venda.totais.vNF, rascunho: { venda, dest: DEST, infCpl: "Nota consolidada de convênio." } });
const deps = (emitente = EMIT, extra = {}) => ({
  pedidosDaNota: vi.fn().mockResolvedValue(PEDIDOS), emitente: vi.fn().mockResolvedValue({ dados: emitente, cnpj: "12345678000195" }),
  tabelaIbpt: vi.fn().mockResolvedValue(null), salvarDados: vi.fn(async (p) => ({ ok: true, chave: p.chave, dados: p.dados })), ...extra,
});
const valores = (xml, tag) => [...xml.matchAll(new RegExp(`<${tag}>([^<]*)<`, "g"))].map((m) => m[1]);
const somar = (lista) => lista.reduce((s, v) => s + Math.round(Number(v) * 100), 0) / 100;

// Assinatura só de estrutura: o XSD a exige, e o conteúdo não é conferido aqui.
function comAssinatura(xml, chave) {
  const z = (n) => Buffer.alloc(n).toString("base64");
  const alg = (nome, uri) => `<${nome} Algorithm="http://www.w3.org/${uri}"/>`;
  return xml.replace("</infNFe></NFe>", `</infNFe><Signature xmlns="http://www.w3.org/2000/09/xmldsig#"><SignedInfo>${alg("CanonicalizationMethod", "TR/2001/REC-xml-c14n-20010315")}${
    alg("SignatureMethod", "2000/09/xmldsig#rsa-sha1")}<Reference URI="#NFe${chave}"><Transforms>${alg("Transform", "2000/09/xmldsig#enveloped-signature")}${
    alg("Transform", "TR/2001/REC-xml-c14n-20010315")}</Transforms>${alg("DigestMethod", "2000/09/xmldsig#sha1")}<DigestValue>${z(20)}</DigestValue></Reference></SignedInfo>` +
    `<SignatureValue>${z(256)}</SignatureValue><KeyInfo><X509Data><X509Certificate>${z(48)}</X509Certificate></X509Data></KeyInfo></Signature></NFe>`);
}
async function emitir(venda, { modelo = 55, ...extra } = {}) {
  const r = await dadosDaNota(documento(venda, modelo), deps(EMIT, extra));
  expect(r.code, r.detalhe).toBeUndefined();
  const { xml, chave } = montarXmlNFe(r.dados);
  const xsd = await validarNFeXsd(comAssinatura(xml, chave));
  return { xml, xsd, dados: r.dados };
}
const autorizado = (xml) => `<nfeProc>${xml}<protNFe><infProt><nProt>135270000000001</nProt><dhRecbto>2027-01-02T10:00:00-03:00</dhRecbto><cStat>100</cStat></infProt></protNFe></nfeProc>`;
const totaisFecham = (xml) => {
  const t = xml.match(/<ICMSTot>.*<\/ICMSTot>/)[0], itens = xml.slice(0, xml.indexOf("<total>"));
  for (const tag of ["vProd", "vFrete", "vDesc", "vOutro"]) expect(somar(valores(itens, tag)), tag).toBe(Number(valores(t, tag)[0]));
  const v = (tag) => Number(valores(t, tag)[0]);
  expect(v("vNF")).toBeCloseTo(v("vProd") - v("vDesc") + v("vFrete") + v("vOutro"), 2);
};

describe("NF-e do convênio", () => {
  it("separa gorjeta, excedente, acréscimo e entrega, e fecha com o cobrado", () => {
    const v = vendaDoLote();
    expect(v.pendencias).toEqual([]);
    // Limite por conta: 6,00 + 1,99; o 1,01 acima de 10% da venda B é tributado.
    expect(v.totais).toMatchObject({ vProd: 87.89, vFrete: 8, vOutro: 7.01, vNF: TOTAL });
    expect(v.convenio.acrescimos).toEqual({ gorjeta: 7.99, taxaServico: 1.01, acrescimo: 6, entrega: 8 });
    expect(v.itens.at(-1)).toMatchObject({ gorjeta: true, valorBruto: 7.99, vDesc: 0, vOutro: 0 });
  });

  for (const [caso, ibsCbsSn] of [["sem IBS/CBS", null], ["com IBS/CBS do Simples", SN]]) {
    it(`XML válido no XSD oficial, ${caso}`, async () => {
      const { xml, xsd } = await emitir(vendaDoLote(), { ibsCbsSn: async () => ibsCbsSn });
      expect(xsd.erros).toEqual([]);
      totaisFecham(xml);
      const gorjeta = xml.match(/<det nItem="3">.*?<\/det>/)[0];
      for (const trecho of ["<cProd>GORJETA</cProd>", "<NCM>99</NCM>", "<cBenef>SP019090</cBenef>", "<CFOP>5949</CFOP>", "<CSOSN>103</CSOSN>"]) expect(gorjeta).toContain(trecho);
      expect(gorjeta).not.toMatch(/<vFrete>|<vOutro>/);
      expect(valores(xml, "modFrete")).toEqual(["3"]);
      if (ibsCbsSn) {
        expect(gorjeta).toContain("<cClassTrib>410019</cClassTrib>");
        expect(valores(gorjeta, "vCBSSN")).toEqual(["0.00"]);
        expect(valores(xml, "vNFTot")).toEqual([TOTAL.toFixed(2)]);
        expect(somar(valores(xml, "vItem"))).toBe(TOTAL);
      }
    });
  }

  it("descreve os valores nos dados adicionais e no DANFE", async () => {
    const { xml } = await emitir(vendaDoLote());
    const [texto] = valores(xml, "infCpl");
    for (const trecho of ["gorjeta R$ 7,99", "acima de 10% R$ 1,01", "R$ 6,00", "taxa de entrega R$ 8,00"]) expect(texto).toContain(trecho);
    const html = htmlDanfeNfe(dadosDanfeNfe({ xml: autorizado(xml), fonte: "autorizada" }));
    expect(html).toContain("GORJETA (TAXA DE SERVICO)");
    expect(html).toContain("taxa de entrega R$ 8,00");
  });

  it("com a opção atual (outras despesas), só a entrega muda de campo", async () => {
    const v = vendaDoLote({ taxaServico: "outras_despesas" });
    expect(v.totais).toMatchObject({ vProd: 79.9, vFrete: 8, vOutro: 15, vNF: TOTAL });
    const { xml, xsd } = await emitir(v);
    expect(xsd.erros).toEqual([]);
    totaisFecham(xml);
    expect(valores(xml, "infCpl")[0]).toContain("taxa de serviço R$ 9,00");
  });

  it("entrega fora da nota não gera frete; nota que não é do convênio não muda", () => {
    expect(vendaDoLote({ taxaEntrega: "fora_da_nota" }).totais).toMatchObject({ vOutro: 7.01, vNF: 94.9 });
    const comum = vendaDoLote({ taxaServico: "outras_despesas", convenio: null });
    expect(comum.totais).toMatchObject({ vOutro: 23, vNF: TOTAL });
    expect(comum.totais.vFrete).toBeUndefined();
    expect(comum.convenio).toBeUndefined();
  });

  it("entrega por terceiro usa a modalidade 0", async () => {
    const { xml, xsd } = await emitir(vendaDoLote({ convenio: { modFrete: "0" } }));
    expect(xsd.erros).toEqual([]);
    expect(valores(xml, "modFrete")).toEqual(["0"]);
  });
});

// O IBS/CBS por fora sai de dentro do preço: com frete na nota, o total ainda tem de ser o valor cobrado.
for (const crt of ["2", "3"]) {
  it(`CRT ${crt} com IBS/CBS e frete: XML válido e total igual ao cobrado`, async () => {
    const regra = { ...REGRA, csosn: "", cstIcms: "00", icmsAliquota: 12, cstPis: "01", pisAliquota: 0.65, cstCofins: "01", cofinsAliquota: 3 };
    for (const data of ["2027-01-15T15:00:00Z", "2027-03-02T15:00:00Z"]) {
      const venda = vendaDoLote({ taxaServico: "outras_despesas", regra });
      const r = await dadosDaNota(documento(venda), deps({ ...EMIT, crt }, { ibsCbsSn: async () => SN }), new Date(data));
      expect(r.code, r.detalhe).toBeUndefined();
      const { xml, chave } = montarXmlNFe(r.dados);
      expect((await validarNFeXsd(comAssinatura(xml, chave))).erros).toEqual([]);
      totaisFecham(xml);
      expect(valores(xml, "vNFTot")).toEqual([TOTAL.toFixed(2)]);
      expect(somar(valores(xml, "vItem"))).toBe(TOTAL);
    }
  });
}

describe("gorjeta em item próprio", () => {
  it("na NFC-e usa o CSOSN 900, o único aceito com o CFOP 5949", async () => {
    const { xml } = await emitir(vendaDoLote({ convenio: null }), { modelo: 65 });
    expect(xml.match(/<det nItem="3">.*?<\/det>/)[0]).toContain("<CSOSN>900</CSOSN>");
  });

  it("fora do Simples em SP, a taxa volta para outras despesas", () => {
    const regras = { taxaServico: "item_separado", taxaEntrega: "fora_da_nota" };
    expect(regrasParaEmitente(regras, EMIT)).toBe(regras);
    for (const e of [{ ...EMIT, crt: "3" }, { ...EMIT, crt: "4" }, { ...EMIT, uf: "MG" }, null]) {
      expect(regrasParaEmitente(regras, e)).toEqual({ ...regras, taxaServico: "outras_despesas" });
    }
  });

  it("o servidor recusa gorjeta acima de 10%, repetida ou de empresa fora do Simples", async () => {
    const v = vendaDoLote(), doc = documento(v);
    expect(conferirVenda(doc, v, PEDIDOS)).toBeNull();
    const inflar = (valor) => ({ ...v, totais: { ...v.totais, vProd: 79.9 + valor }, itens: v.itens.map((i) => (i.gorjeta ? { ...i, valorBruto: valor } : i)) });
    expect(conferirVenda(doc, inflar(30), PEDIDOS)).toBe("VENDA_DIVERGENTE");
    const g = { ...v.itens.at(-1), valorBruto: 1 };
    expect(conferirVenda(doc, { ...v, totais: { ...v.totais, vProd: 81.9 }, itens: [...v.itens.slice(0, 2), g, g] }, PEDIDOS)).toBe("VENDA_DIVERGENTE");
    expect((await dadosDaNota(doc, deps({ ...EMIT, uf: "MG", codigoMunicipioIbge: "3106200", inscricaoEstadual: "0623079040081" }))).code).toBe("XML_INVALIDO");
  });

  it("a tributação do item não vem do navegador", async () => {
    const v = vendaDoLote();
    v.itens.at(-1).fiscal = { ncm: "21069090", cfop: "5102", csosn: "102" };
    const { dados } = await emitir(v);
    expect(dados.itens.at(-1)).toMatchObject({ NCM: "99", CFOP: "5949", cBenef: "SP019090" });
  });

  it("não impede os tributos aproximados (Lei 12.741) dos produtos", async () => {
    const tabelaIbpt = vi.fn().mockResolvedValue({ meta: {}, ncm: { 21069090: { nf: 10, imp: 12, est: 5, mun: 0 } } });
    const { dados } = await emitir(vendaDoLote(), { tabelaIbpt });
    expect(tabelaIbpt.mock.calls[0][1].ncms).toEqual(["21069090", "21069090"]);
    expect(dados.itens.map((i) => i.vTotTrib)).toEqual([9, 2.99, undefined]);
  });

  it("corrigir e emitir de novo mantém o item da gorjeta", () => {
    const v = vendaDoLote(), r = refazerFiscalDaVenda(v, PRODUTOS, { lojaFiscalRegras: [REGRA] });
    expect(r.apto).toBe(true);
    expect(r.itens.at(-1)).toEqual(v.itens.at(-1));
  });
});

it("frete com modalidade 'sem transporte' é recusado", async () => {
  const { dados } = await emitir(vendaDoLote());
  expect(() => montarXmlNFe({ ...dados, transp: undefined })).toThrow(/transporte/);
});

it("migration 423 aceita a opção nova na tabela e na função, sem abrir acesso", () => {
  const sql = readFileSync("supabase/migrations/423_gorjeta_em_item_proprio.sql", "utf8");
  expect(sql.match(/in \('outras_despesas', 'item_separado', 'fora_da_nota'\)/g)).toHaveLength(2);
  expect(sql).toContain("from public, anon;");
});

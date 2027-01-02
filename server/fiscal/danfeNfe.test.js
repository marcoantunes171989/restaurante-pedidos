// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import { dadosDanfeNfe } from "./danfeNfe.js";
import { processarEmissao } from "./emissaoService.js";
import { montarVendaFiscal } from "../../src/lib/fiscal/vendaFiscal.js";
import { dadosNFeDaVenda } from "../../src/lib/fiscal/nfeDaVenda.js";
import { montarXmlNFe } from "../../src/lib/fiscal/nfeXml.js";
import { htmlDanfeNfe, itensPorFolha, EXPRESSAO_EPEC } from "../../src/lib/fiscal/danfeNfeHtml.js";
import { dvCode128c, modulosCode128c, svgCode128c } from "../../src/lib/fiscal/code128c.js";

// Dados do emitente usados em toda a nota do arquivo.
const EMIT = {
  razaoSocial: "Hamburgueria Teste Ltda",
  nomeFantasia: "Burger Teste",
  inscricaoEstadual: "110042490114",
  crt: "1",
  logradouro: "Rua das Flores", numero: "100", bairro: "Centro", municipio: "São Paulo", codigoMunicipioIbge: "3550308", uf: "SP", cep: "01001000", telefoneFiscal: "1133334444",
};
const REGRA = { id: 50, ncmCodigo: "21069090", cfopCodigo: "5102", csosn: "102", cstPis: "49", cstCofins: "49" };
const DEST = { documento: "11.222.333/0001-81", nome: "Empresa Cliente Ltda", ie: "111222333444",
  ender: { xLgr: "Av Paulista", nro: "1000", xBairro: "Bela Vista", cMun: "3550308", xMun: "São Paulo", UF: "SP", CEP: "01310100" } };
const venda = montarVendaFiscal({
  pedidos: [{ id: "P1", lojaId: 7, status: "delivered", items: [{ productId: 10, name: "Almoço executivo", price: 45, quantity: 3 }] }],
  produtos: [{ id: 10, name: "Almoço executivo", lojaId: 7, lojaFiscalRegraId: 50 }],
  ctxFiscal: { lojaFiscalRegras: [REGRA] }, formas: [{ id: 2, nome: "Pix", tipo: "pix" }], mapaMeios: { pix: "17" },
  pagamento: { total: 135, troco: 0, detalhes: [{ forma: "Pix", valor: 135 }] },
});
const r = dadosNFeDaVenda({ venda, emitente: EMIT, documento: "12345678000195", modelo: 55, serie: 1, numero: 42, ambiente: "homologacao",
  dhEmi: "2026-11-16T18:30:00.000Z", cNF: "48213579", destinatario: DEST });
const nfe = montarXmlNFe(r.dados).xml;
const PROC = `<nfeProc versao="4.00">${nfe}<protNFe versao="4.00"><infProt><chNFe>${r.chave}</chNFe><dhRecbto>2026-11-16T15:30:05-03:00</dhRecbto><nProt>135260000000042</nProt><cStat>100</cStat></infProt></protNFe></nfeProc>`;
const EPEC_XML = nfe.replace("<tpEmis>1</tpEmis>", "<tpEmis>4</tpEmis>").replace("</ide>", "<dhCont>2026-11-16T15:00:00-03:00</dhCont><xJust>SEFAZ SP e SVC fora do ar no momento</xJust></ide>");

describe("CODE-128C (MOC 7.0 Anexo II)", () => {
  it("DV do exemplo do manual (09758364) = 48", () => expect(dvCode128c("09758364")).toBe(48));
  it("chave de 44 dígitos: 277 módulos + 20 de margem = 297 posições (item 2)", () => {
    expect(modulosCode128c(r.chave).reduce((a, b) => a + b, 0) + 20).toBe(297);
    expect(svgCode128c(r.chave)).toContain('viewBox="0 0 297 1"');
  });
  // O DV é módulo 103: pode dar 100, 101 ou 102 (antes disso o DANFE falhava, ex.: NF-e nº 2 de homologação).
  it.each([["98", 100, "114131"], ["99", 101, "311141"], ["0050", 102, "411131"]])("dados %s: DV %i tem barras próprias", (dados, dv, barras) => {
    expect(dvCode128c(dados)).toBe(dv);
    expect(modulosCode128c(dados).join("").endsWith(`${barras}2331112`)).toBe(true);
  });
  it("todo DV possível gera código: 103 símbolos distintos de 11 módulos", async () => {
    const { CODE128C_BARRAS } = await import("../../src/lib/fiscal/code128c.js");
    expect(CODE128C_BARRAS).toHaveLength(103);
    expect(new Set(CODE128C_BARRAS).size).toBe(103);
    for (const b of CODE128C_BARRAS) expect([...b].reduce((s, n) => s + Number(n), 0), b).toBe(11);
  });
  it("começa com o START C e termina com o STOP", () => {
    const m = modulosCode128c("0975").join("");
    expect(m.startsWith("211232")).toBe(true);
    expect(m.endsWith("2331112")).toBe(true);
  });
});

describe("dadosDanfeNfe", () => {
  it("NF-e autorizada: emitente, destinatário com endereço, totais, itens e protocolo de uso", () => {
    expect(r.ok, r.erro).toBe(true);
    const d = dadosDanfeNfe({ xml: PROC, fonte: "autorizada" });
    expect(d).toMatchObject({ numero: 42, serie: 1, tpNF: "1", homologacao: true, epec: null });
    expect(d.destinatario).toMatchObject({ cnpj: "11222333000181", nome: "NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL", ie: "111222333444" });
    expect(d.destinatario.ender).toMatchObject({ xLgr: "Av Paulista", UF: "SP", CEP: "01310100" });
    expect(d.itens[0]).toMatchObject({ cProd: "10", NCM: "21069090", CFOP: "5102", cst: "0102", csosn: true, qCom: 3, vProd: 135 });
    expect(d.totais.vNF).toBe(135);
    expect(d.protocolo.nProt).toBe("135260000000042");
  });
  it("EPEC: só com protocolo do EPEC; guarda motivo e hora da contingência", () => {
    expect(() => dadosDanfeNfe({ xml: EPEC_XML, fonte: "contingencia", documento: {} })).toThrow(/não pode ser impressa/);
    const d = dadosDanfeNfe({ xml: EPEC_XML, fonte: "contingencia", documento: { epec_protocolo: "891260000000001", epec_dh_registro: "2026-11-16T18:01:00Z" } });
    expect(d.epec.nProt).toBe("891260000000001");
    expect(d.xJust).toContain("SVC fora do ar");
  });
  it("NF-e sem autorização (ex.: SVC ainda não autorizada) não imprime", () => {
    expect(() => dadosDanfeNfe({ xml: nfe.replace("<tpEmis>1</tpEmis>", "<tpEmis>6</tpEmis>"), fonte: "contingencia" })).toThrow();
  });
});

describe("htmlDanfeNfe (A4 retrato)", () => {
  it("campos obrigatórios", () => {
    const h = htmlDanfeNfe(dadosDanfeNfe({ xml: PROC, fonte: "autorizada" }));
    for (const t of ["DANFE", "DOCUMENTO AUXILIAR DA NOTA FISCAL ELETRÔNICA", "Nº 000.000.042", "SÉRIE 001", "FOLHA 1/1",
      "PROTOCOLO DE AUTORIZAÇÃO DE USO", "135260000000042", "Natureza da operação", "Venda de mercadoria", "11.222.333/0001-81",
      "NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL", "Av Paulista, 1000", "01310-100", "Valor total da nota", "135,00", "CST / CFOP", "CSOSN 0102", "CFOP 5102", "[NCM 21069090]",
      "Bases de cálculo", "Alíquotas", "Valor dos tributos", "9 - Sem Ocorrência de Transporte", "SEM VALOR FISCAL", "Fone: 1133334444", "<svg"]) expect(h).toContain(t);
    expect(h).toContain(r.chave.match(/.{4}/g).join(" "));
    expect(h).not.toContain(EXPRESSAO_EPEC);
  });
  it("código de barras cabe no quadro da chave (79 mm): mais largo sai cortado e o leitor não lê", () => {
    const h = htmlDanfeNfe(dadosDanfeNfe({ xml: PROC, fonte: "autorizada" }));
    const largura = Number(h.match(/aria-label="Código de barras da chave de acesso" width="([\d.]+)mm"/)[1]);
    expect(largura).toBeLessThanOrEqual(79);
    expect(largura).toBeGreaterThanOrEqual(60); // mínimo do manual
  });
  it("divide os itens pela altura: nome comprido ocupa mais, e nenhuma folha passa do A4", () => {
    const item = (xProd) => ({ cProd: "1", xProd, NCM: "21069090" });
    const curtos = Array.from({ length: 12 }, () => item("X-SALADA"));
    const longos = Array.from({ length: 30 }, () => item("PRODUTO COM NOME BEM COMPRIDO QUE OCUPA DUAS LINHAS NO PAPEL"));
    expect(itensPorFolha({ itens: curtos }).map((l) => l.length)).toEqual([12]);
    const lotes = itensPorFolha({ itens: longos });
    expect(lotes[0].length).toBeLessThan(12);
    expect(lotes.flat()).toHaveLength(30);
    expect(itensPorFolha({ itens: [] })).toEqual([[]]);
    expect(itensPorFolha({ itens: longos, infCpl: "TEXTO ".repeat(300) })[0].length).toBeLessThan(lotes[0].length);
  });
  it("EPEC: duas vias, protocolo do EPEC e expressão obrigatória", () => {
    const h = htmlDanfeNfe(dadosDanfeNfe({ xml: EPEC_XML, fonte: "contingencia", documento: { epec_protocolo: "891260000000001", epec_dh_registro: "2026-11-16T18:01:00Z" } }));
    expect(h.match(/class="via"/g)).toHaveLength(2);
    expect(h).toContain("PROTOCOLO DE AUTORIZAÇÃO DO EPEC");
    expect(h).toContain("891260000000001");
    expect(h).toContain(EXPRESSAO_EPEC);
    expect(h).toContain("Motivo: SEFAZ SP e SVC fora do ar no momento");
    expect(h).toContain("Via do destinatário");
    expect(h).toContain("Via do emitente");
  });
  it("muitos itens: várias folhas numeradas", () => {
    const d = dadosDanfeNfe({ xml: PROC, fonte: "autorizada" });
    d.itens = Array.from({ length: 30 }, () => d.itens[0]);
    const h = htmlDanfeNfe(d);
    const folhas = itensPorFolha(d).length;
    expect(folhas).toBeGreaterThan(1);
    for (let i = 1; i <= folhas; i++) expect(h).toContain(`FOLHA ${i}/${folhas}`);
  });
});

describe("ação danfe da NF-e", () => {
  const deps = (p) => ({ podeEmitir: vi.fn().mockResolvedValue(true), paraDanfe: vi.fn().mockResolvedValue(p) });
  it("autorizada → dados A4", async () => {
    const x = await processarEmissao({ acao: "danfe", documentoId: "d" }, deps({ ok: true, fonte: "autorizada", xml: PROC, documento: { loja_id: 7, modelo: 55, tp_emis: 1 } }));
    expect(x).toMatchObject({ ok: true, modelo: 55 });
    expect(x.danfe.numero).toBe(42);
  });
  it("SVC ainda não autorizada / EPEC sem protocolo → não imprime", async () => {
    expect(await processarEmissao({ acao: "danfe", documentoId: "d" }, deps({ ok: true, fonte: "contingencia", xml: nfe, documento: { loja_id: 7, modelo: 55, tp_emis: 6 } }))).toMatchObject({ code: "SEM_AUTORIZACAO" });
    expect(await processarEmissao({ acao: "danfe", documentoId: "d" }, deps({ ok: true, fonte: "contingencia", xml: EPEC_XML, documento: { loja_id: 7, modelo: 55, tp_emis: 4 } }))).toMatchObject({ code: "SEM_AUTORIZACAO" });
  });
});

describe("DANFE A4: IBS/CBS/Imposto Seletivo (Reforma Tributária, NT 2026.010)", () => {
  const IBS_CBS_SN = { ativo: true, cst: "200", cClassTrib: "200047", cAtivSN: "01", pIBSSN: "0,1", pCBSSN: "0,9" };
  const rSn = dadosNFeDaVenda({ venda, emitente: EMIT, documento: "12345678000195", modelo: 55, serie: 1, numero: 43, ambiente: "homologacao",
    dhEmi: "2026-11-16T18:30:00.000Z", cNF: "48213580", destinatario: DEST, ibsCbsSn: IBS_CBS_SN });
  const nfeSn = montarXmlNFe(rSn.dados).xml;
  const PROC_SN = `<nfeProc versao="4.00">${nfeSn}<protNFe versao="4.00"><infProt><chNFe>${rSn.chave}</chNFe><dhRecbto>2026-11-16T15:30:05-03:00</dhRecbto><nProt>135260000000043</nProt><cStat>100</cStat></infProt></protNFe></nfeProc>`;

  it("nota sem IBS/CBS no XML (MEI, por exemplo): leiaute novo com os campos em branco, nunca 0,00 inventado", () => {
    const d = dadosDanfeNfe({ xml: PROC, fonte: "autorizada" });
    expect(d.ibsCbsIs).toBeNull();
    expect(d.itens[0].ibscbs).toBeNull();
    const h = htmlDanfeNfe(d);
    for (const q of ["Total dos produtos e total da nota", "Total do ICMS / IPI", "Total do IBS / CBS / IS", "Código do regime tributário"]) expect(h).toContain(q);
    for (const c of ["Valor da CBS", "Valor do IBS UF", "Valor do IBS Município", "Valor do Imposto Seletivo"]) expect(h).toContain(`${c}</span><span class="v"></span>`);
    expect(h).not.toContain("cClassTrib");
    expect(h).not.toContain("Simples Nac.");
  });

  it("v1.10: total da nota igual ao vNFTot e preço comercial pelo valor final, quando o XML traz", () => {
    expect(PROC_SN).toContain("<vItem>135.00</vItem>");
    expect(PROC_SN).toContain("<vNFTot>135.00</vNFTot>");
    const outro = PROC_SN.replace("<vNFTot>135.00", "<vNFTot>140.00").replace("</vProd><cEANTrib>", "</vProd><vUnComFinal>46.00</vUnComFinal><vProdFinal>138.00</vProdFinal><cEANTrib>")
      .replace("<total>", "<total><vProdFinalTot>138.00</vProdFinalTot>");
    const d = dadosDanfeNfe({ xml: outro, fonte: "autorizada" });
    expect(d.totais).toMatchObject({ vNF: 140, vProd: 138 });
    expect(d.itens[0]).toMatchObject({ vUnCom: 46, vProd: 138 });
  });

  it("Simples Nacional (NT 2026.005): dadosDanfeNfe traz CRT, item e totais do IBS/CBS", () => {
    expect(rSn.ok, rSn.erro).toBe(true);
    const d = dadosDanfeNfe({ xml: PROC_SN, fonte: "autorizada" });
    expect(d.emitente.crt).toBe("1");
    expect(d.itens[0].ibscbs).toMatchObject({ cClassTrib: "200047", sn: { pIBSSN: 0.1, pCBSSN: 0.9 } });
    expect(d.ibsCbsIs.sn.vIBSSN).toBeGreaterThan(0);
    expect(d.ibsCbsIs.sn.vCBSSN).toBeGreaterThan(0);
  });

  it("Simples Nacional: DANFE imprime CRT, regime de apuração reservado, quadro de totais e detalhe por item", () => {
    const h = htmlDanfeNfe(dadosDanfeNfe({ xml: PROC_SN, fonte: "autorizada" }));
    expect(h).toContain("1 - Simples Nacional");
    expect(h).toContain(`Tipo de regime de apuração do IBS e da CBS</span><span class="v"></span>`); // reservado: sem tag definida
    expect(h).toContain("[cClassTrib 200047]");
    // 135,00 × 0,9% e × 0,1%
    expect(h).toContain(`Valor da CBS - Simples Nacional</span><span class="v">1,22</span>`);
    expect(h).toContain(`Valor do IBS - Simples Nacional</span><span class="v">0,14</span>`);
    expect(h).toContain(`Valor da CBS</span><span class="v"></span>`); // campo oficial não recebe o valor do Simples
  });

  it("regime regular: três colunas de tributos, alíquota efetiva na redução e IS", () => {
    const grupo = `<IS><vBCIS>135.00</vBCIS><pIS>2.00</pIS><vIS>2.70</vIS></IS><IBSCBS><CST>200</CST><cClassTrib>200047</cClassTrib><gIBSCBS><vBC>130.00</vBC>
      <gIBSUF><pIBSUF>0.05</pIBSUF><vIBSUF>0.06</vIBSUF></gIBSUF><gIBSMun><pIBSMun>0.05</pIBSMun><vIBSMun>0.07</vIBSMun></gIBSMun><vIBS>0.13</vIBS>
      <gCBS><pCBS>9.00</pCBS><gRed><pRedAliq>40.00</pRedAliq><pAliqEfet>5.40</pAliqEfet></gRed><vCBS>7.02</vCBS></gCBS></gIBSCBS></IBSCBS>`;
    const totalXml = `<ISTot><vIS>2.70</vIS></ISTot><IBSCBSTot><gIBS><gIBSUF><vIBSUF>0.06</vIBSUF></gIBSUF><gIBSMun><vIBSMun>0.07</vIBSMun></gIBSMun></gIBS><gCBS><vCBS>7.02</vCBS></gCBS></IBSCBSTot>`;
    const d = dadosDanfeNfe({ xml: PROC.replace("</imposto>", `${grupo}</imposto>`).replace("</ICMSTot>", `</ICMSTot>${totalXml}`), fonte: "autorizada" });
    const h = htmlDanfeNfe(d);
    const linha = (r, v) => `<span>${r}</span><span>${v}</span>`;
    for (const t of [linha("IBS / CBS", "130,00"), linha("IS", "135,00"), linha("CBS", "5,40%"), linha("IBS UF", "0,05%"), linha("IBS MUN", "0,05%"), linha("IS", "2,00%"),
      linha("CBS", "7,02"), linha("IBS UF", "0,06"), linha("IBS MUN", "0,07"), linha("IS", "2,70")]) expect(h).toContain(t);
    expect(h).not.toContain("9,00%"); // com redução, vale a alíquota efetiva
    expect(h).toContain(`Valor da CBS</span><span class="v">7,02</span>`);
    expect(h).toContain(`Valor do IBS Município</span><span class="v">0,07</span>`);
  });

  it("transportador, volumes e totais condicionados só quando constam do XML", () => {
    const sem = htmlDanfeNfe(dadosDanfeNfe({ xml: PROC, fonte: "autorizada" }));
    for (const t of ["FCP", "monofásico", "Peso bruto"]) expect(sem).not.toContain(t);
    const xml = PROC.replace(/<transp>[\s\S]*<\/transp>/, "<transp><modFrete>0</modFrete><transporta><CNPJ>11222333000181</CNPJ><xNome>Transportes Exemplo</xNome><xMun>Birigui</xMun><UF>SP</UF></transporta><vol><qVol>3</qVol><esp>CAIXA</esp><pesoB>4.500</pesoB></vol></transp>")
      .replace("<vFCP>0.00</vFCP>", "<vFCP>2.50</vFCP>");
    const h = htmlDanfeNfe(dadosDanfeNfe({ xml, fonte: "autorizada" }));
    for (const t of ["Transportes Exemplo", "Birigui", "CAIXA", "4,500", "Valor do FCP", "2,50"]) expect(h).toContain(t);
  });
});

describe("DANFE A4: enquadramento na folha", () => {
  it("margem padrão de 10 mm, folha na largura útil e tabela de itens esticada até o rodapé", async () => {
    const { CSS_DANFE_NFE } = await import("../../src/lib/fiscal/danfeNfeHtml.js");
    expect(CSS_DANFE_NFE).toContain("@page{size:A4 portrait;margin:10mm}");
    expect(CSS_DANFE_NFE).toMatch(/\.folha\{width:100%;min-height:275mm;display:flex;flex-direction:column/);
    const html = htmlDanfeNfe(dadosDanfeNfe({ xml: PROC, fonte: "autorizada", documento: { id: "d1" } }));
    expect(html).toContain('class="itensbox"');
    expect(html).toContain('class="fill"');
    // as colunas em mm foram trocadas por frações: a folha acompanha a largura da página
    expect(html).not.toMatch(/grid-template-columns:[^"]*\dmm/);
  });
});

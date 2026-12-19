// Montagem do XML da NF-e/NFC-e (leiaute 4.00): formatadores, grupos, variações de tributação e recusas.
import { describe, it, expect } from "vitest";
import {
  LEIAUTE, montarXmlNFe, dataHoraFiscal, dec, descricaoProdutoFiscal, textoFiscal,
} from "./nfeXml.js";

// Padrões copiados do XSD oficial (PL 010h v1.03, tiposBasico_v4.00.xsd).
const PADROES_XSD = {
  TDec_1302: /^(0|0\.[0-9]{2}|[1-9][0-9]{0,12}(\.[0-9]{2})?)$/,
  TDec_1104v: /^(0|0\.[0-9]{1,4}|[1-9][0-9]{0,10}|[1-9][0-9]{0,10}(\.[0-9]{1,4})?)$/,
  TDec_1110v: /^(0|0\.[0-9]{1,10}|[1-9][0-9]{0,10}|[1-9][0-9]{0,10}(\.[0-9]{1,10})?)$/,
  TDec_0302a04: /^(0|0\.[0-9]{2,4}|[1-9][0-9]{0,2}(\.[0-9]{2,4})?)$/,
  TDateTimeUTC: /^20\d\d-\d\d-\d\dT\d\d:\d\d:\d\d[-+]\d\d:00$/,
  TString: /^([!-ÿ][ -ÿ]*[!-ÿ]|[!-ÿ])$/,
};

// ---------------------------------------------------------------- Leitura simples do XML gerado (sem dependência)
const valorDaTag = (xml, nome) => (xml.match(new RegExp(`<${nome}>([^<]*)</${nome}>`)) || [])[1];
const valoresDaTag = (xml, nome) => [...xml.matchAll(new RegExp(`<${nome}>([^<]*)</${nome}>`, "g"))].map((achado) => achado[1]);
const posicoesDasTags = (xml, nomes) => nomes.map((nome) => xml.indexOf(`<${nome}`));

// ---------------------------------------------------------------- Nota-base (NFC-e de dois itens, Simples Nacional)
const CHAVE_NFCE = "35261112345678000195650010000000011234567890";

function montarNotaBase(extras = {}) {
  return {
    chave: CHAVE_NFCE,
    ide: { cUF: "35", cNF: "23456789", natOp: "Venda de mercadoria", mod: 65, serie: 1, nNF: 1, dhEmi: "2026-11-15T15:30:00.000Z", tpAmb: 2, cMunFG: "3550308", cDV: "0" },
    emit: {
      CNPJ: "12345678000195", xNome: "Hamburgueria Teste Ltda", xFant: "Burger Teste", IE: "123456789012", CRT: "1",
      ender: { xLgr: "Rua das Flores", nro: "100", xBairro: "Centro", cMun: "3550308", xMun: "São Paulo", UF: "SP", CEP: "01001000" },
    },
    itens: [
      {
        cProd: "10", xProd: "X-Burger", NCM: "21069090", CFOP: "5102", uCom: "UN", qCom: 1, vUnCom: 30, vProd: 30,
        icms: { grupo: "ICMSSN102", orig: "0", CSOSN: "102" },
        pis: { grupo: "PISOutr", CST: "49", vBC: 0, p: 0, v: 0 },
        cofins: { grupo: "COFINSOutr", CST: "49", vBC: 0, p: 0, v: 0 },
      },
      {
        cProd: "11", xProd: "Refrigerante Lata", NCM: "22021000", CEST: "0300700", CFOP: "5405", uCom: "UN", qCom: 2, vUnCom: 7, vProd: 14, vDesc: 1.4,
        icms: { grupo: "ICMSSN102", orig: "0", CSOSN: "102" },
        pis: { grupo: "PISNT", CST: "04" },
        cofins: { grupo: "COFINSNT", CST: "04" },
      },
    ],
    pag: { detPag: [{ tPag: "01", vPag: 50 }], vTroco: 7.4 },
    ...extras,
  };
}

// Nota-base com o grupo de ICMS do primeiro item trocado.
function notaComIcms(icms) {
  const nota = montarNotaBase();
  nota.itens[0] = { ...nota.itens[0], icms };
  return nota;
}
// Nota-base com o ambiente alterado (1 = produção, 2 = homologação).
const notaNoAmbiente = (nota, tpAmb) => ({ ...nota, ide: { ...nota.ide, tpAmb } });

describe("formatadores", () => {
  it("textoFiscal tira espaços das pontas, junta espaços repetidos e remove o que o leiaute não aceita", () => {
    expect(textoFiscal("  X-Burger   duplo  ")).toBe("X-Burger duplo");
    expect(textoFiscal("Açaí 🍓 500ml")).toBe("Açaí 500ml");
    expect(textoFiscal("linha\nquebrada\ttab")).toBe("linha quebrada tab");
    expect(PADROES_XSD.TString.test(textoFiscal("Pão de queijo"))).toBe(true);
  });

  it("dec formata as casas decimais como o XSD pede", () => {
    expect(dec(30, 2)).toBe("30.00");
    expect(dec(0, 2)).toBe("0.00");
    expect(PADROES_XSD.TDec_1302.test(dec(0, 2))).toBe(true);
    expect(dec(0.1 + 0.2, 2)).toBe("0.30");
    expect(dec(2, 4)).toBe("2.0000");
    expect(PADROES_XSD.TDec_1104v.test(dec(2, 4))).toBe(true);
  });

  it("dataHoraFiscal usa o horário de Brasília e não leva milissegundos", () => {
    expect(dataHoraFiscal("2026-11-15T15:30:00.000Z")).toBe("2026-11-15T12:30:00-03:00");
    expect(dataHoraFiscal("2026-11-15T01:05:09Z", "-05:00")).toBe("2026-11-14T20:05:09-05:00");
    expect(PADROES_XSD.TDateTimeUTC.test(dataHoraFiscal(new Date()))).toBe(true);
  });
});

describe("montarXmlNFe: NFC-e (modelo 65)", () => {
  const { xml, avisos } = montarXmlNFe(montarNotaBase());

  it("raiz, namespace, versão e Id com a chave", () => {
    expect(xml.startsWith('<NFe xmlns="http://www.portalfiscal.inf.br/nfe"><infNFe Id="NFe' + CHAVE_NFCE + '" versao="4.00">')).toBe(true);
    expect(LEIAUTE.versao).toBe("4.00");
    expect(xml.endsWith("</infNFe></NFe>")).toBe(true);
  });

  it("os grupos seguem a ordem do leiaute", () => {
    const posicoes = posicoesDasTags(xml, ["ide", "emit", "det", "total", "transp", "pag"]);
    expect(posicoes.every((posicao, indice) => posicao > 0 && (indice === 0 || posicao > posicoes[indice - 1]))).toBe(true);
  });

  it("ide da NFC-e: impressão DANFE NFC-e, venda presencial e consumidor final", () => {
    expect(valorDaTag(xml, "mod")).toBe("65");
    expect(valorDaTag(xml, "tpImp")).toBe("4");
    expect(valorDaTag(xml, "indPres")).toBe("1");
    expect(valorDaTag(xml, "indFinal")).toBe("1");
    expect(valorDaTag(xml, "dhEmi")).toBe("2026-11-15T12:30:00-03:00");
    expect(valorDaTag(xml, "procEmi")).toBe("0");
  });

  it("itens: sem GTIN e com quantidades e valores no formato do XSD", () => {
    expect(valoresDaTag(xml, "cEAN")).toEqual(["SEM GTIN", "SEM GTIN"]);
    expect(xml).toContain('<det nItem="1">');
    expect(xml).toContain('<det nItem="2">');
    valoresDaTag(xml, "qCom").forEach((valor) => expect(PADROES_XSD.TDec_1104v.test(valor)).toBe(true));
    valoresDaTag(xml, "vUnCom").forEach((valor) => expect(PADROES_XSD.TDec_1110v.test(valor)).toBe(true));
    valoresDaTag(xml, "vProd").forEach((valor) => expect(PADROES_XSD.TDec_1302.test(valor)).toBe(true));
    expect(valorDaTag(xml, "CEST")).toBe("0300700");
  });

  it("tributos do Simples: CSOSN 102 e PIS/COFINS nos grupos corretos", () => {
    expect(xml).toContain("<ICMSSN102><orig>0</orig><CSOSN>102</CSOSN></ICMSSN102>");
    expect(xml).toContain("<PISNT><CST>04</CST></PISNT>");
    expect(xml).toContain("<PISOutr><CST>49</CST><vBC>0.00</vBC><pPIS>0.00</pPIS><vPIS>0.00</vPIS></PISOutr>");
  });

  it("os totais batem com a soma dos itens", () => {
    expect(xml).toMatch(/<ICMSTot><vBC>0\.00<\/vBC><vICMS>0\.00<\/vICMS><vICMSDeson>0\.00<\/vICMSDeson>/);
    const trechoDosTotais = xml.slice(xml.indexOf("<ICMSTot>"));
    expect(valorDaTag(trechoDosTotais, "vProd")).toBe("44.00");
    expect(valorDaTag(trechoDosTotais, "vDesc")).toBe("1.40");
    expect(valorDaTag(trechoDosTotais, "vNF")).toBe("42.60");
  });

  it("sem transporte e com pagamento acompanhado de troco", () => {
    expect(xml).toContain("<transp><modFrete>9</modFrete></transp>");
    expect(xml).toContain("<pag><detPag><tPag>01</tPag><vPag>50.00</vPag></detPag><vTroco>7.40</vTroco></pag>");
  });

  it("sem destinatário quando o consumidor não se identifica e sem assinatura (ela entra na Etapa 4)", () => {
    expect(xml).not.toContain("<dest>");
    expect(xml).not.toContain("Signature");
    expect(avisos).toEqual(expect.arrayContaining([expect.stringMatching(/IBS\/CBS/)]));
  });
});

describe("montarXmlNFe: variações", () => {
  it("consumidor com CPF na nota", () => {
    const { xml } = montarXmlNFe(montarNotaBase({ dest: { CPF: "12345678909" } }));
    expect(xml).toContain("<dest><CPF>12345678909</CPF><xNome>NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL</xNome><indIEDest>9</indIEDest></dest>");
  });

  it("NF-e (55): DANFE retrato e destinatário com nome", () => {
    const endereco = { xLgr: "Av Paulista", nro: "1000", xBairro: "Bela Vista", cMun: "3550308", xMun: "São Paulo", UF: "SP", CEP: "01310-100" };
    const nota = montarNotaBase({ dest: { CNPJ: "11222333000181", xNome: "Empresa Cliente Ltda", ender: endereco, indIEDest: "1", IE: "111.222.333.444" } });
    nota.ide.mod = 55;
    const { xml } = montarXmlNFe(nota);
    expect(valorDaTag(xml, "mod")).toBe("55");
    expect(valorDaTag(xml, "tpImp")).toBe("1");
    expect(xml).toContain("<dest><CNPJ>11222333000181</CNPJ><xNome>NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL</xNome><enderDest><xLgr>Av Paulista</xLgr><nro>1000</nro><xBairro>Bela Vista</xBairro><cMun>3550308</cMun><xMun>São Paulo</xMun><UF>SP</UF><CEP>01310100</CEP><cPais>1058</cPais><xPais>Brasil</xPais></enderDest><indIEDest>1</indIEDest><IE>111222333444</IE></dest>");
  });

  it("NF-e (55) sem endereço do destinatário gera erro (rejeição 726)", () => {
    const nota = montarNotaBase({ dest: { CNPJ: "11222333000181", xNome: "Empresa Cliente Ltda", indIEDest: "9" } });
    nota.ide.mod = 55;
    expect(() => montarXmlNFe(nota)).toThrow(/endereço do destinatário/);
  });

  it("Regime Normal: ICMS00 com base, alíquota e valor", () => {
    const nota = montarNotaBase();
    nota.emit.CRT = "3";
    nota.itens = [{ ...nota.itens[0], icms: { grupo: "ICMS00", orig: "0", CST: "00", modBC: "3", vBC: 30, pICMS: 18, vICMS: 5.4 } }];
    nota.pag = { detPag: [{ tPag: "17", vPag: 30 }] };
    const { xml } = montarXmlNFe(nota);
    expect(xml).toContain("<ICMS00><orig>0</orig><CST>00</CST><modBC>3</modBC><vBC>30.00</vBC><pICMS>18.00</pICMS><vICMS>5.40</vICMS></ICMS00>");
    const trechoDosTotais = xml.slice(xml.indexOf("<ICMSTot>"));
    expect(valorDaTag(trechoDosTotais, "vBC")).toBe("30.00");
    expect(valorDaTag(trechoDosTotais, "vICMS")).toBe("5.40");
  });

  it("grupo IBS/CBS quando a regra traz CST e cClassTrib", () => {
    const nota = montarNotaBase();
    // CST, cClassTrib e alíquotas abaixo são valores de TESTE (apenas o formato do XSD), não regra fiscal.
    nota.itens = [{ ...nota.itens[0], ibscbs: { CST: "000", cClassTrib: "999999", vBC: 30, pIBSUF: 0.1, vIBSUF: 0.03, pIBSMun: 0, vIBSMun: 0, pCBS: 0.9, vCBS: 0.27 } }];
    nota.pag = { detPag: [{ tPag: "01", vPag: 30 }] };
    const { xml, avisos } = montarXmlNFe(nota);
    expect(xml).toContain("<IBSCBS><CST>000</CST><cClassTrib>999999</cClassTrib><gIBSCBS><vBC>30.00</vBC><gIBSUF><pIBSUF>0.10</pIBSUF><vIBSUF>0.03</vIBSUF></gIBSUF><gIBSMun><pIBSMun>0.00</pIBSMun><vIBSMun>0.00</vIBSMun></gIBSMun><vIBS>0.03</vIBS><gCBS><pCBS>0.90</pCBS><vCBS>0.27</vCBS></gCBS></gIBSCBS></IBSCBS>");
    expect(xml).toContain("<IBSCBSTot><vBCIBSCBS>30.00</vBCIBSCBS>");
    expect(avisos.join(" ")).not.toMatch(/IBS\/CBS/);
  });

  it("cartão com grupo card (o tipo de integração vem da configuração)", () => {
    const nota = montarNotaBase({ pag: { detPag: [{ tPag: "03", vPag: 42.6, card: { tpIntegra: "2" } }] } });
    const { xml } = montarXmlNFe(nota);
    expect(xml).toContain("<detPag><tPag>03</tPag><vPag>42.60</vPag><card><tpIntegra>2</tpIntegra></card></detPag>");
  });

  it("escapa os caracteres especiais do XML", () => {
    const nota = montarNotaBase();
    nota.itens[0] = { ...nota.itens[0], xProd: 'Porção "Fritas" & <Molho>' };
    const { xml } = montarXmlNFe(notaNoAmbiente(nota, 1)); // produção: descrição real do produto
    // Forma canônica C14N: aspas literais no texto; & < > escapados.
    expect(xml).toContain('<xProd>Porção "Fritas" &amp; &lt;Molho&gt;</xProd>');
  });

  it("informações complementares e responsável técnico (ambos opcionais)", () => {
    const responsavelTecnico = { CNPJ: "11222333000181", xContato: "Suporte Pedido Prime", email: "suporte@exemplo.com.br", fone: "11999990000" };
    const { xml } = montarXmlNFe(montarNotaBase({ infAdic: { infCpl: "Mesa 7 - Comanda BUR-000001" }, respTec: responsavelTecnico }));
    expect(xml).toContain("<infAdic><infCpl>Mesa 7 - Comanda BUR-000001</infCpl></infAdic>");
    expect(xml).toContain("<infRespTec><CNPJ>11222333000181</CNPJ><xContato>Suporte Pedido Prime</xContato><email>suporte@exemplo.com.br</email><fone>11999990000</fone></infRespTec>");
    expect(xml.indexOf("<infAdic>")).toBeLessThan(xml.indexOf("<infRespTec>"));
  });
});

describe("montarXmlNFe: recusas (nunca gera XML inválido em silêncio)", () => {
  // Devolve a mensagem de erro da montagem, ou null quando a nota é aceita.
  const mensagemDeErro = (nota) => { try { montarXmlNFe(nota); return null; } catch (erro) { return erro.message; } };

  it("chave fora do padrão", () => expect(mensagemDeErro(montarNotaBase({ chave: "123" }))).toMatch(/chave/i));

  it("contingência: tpEmis deve bater com a chave e exige justificativa de 15 a 256 caracteres", () => {
    const chaveDeContingencia = CHAVE_NFCE.slice(0, 34) + "9" + CHAVE_NFCE.slice(35);
    const ideCom = (alteracoes) => ({ ...montarNotaBase().ide, ...alteracoes });
    expect(mensagemDeErro(montarNotaBase({ ide: ideCom({ tpEmis: 9 }) }))).toMatch(/não bate com a chave/);
    expect(mensagemDeErro(montarNotaBase({ chave: chaveDeContingencia }))).toMatch(/não bate com a chave/);
    expect(mensagemDeErro(montarNotaBase({ chave: chaveDeContingencia, ide: ideCom({ tpEmis: 9, dhCont: "2026-11-15T15:31:00Z", xJust: "curta" }) }))).toMatch(/15 a 256/);
    const xmlAceito = montarXmlNFe(montarNotaBase({ chave: chaveDeContingencia, ide: ideCom({ tpEmis: 9, dhCont: "2026-11-15T15:31:00Z", xJust: "SEFAZ fora do ar no momento" }) })).xml;
    expect(xmlAceito).toContain("<verProc>PedidoPrime 1.0</verProc><dhCont>2026-11-15T12:31:00-03:00</dhCont><xJust>SEFAZ fora do ar no momento</xJust></ide>");
  });

  it("nota sem itens", () => expect(mensagemDeErro(montarNotaBase({ itens: [] }))).toMatch(/itens/i));

  it("ICMSSN500 só aceita CSOSN 500", () => {
    const aceita = notaComIcms({ grupo: "ICMSSN500", orig: "0", CSOSN: "500" });
    expect(montarXmlNFe(aceita).xml).toContain("<ICMSSN500><orig>0</orig><CSOSN>500</CSOSN></ICMSSN500>");
    const recusada = notaComIcms({ grupo: "ICMSSN500", orig: "0", CSOSN: "102" });
    expect(mensagemDeErro(recusada)).toMatch(/ICMSSN500 exige CSOSN 500/);
  });

  it("ICMSSN101 (Simples com crédito): orig, CSOSN, pCredSN e vCredICMSSN; recusa dado inválido", () => {
    const aceita = notaComIcms({ grupo: "ICMSSN101", orig: "0", CSOSN: "101", pCredSN: 1.25, vCredICMSSN: 0.75 });
    expect(montarXmlNFe(aceita).xml).toContain("<ICMSSN101><orig>0</orig><CSOSN>101</CSOSN><pCredSN>1.25</pCredSN><vCredICMSSN>0.75</vCredICMSSN></ICMSSN101>");
    const csosnErrado = notaComIcms({ grupo: "ICMSSN101", orig: "0", CSOSN: "102", pCredSN: 1.25, vCredICMSSN: 0.75 });
    expect(mensagemDeErro(csosnErrado)).toMatch(/ICMSSN101 exige CSOSN 101/);
    const semAliquota = notaComIcms({ grupo: "ICMSSN101", orig: "0", CSOSN: "101", pCredSN: 0, vCredICMSSN: 0 });
    expect(mensagemDeErro(semAliquota)).toMatch(/pCredSN/);
    const semValor = notaComIcms({ grupo: "ICMSSN101", orig: "0", CSOSN: "101", pCredSN: 1.25 });
    expect(mensagemDeErro(semValor)).toMatch(/vCredICMSSN/);
  });

  it("ICMSSN900: só orig+CSOSN, com ICMS próprio, com crédito e com os dois; recusa ST e dado inválido", () => {
    expect(montarXmlNFe(notaComIcms({ grupo: "ICMSSN900", orig: "0", CSOSN: "900" })).xml).toContain("<ICMSSN900><orig>0</orig><CSOSN>900</CSOSN></ICMSSN900>");
    const comIcmsProprio = montarXmlNFe(notaComIcms({ grupo: "ICMSSN900", orig: "0", CSOSN: "900", modBC: "3", vBC: 100, pICMS: 18, vICMS: 18 }));
    expect(comIcmsProprio.xml).toContain("<ICMSSN900><orig>0</orig><CSOSN>900</CSOSN><modBC>3</modBC><vBC>100.00</vBC><pICMS>18.00</pICMS><vICMS>18.00</vICMS></ICMSSN900>");
    expect(comIcmsProprio.xml).toContain("<vBC>100.00</vBC><vICMS>18.00</vICMS><vICMSDeson>"); // entra no ICMSTot
    const comIcmsECredito = montarXmlNFe(notaComIcms({ grupo: "ICMSSN900", orig: "0", CSOSN: "900", modBC: "3", vBC: 100, pRedBC: 10, pICMS: 18, vICMS: 18, pCredSN: 1.25, vCredICMSSN: 1.25 })).xml;
    expect(comIcmsECredito).toContain("<pRedBC>10.00</pRedBC><pICMS>18.00</pICMS><vICMS>18.00</vICMS><pCredSN>1.25</pCredSN><vCredICMSSN>1.25</vCredICMSSN></ICMSSN900>");
    expect(mensagemDeErro(notaComIcms({ grupo: "ICMSSN900", orig: "0", CSOSN: "900", vBCST: 10, vICMSST: 1 }))).toMatch(/ST no CSOSN 900/);
    expect(mensagemDeErro(notaComIcms({ grupo: "ICMSSN900", orig: "0", CSOSN: "101" }))).toMatch(/exige CSOSN 900/);
    expect(mensagemDeErro(notaComIcms({ grupo: "ICMSSN900", orig: "0", CSOSN: "900", modBC: "3", vBC: 100, pICMS: 0, vICMS: 0 }))).toMatch(/ICMS próprio inválidas/);
    expect(mensagemDeErro(notaComIcms({ grupo: "ICMSSN900", orig: "0", CSOSN: "900", pCredSN: 0, vCredICMSSN: 0 }))).toMatch(/crédito do Simples/);
  });

  it("grupo de ICMS não suportado", () => {
    expect(mensagemDeErro(notaComIcms({ grupo: "ICMSSN201", CSOSN: "201" }))).toMatch(/ICMSSN201/);
  });

  it("NCM inválido", () => {
    const nota = montarNotaBase();
    nota.itens[0] = { ...nota.itens[0], NCM: "2106" };
    expect(mensagemDeErro(nota)).toMatch(/NCM/);
  });

  it("pagamento menor que o valor da nota", () => {
    expect(mensagemDeErro(montarNotaBase({ pag: { detPag: [{ tPag: "01", vPag: 10 }] } }))).toMatch(/pagamento/i);
  });

  it("código de pagamento fora do formato", () => {
    expect(mensagemDeErro(montarNotaBase({ pag: { detPag: [{ tPag: "PIX", vPag: 50 }] } }))).toMatch(/tPag/);
  });
});

describe("montarXmlNFe: descrição do 1º item em homologação (rejeição 373)", () => {
  it("com tpAmb=2 só o 1º item leva a descrição oficial de teste; os demais mantêm a própria", () => {
    const nota = montarNotaBase();
    const segundoItem = { ...nota.itens[0], cProd: "2", xProd: "Batata" };
    const { xml } = montarXmlNFe({ ...nota, itens: [nota.itens[0], segundoItem], pag: { detPag: [{ tPag: "01", vPag: 60 }] } });
    const descricoes = [...xml.matchAll(/<xProd>([^<]*)<\/xProd>/g)].map((achado) => achado[1]);
    expect(descricoes[0]).toBe("NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL");
    expect(descricoes[1]).toBe("Batata");
  });

  it("com tpAmb=1 (produção) a descrição é a real do produto", () => {
    const { xml } = montarXmlNFe(notaNoAmbiente(montarNotaBase(), 1));
    const descricaoDeHomologacao = "HOMOLOGACAO - SEM VALOR FISCAL</xProd>";
    expect(xml).not.toContain(descricaoDeHomologacao);
  });
});

describe("descrição do produto (xProd) aceita pela SEFAZ", () => {
  it("aspas, travessões e reticências tipográficos viram os simples; emoji e símbolos saem; espaços são normalizados", () => {
    expect(descricaoProdutoFiscal("  X-Burger “Duplo” – 180g…  🍔 ™  ")).toBe('X-Burger "Duplo" - 180g...');
    const comQuebraETab = "Pão\n  de\tqueijo";
    expect(descricaoProdutoFiscal(comQuebraETab)).toBe("Pão de queijo");
    expect(descricaoProdutoFiscal("Açaí 500ml (Café)")).toBe("Açaí 500ml (Café)"); // acentos do Latin-1 permanecem
  });

  it("letras que não existem no Latin-1 perdem o acento em vez de desaparecer", () => {
    const comLetrasHungaras = "Gőzölgő Ł";
    expect(descricaoProdutoFiscal(comLetrasHungaras)).toBe("Gozölgo L");
  });

  it("limita a 120 caracteres sem deixar espaço no final", () => {
    const cortada = descricaoProdutoFiscal(`${"a".repeat(119)} bbbbbb`);
    expect(cortada.length).toBeLessThanOrEqual(120);
    expect(cortada.endsWith(" ")).toBe(false);
  });

  it("sem nada aproveitável devolve vazio e a nota é recusada com mensagem clara", () => {
    const apenasEmojis = "🍔🍟";
    expect(descricaoProdutoFiscal(apenasEmojis)).toBe("");
    const nota = montarNotaBase();
    nota.itens[0] = { ...nota.itens[0], xProd: "🍔" };
    expect(() => montarXmlNFe(notaNoAmbiente(nota, 1))).toThrow(/descrição vazia/);
  });

  it("no XML o xProd nunca passa de 120 caracteres nem leva caracteres inválidos", () => {
    const nota = montarNotaBase();
    nota.itens[0] = { ...nota.itens[0], xProd: `“${"Hambúrguer artesanal ".repeat(12)}”` };
    const { xml } = montarXmlNFe(notaNoAmbiente(nota, 1));
    const descricaoNoXml = xml.match(/<xProd>([^<]*)<\/xProd>/)[1];
    expect(descricaoNoXml.length).toBeLessThanOrEqual(120 + 10); // escapes (&quot; não é usado; & < > podem alongar)
    expect(descricaoNoXml).not.toMatch(/[“”]/);
  });
});

describe("textos do emitente respeitam o limite de 60 caracteres do leiaute", () => {
  it("razão social e logradouro compridos são cortados em 60, evitando a rejeição de schema na SEFAZ", () => {
    const nota = montarNotaBase();
    const { xml } = montarXmlNFe({ ...nota, emit: { ...nota.emit, xNome: "Razão ".repeat(20), ender: { ...nota.emit.ender, xLgr: "Rua ".repeat(30) } } });
    const razaoNoXml = xml.match(/<emit>[\s\S]*?<xNome>([^<]*)<\/xNome>/)[1];
    const logradouroNoXml = xml.match(/<xLgr>([^<]*)<\/xLgr>/)[1];
    expect(razaoNoXml.length).toBeLessThanOrEqual(60);
    expect(logradouroNoXml.length).toBeLessThanOrEqual(60);
  });
});

describe("emitente: o CNAE só sai junto com a Inscrição Municipal (o leiaute rejeita CNAE sem IM)", () => {
  it("loja com CNAE mas sem IM: o CNAE não entra na nota (senão a SEFAZ rejeita o schema)", () => {
    const nota = montarNotaBase();
    const { xml } = montarXmlNFe({ ...nota, emit: { ...nota.emit, CNAE: "8219999" } });
    for (const tagAusente of ["<CNAE>", "<IM>"]) expect(xml).not.toContain(tagAusente);
  });

  it("com IM e CNAE os dois saem, na ordem do leiaute (IE, IM, CNAE, CRT)", () => {
    const nota = montarNotaBase();
    const { xml } = montarXmlNFe({ ...nota, emit: { ...nota.emit, IM: "12345", CNAE: "8219999" } });
    for (const tagPresente of ["<IM>12345</IM>", "<CNAE>8219999</CNAE>"]) expect(xml).toContain(tagPresente);
    const posicoes = posicoesDasTags(xml, ["IE", "IM", "CNAE", "CRT"]);
    expect(posicoes).toEqual([...posicoes].sort((a, b) => a - b));
  });
});

describe("nome do destinatário em homologação (rejeição 598)", async () => {
  const { montarXmlNFe: montarXml, XNOME_DEST_HOMOLOGACAO } = await import("./nfeXml.js");

  // NFC-e mínima de um item, no ambiente e com o destinatário informados.
  const notaComDestinatario = (tpAmb, destinatario) => ({
    chave: "35261144422195000133650010000000051474534564",
    ide: { cUF: "35", cNF: "47453456", natOp: "Venda de mercadoria", mod: 65, serie: 1, nNF: 5, dhEmi: "2026-11-21T02:10:25Z", tpAmb, cMunFG: "3518206" },
    emit: {
      CNPJ: "44422195000133", xNome: "Empresa Teste", IE: "110042490114", CRT: "4",
      ender: { xLgr: "Rua A", nro: "1", xBairro: "Centro", cMun: "3518206", xMun: "Guararapes", UF: "SP", CEP: "16705424" },
    },
    dest: destinatario,
    itens: [{
      cProd: "1", xProd: "X-Burger", NCM: "21069090", CFOP: "5102", uCom: "UN", qCom: 1, vUnCom: 30, vProd: 30,
      icms: { grupo: "ICMSSN102", orig: "0", CSOSN: "102" }, pis: { grupo: "PISNT", CST: "04" }, cofins: { grupo: "COFINSNT", CST: "04" },
    }],
    pag: { detPag: [{ tPag: "01", vPag: 30 }] },
  });

  it("homologação com CPF: o nome do destinatário é o texto padrão da SEFAZ (NFC-e)", () => {
    const { xml } = montarXml(notaComDestinatario(2, { CPF: "52998224725", indIEDest: "9" }));
    expect(xml).toContain(`<dest><CPF>52998224725</CPF><xNome>${XNOME_DEST_HOMOLOGACAO}</xNome><indIEDest>9</indIEDest></dest>`);
  });

  it("homologação: mesmo que venha outro nome, vale o texto padrão (NF-e e NFC-e)", () => {
    const { xml } = montarXml({ ...notaComDestinatario(2, { CNPJ: "11222333000181", xNome: "Cliente Qualquer Ltda", indIEDest: "9" }) });
    expect(xml).toContain(`<xNome>${XNOME_DEST_HOMOLOGACAO}</xNome>`);
    expect(xml).not.toContain("Cliente Qualquer");
  });

  it("produção: a NFC-e leva só o CPF (sem inventar nome) e o nome digitado vai como está", () => {
    expect(montarXml(notaComDestinatario(1, { CPF: "52998224725", indIEDest: "9" })).xml).toContain("<dest><CPF>52998224725</CPF><indIEDest>9</indIEDest></dest>");
    expect(montarXml(notaComDestinatario(1, { CNPJ: "11222333000181", xNome: "Cliente Ltda", indIEDest: "9" })).xml).toContain("<xNome>Cliente Ltda</xNome>");
  });

  it("o texto padrão cabe em 60 caracteres (limite do campo)", () => {
    expect(XNOME_DEST_HOMOLOGACAO.length).toBeLessThanOrEqual(60);
  });
});

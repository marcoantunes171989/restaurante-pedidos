// @vitest-environment jsdom
// Tela de XML da nota no navegador: busca no servidor, leitura em tags, pesquisa, indentação, download e consumidor identificado.
import { it, describe, expect, vi } from "vitest";
import {
  buscarXmlDaNota, nomeArquivoXml, normalizarBusca, xmlParaLinhas, filtrarLinhas,
  trechosDestacados, resumoDoXml, xmlIndentado, baixarXml,
} from "./xmlNota";

// ---------------------------------------------------------------- XML de referência (NFC-e com dois itens)
const CHAVE_DA_NOTA = "35261144422195000133650010000000011761124180";
const XML_DA_NOTA =
  `<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><NFe><infNFe Id="NFe${CHAVE_DA_NOTA}" versao="4.00"><ide><nNF>1</nNF><dhEmi>2026-11-20T16:11:00-03:00</dhEmi></ide>\n` +
  `<emit><xNome>Burger Station Ltda</xNome></emit><dest><xNome>Maria Açaí</xNome></dest>\n` +
  `<det nItem="1"><prod><xProd>X-Burger</xProd><NCM>21069090</NCM><vProd>30.00</vProd></prod></det>\n` +
  `<det nItem="2"><prod><xProd>Refri Lata</xProd><NCM>22021000</NCM><vProd>6.00</vProd></prod></det>\n` +
  `<total><ICMSTot><vNF>36.00</vNF></ICMSTot></total></infNFe></NFe><protNFe><infProt><nProt>135260000000001</nProt></infProt></protNFe></nfeProc>`;

describe("busca e nome do arquivo", () => {
  it("solicita a ação xml ao servidor e devolve o XML recebido", async () => {
    const servidor = vi.fn(async () => ({ ok: true, xml: XML_DA_NOTA, chave: CHAVE_DA_NOTA, modelo: 65 }));
    const resposta = await buscarXmlDaNota({ documentoId: "d1", buscar: servidor });
    expect(servidor).toHaveBeenCalledWith({ acao: "xml", documentoId: "d1" });
    expect(resposta.ok).toBe(true);
  });

  it("o erro do servidor vira uma mensagem para a tela", async () => {
    const servidorQueNega = async () => ({ ok: false, erro: "Sem permissão." });
    const servidorSemResposta = async () => null;
    expect(await buscarXmlDaNota({ documentoId: "d", buscar: servidorQueNega })).toEqual({ ok: false, erro: "Sem permissão." });
    expect((await buscarXmlDaNota({ documentoId: "d", buscar: servidorSemResposta })).erro).toMatch(/Não foi possível/);
  });

  it("nome do arquivo: chave de acesso mais o tipo; sem chave, modelo-série-número", () => {
    expect(nomeArquivoXml({ chave: CHAVE_DA_NOTA, modelo: 65 })).toBe(`${CHAVE_DA_NOTA}-nfce.xml`);
    expect(nomeArquivoXml({ chave: CHAVE_DA_NOTA, modelo: 55 })).toBe(`${CHAVE_DA_NOTA}-nfe.xml`);
    const semChave = { modelo: 65, serie: 1, numero: 7 };
    expect(nomeArquivoXml(semChave)).toBe("NFCe-1-7.xml");
  });
});

describe("leitura do XML como lista de tags", () => {
  const linhas = xmlParaLinhas(XML_DA_NOTA);

  it("uma linha por tag, com o caminho e os itens repetidos numerados", () => {
    const [raizDoDocumento] = linhas;
    expect(raizDoDocumento).toMatchObject({ tag: "nfeProc", nivel: 0 });
    const descricoes = linhas.filter((linha) => linha.tag === "xProd");
    expect(descricoes.map((linha) => linha.valor)).toEqual(["X-Burger", "Refri Lata"]);
    expect(descricoes[0].caminho).toBe("nfeProc › NFe › infNFe › det[1] › prod › xProd");
    expect(descricoes[1].caminho).toContain("det[2]");
  });

  it("mostra os atributos (menos o xmlns) e o resumo encontra chave, protocolo, valor, emitente e itens", () => {
    expect(linhas.find((linha) => linha.tag === "det").atributos).toBe('nItem="1"');
    expect(resumoDoXml(linhas)).toMatchObject({
      chave: CHAVE_DA_NOTA, protocolo: "135260000000001", valorNota: "36.00", emitente: "Burger Station Ltda", destinatario: "Maria Açaí", itens: 2,
    });
  });

  it("XML inválido gera um erro claro", () => expect(() => xmlParaLinhas("<a><b></a>")).toThrow(/não pôde ser lido/));
});

describe("pesquisa no conteúdo das tags", () => {
  const linhas = xmlParaLinhas(XML_DA_NOTA);
  // Resultado da pesquisa reduzido às folhas, no formato "tag:valor".
  const folhasEncontradas = (termo) => filtrarLinhas(linhas, termo).filter((linha) => linha.folha).map((linha) => `${linha.tag}:${linha.valor}`);

  it("pelo nome da tag", () => expect(folhasEncontradas("vProd")).toEqual(["vProd:30.00", "vProd:6.00"]));

  it("pelo valor, sem diferenciar maiúscula nem acento", () => {
    expect(folhasEncontradas("BURGER")).toContain("xProd:X-Burger");
    expect(folhasEncontradas("acai")).toEqual(["xNome:Maria Açaí"]);
  });

  it("tag=valor restringe à tag e várias palavras exigem todas", () => {
    expect(folhasEncontradas("xProd=refri")).toEqual(["xProd:Refri Lata"]);
    expect(folhasEncontradas("xnome=burger")).toEqual(["xNome:Burger Station Ltda"]);
    expect(folhasEncontradas("det[2] ncm")).toEqual(["NCM:22021000"]);
  });

  it("busca vazia devolve tudo e busca sem resultado devolve lista vazia", () => {
    const todasAsLinhas = filtrarLinhas(linhas, "");
    expect(todasAsLinhas).toHaveLength(linhas.length);
    expect(filtrarLinhas(linhas, "zzzzzz")).toEqual([]);
  });

  it("normalizarBusca e o destaque dos trechos encontrados (ignorando acento)", () => {
    const termoDigitado = "  AÇAÍ ";
    expect(normalizarBusca(termoDigitado)).toBe("acai");
    expect(trechosDestacados("Maria Açaí Grande", "acai")).toEqual([
      { texto: "Maria ", achou: false }, { texto: "Açaí", achou: true }, { texto: " Grande", achou: false },
    ]);
    const semTermo = trechosDestacados("X-Burger", "");
    expect(semTermo).toEqual([{ texto: "X-Burger", achou: false }]);
  });
});

describe("visualização e download do XML", () => {
  it("o XML indentado preserva as tags e os valores", () => {
    expect(xmlIndentado("<a><b>1</b><c/></a>")).toBe("<a>\n  <b>1</b>\n  <c/>\n</a>");
  });

  it("baixar cria o arquivo com o nome informado e libera a URL depois", () => {
    const clicar = vi.fn();
    const documentoFalso = { createElement: () => ({ click: clicar, remove() {}, set href(valor) { this._h = valor; } }), body: { appendChild() {} } };
    const urlFalsa = { createObjectURL: vi.fn(() => "blob:x"), revokeObjectURL: vi.fn() };
    vi.useFakeTimers();
    baixarXml("<a/>", "n.xml", { doc: documentoFalso, url: urlFalsa });
    expect(clicar).toHaveBeenCalled();
    vi.advanceTimersByTime(1100);
    expect(urlFalsa.revokeObjectURL).toHaveBeenCalledWith("blob:x");
    vi.useRealTimers();
  });
});

describe("consumidor identificado no XML", async () => {
  const { consumidorDoXml, mascaraDocumentoFiscal } = await import("./xmlNota.js");

  it("lê o CPF do grupo <dest>", () => {
    const xml = "<infNFe><emit><CNPJ>44422195000133</CNPJ></emit><dest><CPF>52998224725</CPF><indIEDest>9</indIEDest></dest></infNFe>";
    expect(consumidorDoXml(xml)).toEqual({ tipo: "CPF", documento: "52998224725" });
  });

  it("lê o CNPJ do grupo <dest> sem confundir com o CNPJ do emitente", () => {
    const xml = "<emit><CNPJ>44422195000133</CNPJ></emit><dest><CNPJ>11222333000181</CNPJ><indIEDest>9</indIEDest></dest>";
    expect(consumidorDoXml(xml)).toEqual({ tipo: "CNPJ", documento: "11222333000181" });
  });

  it("sem <dest> o consumidor não é identificado (null), mesmo havendo CNPJ do emitente", () => {
    expect(consumidorDoXml("<infNFe><emit><CNPJ>44422195000133</CNPJ></emit></infNFe>")).toBeNull();
    expect(consumidorDoXml("")).toBeNull();
  });

  it("máscara de CPF e de CNPJ", () => {
    expect(mascaraDocumentoFiscal("52998224725")).toBe("529.982.247-25");
    expect(mascaraDocumentoFiscal("11222333000181")).toBe("11.222.333/0001-81");
    expect(mascaraDocumentoFiscal("ABC")).toBe("ABC");
  });
});

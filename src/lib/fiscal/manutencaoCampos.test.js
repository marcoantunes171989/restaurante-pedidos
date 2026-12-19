// Manutenção fiscal no navegador: quais campos da nota são editáveis, como as alterações são normalizadas e validadas.
import { it, describe, expect } from "vitest";
import { podeManutencao, celulasDaNota, diferencas, aplicarAlteracoes } from "./manutencaoCampos";

// ---------------------------------------------------------------- Nota de referência (NFC-e, CRT 1)
const NOTA = {
  chave: "33333333333333333333333333333333333333333333",
  ide: {
    cUF: "35", natOp: "Venda", mod: 65, serie: 1, nNF: 7,
    dhEmi: "2026-11-15T15:30:00Z", tpAmb: 2,
  },
  emit: {
    CNPJ: "12345678000195", xNome: "Burger Ltda", IE: "110042490114", CRT: "1",
    ender: { xLgr: "Rua A", nro: "1", xBairro: "Centro", xMun: "São Paulo", UF: "SP", CEP: "01001000" },
  },
  dest: {
    CPF: "11144477735", xNome: "Maria",
    ender: { xLgr: "Rua B", nro: "2", xBairro: "Bela", xMun: "São Paulo", UF: "SP", CEP: "01001000" },
  },
  itens: [{
    cProd: "10", xProd: "X-Burger", NCM: "21069090", CFOP: "5102", uCom: "UN", uTrib: "UN", qCom: 1, vUnCom: 30, vProd: 30,
    icms: { grupo: "ICMSSN102", orig: "0", CSOSN: "102" }, pis: { grupo: "PISNT", CST: "04" }, cofins: { grupo: "COFINSNT", CST: "04" },
  }],
  pag: { detPag: [{ tPag: "01", vPag: 30 }] },
  infAdic: { infCpl: "Obrigado" },
};

// Aplica as alterações à nota de referência e devolve { dados, aplicadas, erros }.
const aplicarNaNota = (alteracoes) => aplicarAlteracoes(NOTA, alteracoes);
// Atalho: aplica uma única alteração e junta as mensagens de erro em um texto.
const errosDe = (caminho, valor) => aplicarNaNota([{ caminho, valor }]).erros.join(" ");

describe("quais células da nota podem ser editadas", () => {
  const celulas = celulasDaNota(NOTA);
  const celulaDe = (caminho) => celulas.find((celula) => celula.caminho === caminho);

  it("identificação, CNPJ, quantidades, valores e chave são travados", () => {
    const caminhosTravados = ["chave", "ide.nNF", "ide.serie", "ide.mod", "ide.tpAmb", "emit.CNPJ", "emit.ender.UF", "itens.0.qCom", "itens.0.vProd", "itens.0.vUnCom", "pag.detPag.0.vPag"];
    for (const caminho of caminhosTravados) expect(celulaDe(caminho)?.editavel, caminho).toBe(false);
  });

  it("podem ser editados: descrição, NCM, CFOP, unidade, CSOSN, CST, endereço, destinatário, tPag e infCpl", () => {
    const caminhosEditaveis = [
      "itens.0.xProd", "itens.0.NCM", "itens.0.CFOP", "itens.0.uCom",
      "itens.0.icms.CSOSN", "itens.0.pis.CST",
      "emit.ender.xLgr", "emit.IE", "dest.CPF", "dest.xNome", "dest.ender.CEP", "pag.detPag.0.tPag", "infAdic.infCpl",
    ];
    for (const caminho of caminhosEditaveis) expect(celulaDe(caminho)?.editavel, caminho).toBe(true);
  });

  it("podeManutencao vale só para reservado, rejeitado ou erro, em nota normal e sem contingência", () => {
    const statusEditaveis = ["reservado", "rejeitado", "erro"];
    const statusBloqueados = ["autorizado", "enviado", "cancelado", "contingencia", "descartado"];
    const notaNormal = (status) => ({ status, tpEmis: 1 });
    expect(statusEditaveis.every((status) => podeManutencao(notaNormal(status)))).toBe(true);
    expect(statusBloqueados.some((status) => podeManutencao(notaNormal(status)))).toBe(false);
    expect(podeManutencao({ ...notaNormal("erro"), tpEmis: 9 })).toBe(false);
    expect(podeManutencao({ ...notaNormal("erro"), contingenciaNumero: 3 })).toBe(false);
  });
});

describe("aplicação das alterações", () => {
  it("normaliza o valor (CEP com traço, aspas tipográficas) e guarda o de/para", () => {
    const resultado = aplicarNaNota([
      { caminho: "itens.0.NCM", valor: "2106.90.10" },
      { caminho: "emit.ender.CEP", valor: "01310-100" },
      { caminho: "itens.0.xProd", valor: "X-Burger “Duplo”" },
    ]);
    expect(resultado.erros).toEqual([]);
    expect(resultado.dados.itens[0]).toMatchObject({ xProd: 'X-Burger "Duplo"', NCM: "21069010" });
    expect(resultado.dados.emit.ender.CEP).toBe("01310100");
    expect(resultado.aplicadas.map((alteracao) => [alteracao.rotulo, alteracao.de, alteracao.para])).toEqual([
      ["Item 1 › NCM", "21069090", "21069010"],
      ["Endereço › CEP", "01001000", "01310100"],
      ["Item 1 › Descrição", "X-Burger", 'X-Burger "Duplo"'],
    ]);
  });

  it("não altera o objeto original e ignora valor igual ao atual", () => {
    const resultado = aplicarNaNota([{ caminho: "itens.0.NCM", valor: "21069090" }]);
    expect(resultado.aplicadas).toEqual([]);
    expect(NOTA.itens[0].NCM).toBe("21069090");
  });

  it("campos travados e desconhecidos geram erro", () => {
    const resultado = aplicarNaNota([{ caminho: "itens.0.vProd", valor: "1" }, { caminho: "xyz", valor: "1" }]);
    expect(resultado.erros).toHaveLength(2);
    expect(resultado.dados.itens[0].vProd).toBe(30);
  });

  it("validações específicas de cada campo", () => {
    expect(errosDe("itens.0.NCM", "12")).toMatch(/8 números/);
    expect(errosDe("itens.0.CFOP", "6102")).toMatch(/NFC-e só aceita/);
    expect(errosDe("itens.0.icms.orig", "9")).toMatch(/0 a 8/);
    expect(errosDe("itens.0.CEST", "123")).toMatch(/7 números/);
    expect(errosDe("dest.CPF", "11144477736")).toMatch(/inválido/i);
    expect(errosDe("pag.detPag.0.tPag", "1")).toMatch(/2 números/);
    expect(errosDe("emit.IE", "abc")).toMatch(/IE/);
  });

  it("CSOSN 102 → 500 reagrupa o ICMS, 900 é recusado e o CST do PIS só troca dentro do mesmo grupo", () => {
    expect(aplicarNaNota([{ caminho: "itens.0.icms.CSOSN", valor: "500" }]).dados.itens[0].icms).toEqual({ grupo: "ICMSSN500", orig: "0", CSOSN: "500" });
    expect(aplicarNaNota([{ caminho: "itens.0.icms.CSOSN", valor: "900" }]).erros).toHaveLength(1);
    expect(aplicarNaNota([{ caminho: "itens.0.pis.CST", valor: "06" }]).dados.itens[0].pis).toEqual({ grupo: "PISNT", CST: "06" });
    expect(aplicarNaNota([{ caminho: "itens.0.pis.CST", valor: "49" }]).erros[0]).toMatch(/mesmo grupo/);
  });

  it("MEI na NFC-e não pode escolher CSOSN 500 nem CFOP diferente de 5102", () => {
    const notaMei = { ...NOTA, emit: { ...NOTA.emit, CRT: "4" } };
    expect(aplicarAlteracoes(notaMei, [{ caminho: "itens.0.icms.CSOSN", valor: "500" }]).erros).toHaveLength(1);
    expect(aplicarAlteracoes(notaMei, [{ caminho: "itens.0.icms.CSOSN", valor: "300" }]).erros).toEqual([]);
    expect(aplicarAlteracoes(notaMei, [{ caminho: "itens.0.CFOP", valor: "5405" }]).erros[0]).toMatch(/5102/);
    expect(celulasDaNota(notaMei).find((celula) => celula.caminho === "itens.0.icms.CSOSN").opcoes).toEqual(["102", "300"]);
  });

  it("a unidade tributável acompanha a comercial quando eram iguais", () => {
    expect(aplicarNaNota([{ caminho: "itens.0.uCom", valor: "kg" }]).dados.itens[0]).toMatchObject({ uCom: "KG", uTrib: "KG" });
  });

  it("um campo opcional pode ser deixado em branco", () => {
    expect(aplicarNaNota([{ caminho: "infAdic.infCpl", valor: "" }]).dados.infAdic.infCpl).toBeUndefined();
  });

  it("diferencas lista apenas o que mudou", () => {
    const resultado = aplicarNaNota([{ caminho: "itens.0.NCM", valor: "21069010" }]);
    expect(diferencas(NOTA, resultado.dados)).toEqual([{ caminho: "itens.0.NCM", rotulo: "Item 1 › NCM", de: "21069090", para: "21069010" }]);
  });
});

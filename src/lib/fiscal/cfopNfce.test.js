// CFOP × CST/CSOSN na NFC-e (rejeições 382 e 386): regra, conferência antes da emissão e manutenção da nota.
import { describe, it, expect } from "vitest";
import { problemaCfopNfce } from "./cfopNfce.js";
import { problemasDosItens } from "./validacaoPreEmissao.js";
import { aplicarAlteracoes } from "./manutencaoCampos.js";

const ok = (codigo, cfop, uf = "SP") => problemaCfopNfce({ codigo, cfop, uf }) === "";

describe("problemaCfopNfce", () => {
  it("tabela completa do Simples e do regime normal", () => {
    for (const c of ["102", "103", "300", "400", "900", "00", "20", "40", "41", "90"]) {
      for (const f of ["5101", "5102", "5103", "5104", "5115", "5910"]) expect(ok(c, f), `${c} ${f}`).toBe(true);
      for (const f of ["5405", "5656", "5667"]) expect(ok(c, f), `${c} ${f}`).toBe(false);
    }
    for (const c of ["500", "60"]) {
      for (const f of ["5405", "5656", "5667", "5910"]) expect(ok(c, f), `${c} ${f}`).toBe(true);
      for (const f of ["5101", "5102"]) expect(ok(c, f), `${c} ${f}`).toBe(false);
    }
  });
  it("exceções por estado e código que a regra não confere", () => {
    expect([ok("900", "5949", "SP"), ok("900", "5949", "MG"), ok("102", "5949", "SP")]).toEqual([true, false, false]);
    expect([ok("900", "5405", "CE"), ok("90", "5949", "RS")]).toEqual([true, true]);
    expect([ok("", "5405"), ok("101", "5405"), ok("102", "")]).toEqual([true, true, true]);
  });
  it("a mensagem diz os dois caminhos e a rejeição", () => {
    expect(problemaCfopNfce({ codigo: "102", cfop: "5405" })).toMatch(/5102.*CSOSN 500.*386/);
    expect(problemaCfopNfce({ codigo: "500", cfop: "5102" })).toMatch(/5405.*386/);
    expect(problemaCfopNfce({ codigo: "00", cfop: "5405" })).toMatch(/CST 60.*382/);
  });
});

describe("antes da emissão", () => {
  const ver = (csosn, cfop, c = {}) => problemasDosItens([{ nome: "Lata", quantidade: 1, valorBruto: 7, fiscal: { ncm: "22021000", cest: "0300700", cfop, csosn, cstPis: "49", cstCofins: "49" } }], { crt: "1", modelo: 65, uf: "SP", ...c }).map((p) => p.codigo);
  it("Simples na NFC-e: barra a combinação errada e libera a certa", () => {
    expect(ver("102", "5405")).toEqual(["CFOP_CSOSN"]);
    expect(ver("500", "5102")).toEqual(["CFOP_CSOSN"]);
    expect(ver("102", "5102")).toEqual([]);
    expect(ver("500", "5405")).toEqual([]);
  });
  it("CSOSN 101 (crédito do Simples): barrado na NFC-e, aceito na NF-e", () => {
    expect(ver("101", "5102")).toEqual(["CSOSN_NFCE"]);
    expect(ver("101", "5102", { modelo: 55 })).toEqual([]);
    expect(ver("101", "5102", { crt: "4" })).toEqual(["CSOSN_MEI"]);
  });
  it("NF-e não muda e o MEI recebe só o aviso da regra dele", () => {
    expect(ver("102", "5405", { modelo: 55 })).toEqual([]);
    expect(ver("102", "5405", { crt: "4" })).toEqual(["CFOP_MEI"]);
  });
  it("a gorjeta em item próprio (CSOSN 900 e CFOP 5949) continua passando", () => {
    expect(problemasDosItens([{ nome: "GORJETA", gorjeta: true, quantidade: 1, valorBruto: 7, fiscal: {} }], { crt: "1", modelo: 65, uf: "SP" })).toEqual([]);
  });
});

describe("manutenção da nota", () => {
  const nota = (mod, CSOSN = "102", CFOP = "5405") => ({ ide: { mod }, emit: { CRT: "1", ender: { UF: "SP" } }, itens: [{ xProd: "Lata", NCM: "22021000", CFOP, uCom: "UN", icms: { grupo: "ICMSSN102", orig: "0", CSOSN }, pis: { grupo: "PISOutr", CST: "49" }, cofins: { grupo: "COFINSOutr", CST: "49" } }], pag: { detPag: [] } });
  const mudar = (n, ...pares) => aplicarAlteracoes(n, pares.map(([caminho, valor]) => ({ caminho: `itens.0.${caminho}`, valor })));
  it("corrige trocando um dos dois, ou os dois juntos", () => {
    expect(mudar(nota(65), ["icms.CSOSN", "500"]).erros).toEqual([]);
    expect(mudar(nota(65), ["CFOP", "5102"]).erros).toEqual([]);
    expect(mudar(nota(65, "102", "5102"), ["CFOP", "5405"], ["icms.CSOSN", "500"]).erros).toEqual([]);
  });
  it("recusa criar a combinação errada e mostra o erro no campo", () => {
    const r = mudar(nota(65, "102", "5102"), ["CFOP", "5405"]);
    expect(r.erros).toHaveLength(1);
    expect(r.errosPorCaminho["itens.0.CFOP"]).toMatch(/^CFOP 5405 não combina/);
    expect(mudar(nota(55, "102", "5102"), ["CFOP", "5405"]).erros).toEqual([]);
  });
  it("mudar outro campo não é impedido", () => expect(mudar(nota(65), ["NCM", "22021010"]).erros).toEqual([]));
});

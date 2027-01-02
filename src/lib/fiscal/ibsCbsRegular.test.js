import { describe, it, expect } from "vitest";
import { aliquotasIbsCbs, itemComIbsCbsRegular, regraDoCClassTrib, separarTributos } from "./ibsCbsRegular.js";

const MARCO = "2027-03-02T15:00:00-03:00", JANEIRO = "2027-01-15T15:00:00-03:00";
const ITEM = { vProd: 45, qCom: 1, vUnCom: 45, icms: { vICMS: 5.4 }, pis: { grupo: "PISAliq", v: 0.29 }, cofins: { grupo: "COFINSAliq", v: 1.35 } };
const PRATO = { cst: "200", cClassTrib: "200047", cAtivSN: "01" }, LATA = { cst: "000", cClassTrib: "000001", cAtivSN: "01" };
const c = (v) => Math.round(v * 100);

describe("alíquotas oficiais por data de emissão", () => {
  it("2026, 2027 em teste, 2027 em cobrança e ano sem alíquota publicada", () => {
    expect(aliquotasIbsCbs("2026-12-31T23:59:00-03:00")).toEqual({ ibsUF: 0.1, ibsMun: 0, cbs: 0.9, cobranca: false });
    expect(aliquotasIbsCbs("2027-02-28T23:59:59-03:00")).toEqual({ ibsUF: 0.05, ibsMun: 0.05, cbs: 10.4, cobranca: false });
    expect(aliquotasIbsCbs("2027-03-01T00:00:00-03:00").cobranca).toBe(true);
    expect(aliquotasIbsCbs("2028-01-01T00:00:00-03:00")).toBeNull();
  });
});

describe("tabela de classificação", () => {
  it("redução do código; imunidade sem valores; desconhecido ou com grupo especial não é atendido", () => {
    expect(regraDoCClassTrib("000001")).toEqual({ reducao: 0, comValores: true });
    expect(regraDoCClassTrib("200047")).toEqual({ reducao: 40, comValores: true });
    expect(regraDoCClassTrib("410019")).toEqual({ reducao: 0, comValores: false });
    for (const x of ["200022", "620001", "999999", ""]) expect(regraDoCClassTrib(x)).toBeNull();
  });
});

describe("separarTributos: tira os tributos de dentro do preço", () => {
  it.each([["prato", [0.03, 0.03, 6.24]], ["lata", [0.05, 0.05, 10.4]], ["excesso de sublimite", [0.05, 0.05, 0]], ["redução total", [0, 0, 0]]])(
    "%s: de R$ 0,01 a R$ 300,00 fecha no centavo, com cada tributo dentro da tolerância de R$ 0,01", (_n, aliq) => {
      for (let v = 1; v <= 30000; v++) {
        const { base, tributos } = separarTributos(v, aliq);
        if (base + tributos.reduce((s, x) => s + x, 0) !== v) throw new Error(`não fecha em ${v}`);
        tributos.forEach((x, i) => { if (Math.abs(x - base * aliq[i] / 100) > 1.0001) throw new Error(`fora da tolerância em ${v}`); });
      }
    });
});

describe("regime normal (CRT 3)", () => {
  it("a partir de 01/03/2027: tributos por fora do vProd, dentro do preço cobrado, sem PIS e COFINS", () => {
    const r = itemComIbsCbsRegular(ITEM, { crt: "3", classificacao: PRATO, aliquotas: aliquotasIbsCbs(MARCO) });
    expect(r.pis).toBeNull();
    expect(r.cofins).toBeNull();
    // 45,00 − ICMS 5,40 = 39,60; ÷ 1,063 = 37,25; CBS 6,24% = 2,32 e IBS 0,03% = 0,01 cada
    expect(r.ibscbs).toMatchObject({ vBC: 37.25, pCBS: 10.4, pRedAliq: 40, pEfetCBS: 6.24, pEfetIBSUF: 0.03, vIBSUF: 0.01, vIBSMun: 0.01 });
    expect(r.ibscbs.sn).toBeUndefined();
    expect(c(r.vProd) + c(r.ibscbs.porFora)).toBe(4500);
    expect(c(r.ibscbs.porFora)).toBe(c(r.ibscbs.vIBSUF) + c(r.ibscbs.vIBSMun) + c(r.ibscbs.vCBS));
    expect(c(r.ibscbs.vBC) + 540).toBe(c(r.vProd));
    expect(r).not.toHaveProperty("cAtivSN");
  });
  it("em janeiro e fevereiro de 2027 é só destaque: o valor do item não muda, e a base tira ICMS, PIS e COFINS", () => {
    const r = itemComIbsCbsRegular(ITEM, { crt: "3", classificacao: LATA, aliquotas: aliquotasIbsCbs(JANEIRO) });
    expect(r).toMatchObject({ vProd: 45, vUnCom: 45, pis: ITEM.pis });
    expect(r.ibscbs).toMatchObject({ vBC: 37.96, vIBSUF: 0.02, vIBSMun: 0.02, vCBS: 3.95, porFora: 0 });
    expect(r.ibscbs.pRedAliq).toBeUndefined();
  });
  it("desconto e taxa de serviço ficam como foram cobrados", () => {
    const r = itemComIbsCbsRegular({ ...ITEM, vDesc: 5, vOutro: 4 }, { crt: "3", classificacao: LATA, aliquotas: aliquotasIbsCbs(MARCO) });
    expect(r).toMatchObject({ vDesc: 5, vOutro: 4, vCobrado: 44 });
    expect(c(r.vProd) - 500 + 400 + c(r.ibscbs.porFora)).toBe(4400);
  });
  it("imunidade e não incidência: só CST e cClassTrib, sem valores", () => {
    const r = itemComIbsCbsRegular(ITEM, { crt: "3", classificacao: { cst: "410", cClassTrib: "410019" }, aliquotas: aliquotasIbsCbs(MARCO) });
    expect(r.ibscbs).toEqual({ CST: "410", cClassTrib: "410019", porFora: 0 });
    expect(r.vProd).toBe(45);
  });
});

describe("Simples com excesso de sublimite (CRT 2)", () => {
  it("IBS calculado por fora, CBS com alíquota zero e a CBS do Simples à parte, sobre o valor cobrado", () => {
    const r = itemComIbsCbsRegular(ITEM, { crt: "2", classificacao: LATA, aliquotas: aliquotasIbsCbs(MARCO), pCBSSN: 0.9 });
    expect(r.ibscbs).toMatchObject({ pCBS: 0, vCBS: 0, pIBSUF: 0.05, vIBSUF: 0.02, vIBSMun: 0.02, porFora: 0.04, sn: { pCBSSN: 0.9, vCBSSN: 0.41 } });
    expect(r.ibscbs.sn).not.toHaveProperty("vIBSSN");
    expect(r.cAtivSN).toBe("01");
    expect(r.vProd).toBe(44.96);
  });
});

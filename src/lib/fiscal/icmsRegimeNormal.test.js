// ICMS por CST (regime normal e excesso de sublimite): o que passa, o que é barrado e o grupo que vai para a nota.
import { describe, it, expect } from "vitest";
import { CST_ICMS_ATENDIDOS, icmsDoRegimeNormal, problemasDoIcmsNormal } from "./icmsRegimeNormal.js";
import { problemasDosItens } from "./validacaoPreEmissao.js";
import { resolverFiscalProduto } from "../fiscalService.js";

const codigos = (f, c = {}) => problemasDoIcmsNormal({ cfop: f.cstIcms === "60" ? "5405" : "5102", ...f }, { modelo: 65, uf: "SP", ...c }).map((p) => p.codigo);
const grupo = (f, extra = {}) => icmsDoRegimeNormal(f, { valor: 100, orig: "0", uf: "SP", dia: "2027-01-15", ...extra });

describe("problemasDoIcmsNormal", () => {
  it("aceita cada CST preenchido corretamente em SP", () => {
    expect(codigos({ cstIcms: "00", icmsAliquota: 18 })).toEqual([]);
    expect(codigos({ cstIcms: "20", icmsAliquota: 18, icmsReducao: 33.33, beneficioCbenef: "SP020030" })).toEqual([]);
    for (const cstIcms of ["40", "41"]) expect(codigos({ cstIcms, beneficioCbenef: "sp010190 " })).toEqual([]);
    expect(codigos({ cstIcms: "60" })).toEqual([]);
    expect(codigos({ cstIcms: "90", beneficioCbenef: "SP040100" })).toEqual([]);
    expect(codigos({ cstIcms: "90", icmsAliquota: 12 })).toEqual([]);
  });

  it("barra o que o sistema não emite, com o caminho certo para a ST", () => {
    for (const cstIcms of ["10", "30", "50", "51", "70", "", "99"]) expect(codigos({ cstIcms })).toEqual(["ICMS_NAO_SUPORTADO"]);
    expect(problemasDoIcmsNormal({ cstIcms: "10" })[0].msg).toContain("CST 60");
    expect(codigos({ cstIcms: "90", icmsSt: true })).toContain("ICMS_NAO_SUPORTADO");
    expect(CST_ICMS_ATENDIDOS).toHaveLength(6);
  });

  it("cBenef: obrigatório em SP nos CST 20, 40 e 41, no formato do estado; outro estado não exige aqui", () => {
    const f20 = { cstIcms: "20", icmsAliquota: 18, icmsReducao: 10 };
    for (const f of [f20, { cstIcms: "40" }, { cstIcms: "41" }]) {
      expect(codigos(f)).toEqual(["CBENEF_FALTA"]);
      expect(codigos({ ...f, beneficioCbenef: "123456" })).toEqual(["CBENEF"]);
      expect(codigos({ ...f, beneficioCbenef: "SEM CBENEF" })).toEqual(["CBENEF"]); // desativado em SP
      expect(codigos(f, { uf: "MG" })).toEqual([]);
      expect(codigos(f, { uf: "" })).toEqual([]);
    }
    expect(codigos({ cstIcms: "40", beneficioCbenef: "PR800001" }, { uf: "PR" })).toEqual([]);
  });

  it("CFOP × CST na NFC-e (rejeição 382); na NF-e não se aplica", () => {
    expect(codigos({ cstIcms: "60", cfop: "5102" })).toEqual(["CFOP_CST"]);
    expect(codigos({ cstIcms: "00", icmsAliquota: 18, cfop: "5405" })).toEqual(["CFOP_CST"]);
    expect(codigos({ cstIcms: "90", cfop: "5405" }, { uf: "CE" })).toEqual([]);
    expect(codigos({ cstIcms: "00", icmsAliquota: 18, cfop: "5405" }, { modelo: 55 })).toEqual([]);
  });

  it("CST 20 exige alíquota e redução; CST 60 na NF-e exige CEST; GO e RJ exigem a desoneração", () => {
    expect(codigos({ cstIcms: "20", beneficioCbenef: "SP020030" })).toEqual(["ICMS_ALIQUOTA", "ICMS_REDUCAO"]);
    expect(codigos({ cstIcms: "60" }, { modelo: 55 })).toEqual(["CEST_FALTA"]);
    expect(codigos({ cstIcms: "60", cest: "0300700" }, { modelo: 55 })).toEqual([]);
    for (const uf of ["GO", "RJ"]) expect(codigos({ cstIcms: "40" }, { uf })).toEqual(["ICMS_DESONERADO"]);
  });

  it("regime especial de alimentação de SP: não deixa destacar o ICMS", () => {
    expect(codigos({ cstIcms: "90", beneficioCbenef: "SP040100", icmsAliquota: 4 })).toEqual(["ICMS_REGIME_SP"]);
  });
});

describe("icmsDoRegimeNormal", () => {
  it("monta cada grupo com a conta certa", () => {
    expect(grupo({ cstIcms: "00", icmsAliquota: 18 }).icms).toEqual({ grupo: "ICMS00", orig: "0", CST: "00", modBC: "3", vBC: 100, pICMS: 18, vICMS: 18 });
    expect(grupo({ cstIcms: "20", icmsAliquota: 18, icmsReducao: 33.33, beneficioCbenef: "SP020030" })).toMatchObject({ cBenef: "SP020030", icms: { grupo: "ICMS20", pRedBC: 33.33, vBC: 66.67, vICMS: 12 } });
    expect(grupo({ cstIcms: "41", beneficioCbenef: "SP030010", icmsAliquota: 18 })).toMatchObject({ icms: { grupo: "ICMS40", orig: "0", CST: "41" } });
    expect(grupo({ cstIcms: "41", icmsAliquota: 18 }).icms).not.toHaveProperty("vICMS");
    expect(grupo({ cstIcms: "60", icmsAliquota: 18 }).icms).toEqual({ grupo: "ICMS60", orig: "0", CST: "60" });
    expect(grupo({ cstIcms: "90", icmsAliquota: 12 }).icms).toMatchObject({ grupo: "ICMS90", vBC: 100, vICMS: 12 });
  });

  it("cBenef em CST sem benefício fica fora da nota (rejeição 928) e avisa", () => {
    const r = grupo({ cstIcms: "60", beneficioCbenef: "SP040100" });
    expect(r).not.toHaveProperty("cBenef");
    expect(r.avisos.join(" ")).toContain("928");
  });

  it("regime de alimentação: sem destaque, com a expressão obrigatória e aviso depois da última vigência conhecida", () => {
    const f = { cstIcms: "90", beneficioCbenef: "SP040100" };
    expect(grupo(f)).toMatchObject({ cBenef: "SP040100", icms: { grupo: "ICMS90", orig: "0", CST: "90" } });
    expect(grupo(f).icms).not.toHaveProperty("vICMS");
    expect(grupo(f).complemento).toContain("DECRETO 51.597/2007");
    expect(grupo(f).avisos.join(" ")).toContain("31/12/2026");
    expect(grupo(f, { dia: "2026-12-31" }).avisos).toEqual([]);
  });
});

describe("integração com o cadastro", () => {
  it("o estado da loja chega à conferência dos itens, e o Simples não muda", () => {
    const fiscal = { ncm: "21069090", cfop: "5102", cstIcms: "40", csosn: "102", cstPis: "07", cstCofins: "07" };
    const ver = (c) => problemasDosItens([{ nome: "X", quantidade: 1, valorBruto: 1, fiscal }], { modelo: 65, ...c }).map((p) => p.codigo);
    expect(ver({ crt: "3", uf: "SP" })).toEqual(["CBENEF_FALTA"]);
    expect(ver({ crt: "2", uf: "SP" })).toEqual(["CBENEF_FALTA"]);
    expect(ver({ crt: "1", uf: "SP" })).toEqual([]);
  });

  it("cBenef: vale o da regra da loja; sem ele, completa com o do produto", () => {
    const ver = (beneficioCbenef) => resolverFiscalProduto({ lojaFiscalRegraId: 1, fiscal: { cBenef: "SP010190" } }, { lojaFiscalRegras: [{ id: 1, cstIcms: "40", beneficioCbenef }] }).beneficioCbenef;
    expect(ver("SP040100")).toBe("SP040100");
    expect(ver("")).toBe("SP010190");
  });
});

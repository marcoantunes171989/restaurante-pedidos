import { describe, it, expect } from "vitest";
import { resumoFiscalProduto, mudancasDoHistorico } from "./resumoFiscalProduto.js";

const REGRA = { id: 1, regraNome: "Lanches", cfopCodigo: "5102", csosn: "102", cstPis: "49", cstCofins: "49" };
const ctx = (extra = {}) => ({ lojaFiscalRegras: [{ ...REGRA, ...extra }] });
const produto = (fiscal = {}) => ({ id: 5, name: "X-Salada", lojaFiscalRegraId: 1, fiscal });
const origens = (r) => Object.fromEntries(r.linhas.map((l) => [l.campo, l.origem]));

describe("resumo fiscal do produto", () => {
  it("pronto: mostra cada dado e de onde veio", () => {
    const r = resumoFiscalProduto(produto({ ncm: "2106.90.90" }), ctx(), "4");
    expect(r).toMatchObject({ pronto: true, problemas: [], semUso: [] });
    expect(origens(r)).toEqual({ ncm: "Deste produto", cest: "", cfop: "Da regra da loja", icms: "Da regra da loja", pisCofins: "Da regra da loja" });
  });
  it("sem NCM: não está pronto e marca a linha que falta", () => {
    const r = resumoFiscalProduto(produto(), ctx(), "1");
    expect(r.pronto).toBe(false);
    expect(r.problemas).toHaveLength(1);
    expect(r.linhas.filter((l) => l.falta).map((l) => l.campo)).toEqual(["ncm"]);
  });
  it("sem parâmetro e sem dados: pede o parâmetro", () => expect(resumoFiscalProduto({ name: "Novo", fiscal: {} }, ctx(), "1")).toMatchObject({ pronto: false, semRegra: true }));
  it("regra que não vale para o MEI aparece como problema", () => {
    const r = resumoFiscalProduto(produto({ ncm: "2106.90.90" }), ctx({ cfopCodigo: "5101" }), "4");
    expect(r.pronto).toBe(false);
    expect(r.problemas.join()).toContain("5102");
  });
  it("NCM do produto diferente do da regra: vai para a nota e aparece como deste produto", () => {
    const r = resumoFiscalProduto(produto({ ncm: "2202.10.00" }), ctx({ ncmCodigo: "2106.90.90" }), "1");
    expect(r.linhas[0]).toMatchObject({ valor: "2202.10.00", origem: "Deste produto" });
    expect(r.semUso).toEqual([]);
  });
  it("com a prioridade do produto desligada, avisa que o NCM dele não está em uso", () => {
    const r = resumoFiscalProduto(produto({ ncm: "2202.10.00" }), { ...ctx({ ncmCodigo: "2106.90.90" }), prioridadeDoProduto: false }, "1");
    expect(r.semUso).toEqual([{ campo: "NCM", doProduto: "2202.10.00", naNota: "2106.90.90" }]);
  });
});

describe("histórico em linguagem simples", () => {
  it("compara campo a campo e traduz os vínculos", () => {
    const r = mudancasDoHistorico({
      antes: { fiscal: { ncm: "2106.90.10", origem: "0 - Nacional" }, loja_fiscal_regra_id: null },
      depois: { fiscal: { ncm: "2106.90.90", origem: "0 - Nacional" }, loja_fiscal_regra_id: 1 },
    }, () => "Lanches");
    expect(r).toEqual([{ rotulo: "NCM", de: "2106.90.10", para: "2106.90.90" }, { rotulo: "Parâmetro fiscal", de: "vazio", para: "Lanches" }]);
  });
});

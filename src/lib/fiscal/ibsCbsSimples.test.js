import { describe, it, expect } from "vitest";
import { aplicaIbsCbsSn, pendenciasIbsCbsSn, normalizarIbsCbsSn, itemComIbsCbsSn, classificacaoDoItem, aliquotaDesatualizada, aliquota, INICIO_PADRAO } from "./ibsCbsSimples.js";
import { validarAntesDeEmitir } from "./validacaoPreEmissao.js";

// Códigos e alíquotas abaixo são valores de TESTE (formato), não regra fiscal.
const CFG = { ativo: true, inicio: "2027-03-01", cst: "000", cClassTrib: "000001", cAtivSN: "01", pIBSSN: "0,1000", pCBSSN: "0.9" };

describe("parâmetros do IBS/CBS do Simples", () => {
  it("padrão: desligado, início previsto e nada preenchido", () => {
    expect(normalizarIbsCbsSn(null)).toEqual({ ativo: false, inicio: INICIO_PADRAO, cst: "", cClassTrib: "", cAtivSN: "", pIBSSN: "", pCBSSN: "", mesAliquota: "" });
  });
  it("alíquota aceita vírgula e até 4 casas; recusa texto, negativo e acima de 100", () => {
    expect(aliquota("0,1234")).toBe(0.1234);
    expect(aliquota("0")).toBe(0);
    for (const v of ["", "abc", "-1", "101", "1.23456"]) expect(aliquota(v), v).toBeNull();
  });
  it("lista o que falta", () => {
    expect(pendenciasIbsCbsSn(CFG)).toEqual([]);
    expect(pendenciasIbsCbsSn({ ...CFG, cst: "1", cAtivSN: "07", pCBSSN: "" })).toHaveLength(3);
  });
  it("ligado: homologação já envia; no Simples (CRT 1 e 2), produção a partir da data (Brasília); no regime normal, sempre; MEI, nunca", () => {
    const em = (extra) => aplicaIbsCbsSn({ config: CFG, crt: "1", ambiente: "producao", data: "2027-03-01T03:00:00Z", ...extra });
    expect(em({})).toBe(true);
    expect(em({ data: "2027-03-01T02:59:59Z" })).toBe(false);
    expect(em({ ambiente: "homologacao", data: "2026-12-01T12:00:00Z" })).toBe(true);
    expect(em({ crt: "2" })).toBe(true);
    expect(em({ crt: "2", data: "2027-03-01T02:59:59Z" })).toBe(false);
    expect(em({ crt: "3", data: "2027-01-15T12:00:00Z" })).toBe(true);
    expect(em({ crt: "4" })).toBe(false);
    expect(em({ config: { ...CFG, ativo: false } })).toBe(false);
  });
  it("item: base = produto − desconto + outras; o par CST/cClassTrib do produto vale sobre o da loja", () => {
    const i = itemComIbsCbsSn({ vProd: 100, vDesc: 10, vOutro: 10 }, CFG, { cstIbsCbs: "200", cClassTrib: "200047", cAtivSN: "02" });
    expect(i.cAtivSN).toBe("02");
    expect(i.ibscbs).toEqual({ CST: "200", cClassTrib: "200047", sn: { pIBSSN: 0.1, vIBSSN: 0.1, pCBSSN: 0.9, vCBSSN: 0.9 } });
  });
  it("item: nunca mistura o CST do produto com o cClassTrib da loja (rejeição 1024)", () => {
    expect(classificacaoDoItem(CFG, {})).toEqual({ cst: "000", cClassTrib: "000001", cAtivSN: "01", problema: null });
    expect(classificacaoDoItem(CFG, { cClassTrib: "200047" })).toMatchObject({ cst: "200", cClassTrib: "200047", problema: null });
    expect(classificacaoDoItem(CFG, { cstIbsCbs: "000" }).problema).toBeNull();
    expect(classificacaoDoItem(CFG, { cstIbsCbs: "200" }).problema).toMatch(/falta o cClassTrib/);
    expect(classificacaoDoItem(CFG, { cstIbsCbs: "200", cClassTrib: "000001" }).problema).toMatch(/não combina/);
    expect(classificacaoDoItem(CFG, { cClassTrib: "620001" }).problema).toMatch(/monofásico/);
    expect(pendenciasIbsCbsSn({ ...CFG, cst: "200" })).toEqual(["cClassTrib que comece com os 3 números do CST"]);
  });
  it("produto com par inválido barra a nota antes de reservar número; desligado não interfere", () => {
    const base = { emitente: { crt: "1" }, venda: { itens: [{ nome: "Suco", fiscal: { cstIbsCbs: "200" } }] }, ibsCbsSn: CFG, ambiente: "homologacao" };
    const p = validarAntesDeEmitir(base).problemas.find((x) => x.codigo === "IBSCBS_ITEM");
    expect(p.msg).toMatch(/^Suco: /);
    expect(validarAntesDeEmitir({ ...base, ibsCbsSn: { ...CFG, ativo: false } }).problemas.map((x) => x.codigo)).not.toContain("IBSCBS_ITEM");
  });
  it("alíquota de outro mês (horário de Brasília) ou sem mês está desatualizada", () => {
    const em = (mesAliquota, agora) => aliquotaDesatualizada({ ...CFG, mesAliquota }, agora);
    expect(em("2027-03", "2027-04-01T02:59:59Z")).toBe(false);
    expect(em("2027-03", "2027-04-01T03:00:00Z")).toBe(true);
    expect(em("", "2027-03-10T12:00:00Z")).toBe(true);
    expect(em("2027-13", "2027-03-10T12:00:00Z")).toBe(true);
  });
  it("ligado e incompleto: barra antes de reservar número; MEI não é afetado", () => {
    const base = { emitente: { crt: "1" }, venda: { itens: [] }, ibsCbsSn: { ...CFG, pCBSSN: "" }, ambiente: "homologacao" };
    expect(validarAntesDeEmitir(base).problemas.map((p) => p.codigo)).toContain("IBSCBS_SN");
    expect(validarAntesDeEmitir({ ...base, emitente: { crt: "4" } }).problemas.map((p) => p.codigo)).not.toContain("IBSCBS_SN");
  });
});

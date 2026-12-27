import { describe, it, expect } from "vitest";
import { segmentoDoLead, normalizarTelefone, cnpjValido, leadDeEstabelecimento, deduplicarLeads, telefonesCompartilhados } from "./captacaoFria";

// 11.222.333/0001-81 é um CNPJ de teste com DV válido
const CNPJ = "11222333000181";
const linha = (o = {}) => {
  const c = Array(30).fill("");
  Object.assign(c, { 0: CNPJ.slice(0, 8), 1: CNPJ.slice(8, 12), 2: CNPJ.slice(12), 3: "1", 4: "PIZZARIA DO ZE", 5: "02", 10: "20150310", 11: "5611201", 19: "SP", 20: "7107", 21: "18", 22: "996992216" });
  return Object.assign(c, o);
};

describe("segmentos", () => {
  it("usa o CNAE e refina pelo nome", () => {
    expect(segmentoDoLead("5611201", "Cantina Bella")).toBe("restaurante");
    expect(segmentoDoLead("5611201", "Pizzaria do Zé")).toBe("pizzaria");
    expect(segmentoDoLead("5611203", "Big Burger")).toBe("hamburgueria");
    expect(segmentoDoLead("4721102", "Pão Quente")).toBe("padaria");
    expect(segmentoDoLead("9999999", "x")).toBeNull();
  });
});

describe("telefone", () => {
  it("aceita celular e marca fixo", () => {
    expect(normalizarTelefone("18", "996992216")).toEqual({ telefone: "18996992216", tipo: "celular" });
    expect(normalizarTelefone("(18)", "3221-1234")).toEqual({ telefone: "1832211234", tipo: "fixo" });
  });
  it("rejeita lixo", () => {
    expect(normalizarTelefone("00", "996992216")).toBeNull();
    expect(normalizarTelefone("18", "999999999")).toBeNull();
    expect(normalizarTelefone("18", "8812345")).toBeNull(); // 7 dígitos
    expect(normalizarTelefone("", "")).toBeNull();
    expect(normalizarTelefone("18", "86992216")).toEqual({ telefone: "18986992216", tipo: "celular" }); // formato antigo da Receita: ganha o 9
    expect(normalizarTelefone("18", "11112222")).toBeNull(); // fora da faixa de celular e de fixo
  });
});

describe("cnpj", () => {
  it("valida dígitos", () => {
    expect(cnpjValido(CNPJ)).toBe(true);
    expect(cnpjValido("11222333000180")).toBe(false);
    expect(cnpjValido("12.ABC.345/01DE-35")).toBe(true); // exemplo oficial da Receita
    expect(cnpjValido("12.ABC.345/01DE-36")).toBe(false);
    expect(cnpjValido("00000000000000")).toBe(false);
  });
});

describe("leadDeEstabelecimento", () => {
  it("monta o lead de linha ativa", () => {
    const r = leadDeEstabelecimento(linha(), { ufs: ["SP"] });
    expect(r.lead).toMatchObject({ cnpj: CNPJ, nome_fantasia: "Pizzaria do Ze".replace("Ze", "Ze"), segmento: "pizzaria", uf: "SP", telefone: "18996992216", email: null });
  });
  it("descarta inativa, CNAE e UF fora, fixo, sem telefone, filial", () => {
    expect(leadDeEstabelecimento(linha({ 5: "08" })).descartado).toBe("situacao_nao_ativa");
    expect(leadDeEstabelecimento(linha({ 11: "4711301" })).descartado).toBe("cnae_fora");
    expect(leadDeEstabelecimento(linha(), { ufs: ["RJ"] }).descartado).toBe("uf_fora");
    expect(leadDeEstabelecimento(linha({ 22: "32211234" })).descartado).toBe("so_telefone_fixo");
    expect(leadDeEstabelecimento(linha({ 21: "", 22: "" })).descartado).toBe("sem_telefone");
    expect(leadDeEstabelecimento(linha({ 3: "2" }), { somenteMatriz: true }).descartado).toBe("filial");
    expect(leadDeEstabelecimento(linha({ 2: "99" })).descartado).toBe("cnpj_invalido");
  });
  it("sem nome fantasia: descarta, ou segue vazio quando o importador vai buscar a razão social", () => {
    expect(leadDeEstabelecimento(linha({ 4: "" })).descartado).toBe("sem_nome");
    expect(leadDeEstabelecimento(linha({ 4: "" }), { permitirSemNome: true }).lead.nome_fantasia).toBe("");
  });
  it("não leva o e-mail da base", () => {
    expect(leadDeEstabelecimento(linha({ 27: "dono@exemplo.com" })).lead.email).toBeNull();
  });
  it("exclui empresário individual por padrão", () => {
    expect(leadDeEstabelecimento(linha(), {}, { naturezaJuridica: "2135" }).descartado).toBe("empresario_individual");
    expect(leadDeEstabelecimento(linha(), { incluirEmpresarioIndividual: true }, { naturezaJuridica: "2135" }).lead).toBeTruthy();
  });
  it("prefere o 2º telefone se for o celular", () => {
    const r = leadDeEstabelecimento(linha({ 22: "32211234", 23: "18", 24: "991234567" }));
    expect(r.lead.telefone).toBe("18991234567");
  });
});

describe("deduplicação", () => {
  const L = (cnpj, telefone) => ({ cnpj, telefone });
  it("tira repetidos, bloqueados e já existentes", () => {
    const r = deduplicarLeads([L("1", "a"), L("2", "a"), L("1", "b"), L("3", "c"), L("4", "d")], { bloqueados: new Set(["c"]), existentes: new Set(["d"]) });
    expect(r.leads).toEqual([L("1", "a")]);
    expect(r.motivos).toMatchObject({ duplicado_telefone: 1, duplicado_cnpj: 1, bloqueado: 1, ja_existente: 1 });
  });
});

describe("telefone compartilhado", () => {
  it("marca número repetido em vários CNPJs (contador)", () => {
    const ls = [..."abcd"].map((c) => ({ cnpj: c, telefone: "18999990000" })).concat([{ cnpj: "z", telefone: "18999990001" }]);
    expect([...telefonesCompartilhados(ls)]).toEqual(["18999990000"]);
    expect(telefonesCompartilhados(ls, 5).size).toBe(0);
  });
});

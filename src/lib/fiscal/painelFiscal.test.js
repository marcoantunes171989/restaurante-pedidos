import { describe, it, expect } from "vitest";
import { indicadoresNotas, inicioDoDiaBr, dataBr, alertaIbpt, destinoDoPasso, destinoDoAlerta, statusGeral } from "./painelFiscal.js";

const AGORA = new Date("2026-11-19T15:00:00-03:00");
const n = (o) => ({ status: "autorizado", valorTotal: 10, tpEmis: 1, criadoEm: "2026-11-19T12:00:00-03:00", ...o });

describe("indicadoresNotas", () => {
  it("conta só as de hoje (fuso de São Paulo) e soma o valor das autorizadas", () => {
    const r = indicadoresNotas([n({}), n({ valorTotal: 5.5 }), n({ criadoEm: "2026-11-18T12:00:00-03:00" }), n({ status: "descartado" })], AGORA);
    expect(r.hoje).toBe(2);
    expect(r.autorizadasHoje).toBe(2);
    expect(r.valorHoje).toBeCloseTo(15.5);
  });
  it("rejeitada/erro dos últimos 7 dias contam como problema; antigas não", () => {
    const r = indicadoresNotas([n({ status: "rejeitado" }), n({ status: "erro" }), n({ status: "rejeitado", criadoEm: "2026-11-01T12:00:00-03:00" })], AGORA);
    expect(r.comProblema).toBe(2);
  });
  it("contingência pendente é contada à parte", () => {
    expect(indicadoresNotas([n({ status: "contingencia", tpEmis: 9 }), n({ status: "autorizado", tpEmis: 9 })], AGORA).emContingencia).toBe(1);
  });
  it("número não usado de venda que saiu em contingência não é problema", () => {
    expect(indicadoresNotas([n({ status: "erro", cStat: 217, contingenciaNumero: 58 }), n({ status: "erro", cStat: 217 })], AGORA).comProblema).toBe(1);
  });
  it("hoje conta só o ambiente em que a loja emite", () => {
    const notas = [n({ ambiente: "producao", valorTotal: 100 }), n({ ambiente: "homologacao", valorTotal: 7 })];
    expect(indicadoresNotas(notas, AGORA, "producao")).toMatchObject({ hoje: 1, valorHoje: 100 });
    expect(indicadoresNotas(notas, AGORA, "homologacao")).toMatchObject({ hoje: 1, valorHoje: 7 });
    expect(indicadoresNotas(notas, AGORA, "desligada").hoje).toBe(2);
  });
  it("começo do dia é o de São Paulo, não o de Londres", () => {
    expect(inicioDoDiaBr(new Date("2027-01-02T02:30:00Z")).toISOString()).toBe("2027-01-01T03:00:00.000Z");
  });
  it("lista vazia não quebra", () => {
    expect(indicadoresNotas([], AGORA)).toEqual({ hoje: 0, autorizadasHoje: 0, valorHoje: 0, comProblema: 0, emContingencia: 0 });
  });
});

describe("alertaIbpt", () => {
  const r = (vigenciaFim) => ({ ufLoja: "SP", tabelas: [{ uf: "SP", vigenciaFim }] });
  it("dataBr lê dd/mm/aaaa e recusa lixo", () => {
    expect(dataBr("30/09/2024").getFullYear()).toBe(2024);
    expect(dataBr("2024-09-30")).toBeNull();
    expect(dataBr("")).toBeNull();
  });
  it("vencida, vencendo, ausente e em dia", () => {
    expect(alertaIbpt(r("30/09/2024"), AGORA).id).toBe("ibpt-vencida");
    expect(alertaIbpt(r("30/11/2026"), AGORA).id).toBe("ibpt-vencendo");
    expect(alertaIbpt({ ufLoja: "SP", tabelas: [] }, AGORA).id).toBe("ibpt-ausente");
    expect(alertaIbpt(r("31/12/2026"), AGORA)).toBeNull();
  });
  it("sem resumo ou sem UF da loja: nenhum alerta", () => {
    expect(alertaIbpt(null, AGORA)).toBeNull();
    expect(alertaIbpt({ ufLoja: "", tabelas: [] }, AGORA)).toBeNull();
  });
});

describe("destinos", () => {
  it("passos do assistente levam à tela/aba certa", () => {
    expect(destinoDoPasso("empresa")).toEqual({ tela: "dados-fiscais-empresa", aba: null, foco: "empresa" });
    expect(destinoDoPasso("produtos")).toEqual({ tela: "config-fiscal", aba: "produtos:pendentes", foco: null });
    expect(destinoDoPasso("emissao-csc")).toEqual({ tela: "emissao-fiscal", aba: null, foco: "emissao-csc" });
    expect(destinoDoPasso("emissao-pag")).toEqual({ tela: "emissao-fiscal", aba: null, foco: "emissao-pag" });
    expect(destinoDoPasso("ligar")).toEqual({ tela: "emissao-fiscal", aba: null, foco: null });
  });
  it("alertas levam à tela Notas Emitidas, à Emissão ou ao IBPT (desconhecido cai em notas)", () => {
    expect(destinoDoAlerta("ibpt")).toEqual({ tela: "tributos-ibpt", aba: null });
    expect(destinoDoAlerta("emissao")).toEqual({ tela: "emissao-fiscal", aba: null });
    expect(destinoDoAlerta("notas")).toEqual({ tela: "notas-fiscais", aba: null });
    expect(destinoDoAlerta("notas", { destino: "notas", ids: ["a"], desde: "2026-12-01", texto: "t" })).toEqual({ tela: "notas-fiscais", aba: null, foco: { ids: ["a"], desde: "2026-12-01", texto: "t" } });
    expect(destinoDoAlerta("xyz")).toEqual({ tela: "notas-fiscais", aba: null });
  });
});

describe("statusGeral", () => {
  const base = { feitos: 5, total: 8, prontos: false, ligada: false };
  it("erro crítico tem prioridade", () => {
    expect(statusGeral({ ativacao: base, alertas: [{ nivel: "erro" }] }).tom).toBe("erro");
  });
  it("faltam passos, pronto sem ligar e ligada", () => {
    expect(statusGeral({ ativacao: base }).tom).toBe("alerta");
    expect(statusGeral({ ativacao: { ...base, feitos: 7, prontos: true } }).titulo).toMatch(/falta ligar/);
    expect(statusGeral({ ativacao: { ...base, feitos: 8, prontos: true, ligada: true } }).tom).toBe("ok");
  });
});

describe("alerta do IBPT com a loja conectada à API", () => {
  const vencida = { ufLoja: "SP", tabelas: [{ uf: "SP", vigenciaFim: "20/12/2026" }] };
  const hoje = new Date(2026, 11, 27);
  it("tudo coberto pela API: a tabela do estado vencida não gera alerta", () => {
    expect(alertaIbpt(vencida, hoje, { ligado: true, emUso: 2, faltando: [], erro: null })).toBeNull();
    expect(alertaIbpt(vencida, hoje, null).id).toBe("ibpt-vencida");
    expect(alertaIbpt(vencida, hoje, { ligado: true, emUso: 2, faltando: ["22021000"], erro: null }).id).toBe("ibpt-vencida");
  });
  it("integração em Sim sem token: avisa; em Não, vale a regra da tabela do estado", () => {
    const semToken = { ligado: false, integrar: true, temToken: false };
    expect(alertaIbpt(vencida, hoje, semToken).texto).toMatch(/vencida em 20\/12\/2026.*informe o token/);
    expect(alertaIbpt({ ufLoja: "SP", tabelas: [{ uf: "SP", vigenciaFim: "20/12/2027" }] }, hoje, semToken)).toMatchObject({ id: "ibpt-api" });
    expect(alertaIbpt(vencida, hoje, { ligado: false, integrar: false, temToken: true }).id).toBe("ibpt-vencida");
  });
  it("tabela automática do estado: em dia não alerta; vencida avisa que troca sozinha", () => {
    const auto = (x) => ({ ligado: false, integrar: true, temToken: false, automatica: { uf: "SP", versao: "26.2.E", vigenciaFim: "31/01/2027", vencida: false, faltando: [], ...x } });
    expect(alertaIbpt(vencida, hoje, auto())).toBeNull();
    expect(alertaIbpt(vencida, hoje, auto({ faltando: ["99999999"] })).texto).toContain("99999999");
    expect(alertaIbpt(vencida, hoje, auto({ vencida: true, vigenciaFim: "20/12/2026" })).texto).toContain("troca sozinho");
    expect(alertaIbpt(vencida, hoje, auto({ versao: null })).id).toBe("ibpt-vencida");
    expect(alertaIbpt(vencida, hoje, auto({ uf: null, versao: null }))).toBeNull();
  });
  it("token recusado: pede a troca", () => {
    expect(alertaIbpt(vencida, hoje, { ligado: true, emUso: 2, faltando: [], erro: "TOKEN_RECUSADO" }).texto).toContain("troque o token");
  });
});

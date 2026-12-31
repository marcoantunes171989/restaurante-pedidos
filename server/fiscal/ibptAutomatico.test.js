// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { atualizarEstado, consultarTabelaDoEstado, lerTabelaAutomatica } from "./ibptAutomatico.js";
import { processarIbpt } from "./ibptApi.js";
import { criarLeitorIbptDaLoja } from "./ibptTabela.js";

const L = (codigo, x = {}) => ({ codigo, ex: null, tipo: 0, descricao: "x", nacionalfederal: "13.45", importadosfederal: "15.45", estadual: "18.00", municipal: "0.00",
  vigenciainicio: "2026-11-17", vigenciafim: "2026-12-20", versao: "26.2.D", fonte: "IBPT/empresometro.com.br", uf: "SP", ...x });
const corpo = (...ncm) => ({ versao: "26.2.D", uf: "SP", total: ncm.length, ncm });
const META = { versao: "26.2.D", fonte: "IBPT/empresometro.com.br", vigenciaInicio: "2026-11-17", vigenciaFim: "2026-12-20" };

describe("tabela do estado por API", () => {
  it("só mercadoria sem exceção: serviço (tipo 2) e EX da TIPI ficam fora", () => {
    const t = lerTabelaAutomatica(corpo(L("22021000", { ex: "01", nacionalfederal: "99.00" }), L("22021000"), L("0101", { tipo: 2 })), "SP");
    expect(t).toEqual({ meta: META, ncm: { 22021000: { nf: 13.45, imp: 15.45, est: 18, mun: 0 } } });
  });
  it("recusa a tabela inteira se algo não fecha", () => {
    for (const x of [{ versao: "26.2.C" }, { nacionalfederal: "130.00" }, { estadual: null }, { uf: "RJ" }, { vigenciafim: "2027-01-31" }]) {
      expect(() => lerTabelaAutomatica(corpo(L("21069090"), L("22021000", x)), "SP"), JSON.stringify(x)).toThrow("FORMATO_INVALIDO");
    }
    expect(() => lerTabelaAutomatica(corpo(L("21069090")), "RJ")).toThrow("FORMATO_INVALIDO");
    expect(() => lerTabelaAutomatica({ uf: "SP", ncm: [] }, "SP")).toThrow("FORMATO_INVALIDO");
  });
  it("fora do ar: guarda o erro e mantém a tabela", async () => {
    await expect(consultarTabelaDoEstado("SP", { fetchFn: async () => ({ ok: false, status: 503 }) })).rejects.toMatchObject({ code: "INDISPONIVEL" });
    const gravarTabela = vi.fn(async () => ({ ok: false }));
    expect(await atualizarEstado("SP", { consultarTabela: async () => { throw new Error("rede"); }, gravarTabela })).toEqual({ erro: "INDISPONIVEL" });
    expect(gravarTabela).toHaveBeenCalledWith({ uf: "SP", meta: {}, ncm: {}, erro: "INDISPONIVEL" });
  });
});

describe("serviço sem token", () => {
  const deps = (x = {}) => ({ podeConfigurar: async () => true, paraAtualizar: async () => ({ ok: false, code: "SEM_TOKEN" }), lojasPendentes: async () => [],
    estadosPendentes: async () => ["SP", "RS"], situacaoDoEstado: vi.fn(async () => ({ uf: "SP", recente: false, versao: "26.2.E", vigenciaFim: "31/01/2027", vencida: false })),
    consultarTabela: vi.fn(async (uf) => { if (uf === "RS") throw new Error("rede"); return lerTabelaAutomatica(corpo(L("21069090")), uf); }), gravarTabela: vi.fn(async (g) => ({ ok: !g.erro })), ...x });
  it("Atualizar agora busca a tabela do estado da loja; conferida há pouco, não repete", async () => {
    const d = deps();
    expect((await processarIbpt({ acao: "ibpt_atualizar", lojaId: 9 }, d)).corpo).toEqual({ ok: true, automatica: true, uf: "SP", versao: "26.2.E", vigenciaFim: "31/01/2027", vencida: false });
    expect(d.gravarTabela.mock.calls[0][0]).toMatchObject({ uf: "SP", meta: META, erro: null });
    const r = deps({ situacaoDoEstado: async () => ({ uf: "SP", recente: true, versao: "26.2.E" }) });
    expect((await processarIbpt({ acao: "ibpt_atualizar", lojaId: 9 }, r)).corpo.ok).toBe(true);
    expect(r.consultarTabela).not.toHaveBeenCalled();
  });
  it("sem estado no cadastro, sem permissão, em Não e tabela recusada: não atualiza", async () => {
    expect((await processarIbpt({ acao: "ibpt_atualizar", lojaId: 9 }, deps({ situacaoDoEstado: async () => ({ uf: null }) }))).corpo.code).toBe("SEM_ESTADO");
    expect((await processarIbpt({ acao: "ibpt_atualizar", lojaId: 9 }, deps({ podeConfigurar: async () => false }))).status).toBe(403);
    const nao = deps({ paraAtualizar: async () => ({ ok: false, code: "INTEGRACAO_DESLIGADA" }) });
    expect((await processarIbpt({ acao: "ibpt_atualizar", lojaId: 9 }, nao)).corpo.code).toBe("INTEGRACAO_DESLIGADA");
    expect(nao.consultarTabela).not.toHaveBeenCalled();
    expect((await processarIbpt({ acao: "ibpt_atualizar", lojaId: 9 }, deps({ gravarTabela: async () => ({ ok: false, code: "DIFERENTE_DA_OFICIAL" }) }))).corpo.code).toBe("TABELA_RECUSADA");
  });
  it("rotina: um estado com problema não impede o outro", async () => {
    expect((await processarIbpt({ acao: "fiscal_ibpt_rotina" }, deps(), { agendado: true })).corpo).toMatchObject({ ok: true, estados: 2, estadosOk: 1 });
  });
});

describe("na nota", () => {
  const t = (versao, ...n) => ({ meta: { versao, vigenciaFim: "31/12/2099" }, ncm: Object.fromEntries(n.map((x) => [x, {}])) });
  const ler = (loja, auto, estado) => criarLeitorIbptDaLoja({ daLoja: async () => loja, automatica: async () => auto, daUf: async () => estado })("SP", { lojaId: 9, ncms: ["2106.90.90"] });
  it("token da loja, depois a automática, depois a importada", async () => {
    const [a, b, c] = [t("A", "21069090"), t("B", "21069090"), t("C", "21069090")];
    expect(await ler(a, b, c)).toBe(a);
    expect(await ler(null, b, c)).toBe(b);
    expect(await ler(t("A", "22021000"), b, c)).toBe(b);
    expect(await ler(null, null, c)).toBe(c);
    expect(await ler(null, t("B"), c)).toBe(c);
  });
  it("automática em tolerância (418): a importada válida passa na frente; vencida ou incompleta, não", async () => {
    const auto = t("B", "21069090"); auto.meta.toleradaAte = "31/12/2099";
    const valida = t("C", "21069090");
    const vencida = t("D", "21069090"); vencida.meta.vigenciaFim = "01/01/2020";
    expect(await ler(null, auto, valida)).toBe(valida);
    expect(await ler(null, auto, vencida)).toBe(auto);
    expect(await ler(null, auto, t("E"))).toBe(auto);
    expect(await ler(null, auto, null)).toBe(auto);
  });
});

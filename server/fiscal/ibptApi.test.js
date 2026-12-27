// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { consultarNcm, consultarVarios, dataIso, lerRespostaIbpt, processarIbpt } from "./ibptApi.js";
import { criarLeitorIbptDaLoja } from "./ibptTabela.js";

const RESPOSTA = { Codigo: "21069090", UF: "SP", EX: 0, Descricao: "Outras", Nacional: 13.45, Estadual: 18, Importado: 20.5, Municipal: 0, Tipo: "0",
  VigenciaInicio: "20/12/2026", VigenciaFim: "31/01/2027", Chave: "ABC123", Versao: "26.2.E", Fonte: "IBPT/empresometro.com.br" };
const LINHA = { ncm: "21069090", nf: 13.45, imp: 20.5, est: 18, mun: 0, versao: "26.2.E", chave: "ABC123", fonte: "IBPT/empresometro.com.br", vigenciaInicio: "2026-12-20", vigenciaFim: "2027-01-31" };
const TOKEN = "token-de-teste-123";
const resp = (status, corpo) => ({ status, ok: status >= 200 && status < 300, json: async () => corpo });
const cod = (c) => Object.assign(new Error(c), { code: c });

describe("resposta do IBPT", () => {
  it("vira a linha do banco, em objeto ou lista, com a data em qualquer formato", () => {
    expect(lerRespostaIbpt(RESPOSTA, "21069090")).toEqual(LINHA);
    expect(lerRespostaIbpt([RESPOSTA], "21069090")).toEqual(LINHA);
    expect(dataIso("2027-01-31T00:00:00")).toBe("2027-01-31");
    expect(dataIso("31/13/2027")).toBe("");
  });
  it("NCM que começa com zero volta sem o zero", () => expect(lerRespostaIbpt({ ...RESPOSTA, Codigo: "2091021" }, "02091021").ncm).toBe("02091021"));
  it("não aceita alíquota inventada: outro NCM, vazia, fora de 0 a 100 ou sem vigência", () => {
    for (const x of [{ Codigo: "22021000" }, { Versao: "" }, { Nacional: 130 }, { Estadual: null }, { VigenciaFim: "" }]) expect(lerRespostaIbpt({ ...RESPOSTA, ...x }, "21069090"), JSON.stringify(x)).toBeNull();
    expect(lerRespostaIbpt(null, "21069090")).toBeNull();
  });
});

describe("consulta", () => {
  const acesso = { token: TOKEN, documento: "11222333000181", uf: "SP", ncm: "21069090" };
  it("manda todos os campos que a API exige", async () => {
    const fetchFn = vi.fn(async () => resp(200, RESPOSTA));
    expect(await consultarNcm(acesso, { fetchFn })).toEqual(LINHA);
    const u = new URL(fetchFn.mock.calls[0][0]);
    expect(u.origin + u.pathname).toBe("https://apidoni.ibpt.org.br/api/v1/produtos");
    for (const c of ["token", "cnpj", "codigo", "uf", "ex", "descricao", "unidadeMedida", "valor", "gtin"]) expect(u.searchParams.get(c), c).toBeTruthy();
  });
  it("403 = token recusado; 404 = sem alíquota; queda = indisponível, sem o token na mensagem", async () => {
    await expect(consultarNcm(acesso, { fetchFn: async () => resp(403, {}) })).rejects.toMatchObject({ code: "TOKEN_RECUSADO" });
    expect(await consultarNcm(acesso, { fetchFn: async () => resp(404, {}) })).toBeNull();
    const e = await consultarNcm(acesso, { fetchFn: async () => { throw new Error(`falhou https://x?token=${TOKEN}`); } }).catch((x) => x);
    expect(e.code).toBe("INDISPONIVEL");
    expect(String(e.message) + String(e.stack)).not.toContain(TOKEN);
  });
  it("token recusado para na hora; API fora do ar não insiste NCM por NCM; o que veio é aproveitado", async () => {
    const muitos = Array.from({ length: 40 }, (_, i) => String(10000000 + i));
    const recusa = vi.fn(async () => { throw cod("TOKEN_RECUSADO"); });
    expect((await consultarVarios({}, muitos, { consultar: recusa })).erro).toBe("TOKEN_RECUSADO");
    expect(recusa).toHaveBeenCalledTimes(4);
    const fora = vi.fn(async () => { throw cod("INDISPONIVEL"); });
    expect((await consultarVarios({}, muitos, { consultar: fora })).erro).toBe("INDISPONIVEL");
    expect(fora).toHaveBeenCalledTimes(4);
    const parcial = await consultarVarios({}, muitos, { consultar: async ({ ncm }) => { if (ncm === "10000003") throw cod("INDISPONIVEL"); return { ncm }; } });
    expect(parcial).toMatchObject({ erro: "INDISPONIVEL" });
    expect(parcial.itens).toHaveLength(39);
  });
});

describe("serviço", () => {
  const deps = (extra = {}) => ({
    podeConfigurar: async () => true, loja: async () => ({ documento: "11.222.333/0001-81", uf: "SP" }), salvarToken: vi.fn(async () => ({ ok: true })), removerToken: vi.fn(async () => ({ ok: true })),
    paraAtualizar: vi.fn(async () => ({ ok: true, token: TOKEN, documento: "11222333000181", uf: "SP", ncms: ["21069090", "22021000"] })),
    gravar: vi.fn(async () => ({ ok: true })), lojasPendentes: vi.fn(async () => [1, 2]), consultar: vi.fn(async ({ ncm }) => (ncm === "22021000" ? null : { ...LINHA, ncm })), estadosPendentes: async () => [], ...extra,
  });
  it("conectar: testa antes de guardar e já atualiza os produtos", async () => {
    const d = deps();
    const r = await processarIbpt({ acao: "ibpt_conectar", lojaId: 9, token: TOKEN }, d);
    expect(r).toEqual({ status: 200, corpo: { ok: true, atualizados: 1, sem: ["22021000"] } });
    expect(d.consultar.mock.calls[0][0]).toMatchObject({ documento: "11222333000181", token: TOKEN });
    expect(d.salvarToken).toHaveBeenCalledWith(9, TOKEN);
    expect(d.paraAtualizar).toHaveBeenCalledWith(9, true);
    expect(d.gravar.mock.calls[0][0]).toMatchObject({ lojaId: 9, uf: "SP", erro: null, sem: ["22021000"] });
    expect(JSON.stringify(r)).not.toContain(TOKEN);
  });
  it("token recusado ou API fora do ar: não guarda nada", async () => {
    for (const c of ["TOKEN_RECUSADO", "INDISPONIVEL"]) {
      const d = deps({ consultar: async () => { throw cod(c); } });
      expect((await processarIbpt({ acao: "ibpt_conectar", lojaId: 9, token: TOKEN }, d)).corpo).toMatchObject({ ok: false, code: c });
      expect(d.salvarToken).not.toHaveBeenCalled();
    }
  });
  it("sem permissão na loja: nada acontece; a rotina é só do agendador", async () => {
    const d = deps({ podeConfigurar: async () => false });
    for (const acao of ["ibpt_conectar", "ibpt_atualizar", "ibpt_desconectar"]) expect((await processarIbpt({ acao, lojaId: 9, token: TOKEN }, d)).status).toBe(403);
    expect(d.removerToken).not.toHaveBeenCalled();
    expect((await processarIbpt({ acao: "fiscal_ibpt_rotina" }, d)).status).toBe(403);
  });
  it("integração em Não: não consulta a API", async () => {
    const d = deps({ paraAtualizar: async () => ({ ok: false, code: "INTEGRACAO_DESLIGADA" }) });
    expect((await processarIbpt({ acao: "ibpt_atualizar", lojaId: 9 }, d)).corpo).toMatchObject({ ok: false, code: "INTEGRACAO_DESLIGADA" });
    expect(d.consultar).not.toHaveBeenCalled();
  });
  it("rotina: o problema de uma loja não impede a outra", async () => {
    const d = deps({ paraAtualizar: vi.fn(async (id) => { if (id === 1) throw new Error("banco"); return { ok: true, token: TOKEN, documento: "11222333000181", uf: "SP", ncms: ["21069090"] }; }) });
    expect((await processarIbpt({ acao: "fiscal_ibpt_rotina" }, d, { agendado: true })).corpo).toEqual({ ok: true, lojas: 2, atualizadas: 1, comErro: 1, estados: 0, estadosOk: 0 });
    expect(d.paraAtualizar).toHaveBeenLastCalledWith(2, false);
  });
  it("banco sem a migration 405 responde com o motivo", async () => {
    const d = deps({ paraAtualizar: async () => { throw new Error("RPC app_x HTTP 404"); } });
    expect((await processarIbpt({ acao: "ibpt_atualizar", lojaId: 9 }, d)).corpo.code).toBe("MIGRACAO_PENDENTE");
  });
});

describe("qual tabela a nota usa", () => {
  const loja = { meta: { versao: "26.2.E", vigenciaFim: "31/12/2099" }, ncm: { 21069090: {} } };
  const estado = { meta: { versao: "26.2.D", vigenciaFim: "31/12/2099" }, ncm: { 21069090: {}, 22021000: {} } };
  const ler = (l, e) => criarLeitorIbptDaLoja({ daLoja: async () => l, daUf: async () => e });
  it("a da loja quando cobre a venda inteira; senão a do estado, sem misturar", async () => {
    expect(await ler(loja, estado)("SP", { lojaId: 9, ncms: ["2106.90.90"] })).toBe(loja);
    expect(await ler(loja, estado)("SP", { lojaId: 9, ncms: ["21069090", "22021000"] })).toBe(estado);
    expect(await ler(null, estado)("SP", { lojaId: 9, ncms: ["21069090"] })).toBe(estado);
  });
  it("estado vencido e loja incompleta: fica a da loja, que diz qual NCM falta", async () => {
    expect(await ler(loja, { ...estado, meta: { vigenciaFim: "20/12/2020" } })("SP", { lojaId: 9, ncms: ["22021000"] })).toBe(loja);
  });
  it("falha ao ler a da loja não impede a nota", async () => {
    expect(await criarLeitorIbptDaLoja({ daLoja: async () => { throw new Error("x"); }, daUf: async () => estado })("SP", { lojaId: 9, ncms: [] })).toBe(estado);
  });
});

describe("migration 405", () => {
  const sql = readFileSync(new URL("../../supabase/migrations/405_ibpt_por_estabelecimento.sql", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  it("token no Vault, tabelas fechadas e só o resumo aberto ao usuário logado", () => {
    expect(sql).toContain("vault.create_secret");
    expect(sql).toMatch(/revoke all on table public\.loja_fiscal_ibpt, public\.loja_fiscal_ibpt_ncm from public, anon, authenticated;/);
    expect([...sql.matchAll(/to authenticated;/g)]).toHaveLength(1);
    expect(/function public\.app_fiscal_ibpt_api_resumo[\s\S]*?\$\$;/.exec(sql)[0]).not.toMatch(/token'|decrypted/);
  });
});

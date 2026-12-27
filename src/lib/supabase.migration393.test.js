// Fechamento pelo servidor e chave contra lançamento repetido (migration 393).
// O comportamento no banco é provado em supabase/tests/caixa-fechamento-393-integration.sql.
import { readdirSync, readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { criarAcoesCaixa } from "../app/acoesGestao";

const banco = vi.hoisted(() => ({ rpc: vi.fn(), update: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    rpc: banco.rpc,
    from: () => ({ update: (linha) => { banco.update(linha); return { eq: () => ({ select: () => ({ single: async () => ({ data: { id: 7, ...linha }, error: null }) }) }) }; } }),
  }),
}));
const { fecharCaixa, registrarMovimentoCaixa } = await import("./supabase");
const FECHAMENTO = { valorFechamento: 90, valorEsperado: 999, diferenca: 999, fechadoPor: 99, operadorFechamentoId: 3, valoresInformados: { Dinheiro: 90 }, senhaOperador: "segredo", pin: "4321" };
const AUSENTE = { data: null, error: { code: "PGRST202", message: "Could not find the function" } };
const chaves = () => banco.rpc.mock.calls.map(([, a]) => a.p_chave);

beforeEach(() => { banco.rpc.mockReset(); banco.update.mockReset(); });

describe("fecharCaixa", () => {
  it("manda só o que foi contado e o PIN; esperado, diferença e usuário são do servidor", async () => {
    banco.rpc.mockResolvedValue({ data: { ok: true, caixa: { id: 7, status: "fechado", valor_esperado: 100, diferenca: -10 } }, error: null });
    await expect(fecharCaixa(7, FECHAMENTO)).resolves.toMatchObject({ valorEsperado: 100, diferenca: -10, gravadoNoServidor: true });
    expect(banco.rpc).toHaveBeenCalledWith("app_caixa_fechar", { p_caixa_id: 7, p_valor_contado: 90, p_informados: { Dinheiro: 90 }, p_operador_id: 3, p_senha_operador: "segredo", p_pin: "4321" });
    expect(banco.update).not.toHaveBeenCalled();
  });
  it.each([
    [{ code: "CASH_CLOSED" }, "já foi fechado"],
    [{ code: "INVALID_PIN" }, "PIN incorreto"],
    [{ code: "OPERATOR", erro: "operador_senha_incorreta" }, "operador_senha_incorreta"],
    [{ code: "OUTRO" }, "recusou o fechamento"],
  ])("recusa %o não fecha nem grava direto", async (recusa, texto) => {
    banco.rpc.mockResolvedValue({ data: { ok: false, ...recusa }, error: null });
    await expect(fecharCaixa(7, FECHAMENTO)).rejects.toThrow(texto);
    expect(banco.update).not.toHaveBeenCalled();
  });
  it("sem internet não cai no caminho antigo; banco sem a 393 fecha como antes", async () => {
    banco.rpc.mockResolvedValueOnce({ data: null, error: { code: "", message: "Failed to fetch" } });
    await expect(fecharCaixa(7, FECHAMENTO)).rejects.toMatchObject({ message: "Failed to fetch" });
    expect(banco.update).not.toHaveBeenCalled();
    banco.rpc.mockResolvedValueOnce(AUSENTE);
    await fecharCaixa(7, FECHAMENTO);
    expect(banco.update).toHaveBeenCalledTimes(1);
  });
  it("auditoria: o servidor já grava, o app não repete", async () => {
    const auditar = vi.fn();
    const acoes = (gravadoNoServidor) => criarAcoesCaixa({ caixaAberto: { id: 7 }, currentUser: { id: 1 }, setCaixas: vi.fn(), notify: vi.fn(), auditar, servicos: { fecharCaixa: vi.fn(async () => ({ id: 7, gravadoNoServidor })) } });
    await acoes(true).fecharCaixaFn(90, 100, -10);
    expect(auditar).not.toHaveBeenCalled();
    await acoes(undefined).fecharCaixaFn(90, 100, -10);
    expect(auditar).toHaveBeenCalledTimes(1);
  });
});

describe("chave contra lançamento repetido", () => {
  const mover = (extra = {}) => registrarMovimentoCaixa({ caixaId: 7, tipo: "suprimento", valor: 30, descricao: "troco", ...extra });
  const OK = { data: { ok: true, movimento: { id: 5, tipo: "suprimento", valor: 30 } }, error: null };
  const QUEDA = { data: null, error: { code: "", message: "Failed to fetch" } };

  it("queda da internet: repetir usa a mesma chave; depois da resposta, chave nova", async () => {
    banco.rpc.mockResolvedValueOnce(QUEDA).mockResolvedValue(OK);
    await expect(mover()).rejects.toBeTruthy();
    await mover();
    await mover();
    const [a, b, c] = chaves();
    expect(a).toBeTruthy();
    expect(b).toBe(a);
    expect(c).not.toBe(a);
  });
  it("outro valor ou outro caixa é outro lançamento", async () => {
    banco.rpc.mockResolvedValueOnce(QUEDA).mockResolvedValue(OK);
    await expect(mover({ descricao: "x" })).rejects.toBeTruthy();
    await mover({ descricao: "x", valor: 31 });
    await mover({ descricao: "x", caixaId: 8 });
    expect(new Set(chaves()).size).toBe(3);
  });
  it("banco com a 380 e sem a 393: repete sem a chave", async () => {
    banco.rpc.mockResolvedValueOnce(AUSENTE).mockResolvedValueOnce(OK);
    await expect(mover()).resolves.toMatchObject({ id: 5 });
    expect(banco.rpc.mock.calls[1][1]).not.toHaveProperty("p_chave");
  });
});

describe("migration 393", () => {
  const sql = readFileSync("supabase/migrations/393_fechamento_no_servidor.sql", "utf8").replace(/\r\n/g, "\n").split("-- Rollback:")[0];
  it("é a única 393 e fecha as funções ao visitante", () => {
    expect(readdirSync("supabase/migrations").filter((f) => f.startsWith("393_"))).toEqual(["393_fechamento_no_servidor.sql"]);
    expect(sql).toContain("revoke all on function public.app_caixa_fechar(bigint, numeric, jsonb, bigint, text, text) from public, anon;");
    expect(sql).toContain("revoke all on function public.app_pp_caixa_dinheiro(bigint) from public, anon, authenticated;");
  });
});

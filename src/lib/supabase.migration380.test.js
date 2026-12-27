// Sangria e suprimento passam pela função do servidor (migration 380); a venda continua no insert direto.
import { readdirSync, readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const banco = vi.hoisted(() => ({ rpc: vi.fn(), insert: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    rpc: banco.rpc,
    from: () => ({ insert: (linhas) => { banco.insert(linhas); return { select: () => ({ single: async () => ({ data: { id: 1, ...linhas[0] }, error: null }) }) }; } }),
  }),
}));

const { registrarMovimentoCaixa } = await import("./supabase");
const SANGRIA = { caixaId: 7, lojaId: 1, tipo: "sangria", valor: 50, descricao: "Cofre", usuarioId: 99, pin: "4321" };

beforeEach(() => { banco.rpc.mockReset(); banco.insert.mockReset(); });

describe("registrarMovimentoCaixa (migration 380)", () => {
  it("sangria vai pela função, com o PIN, sem mandar loja nem usuário", async () => {
    banco.rpc.mockResolvedValue({ data: { ok: true, movimento: { id: 5, caixa_id: 7, tipo: "sangria", valor: 50 } }, error: null });
    await expect(registrarMovimentoCaixa(SANGRIA)).resolves.toMatchObject({ id: 5, tipo: "sangria", valor: 50 });
    expect(banco.rpc).toHaveBeenCalledWith("app_caixa_movimentar", { p_caixa_id: 7, p_tipo: "sangria", p_valor: 50, p_descricao: "Cofre", p_pin: "4321", p_chave: expect.any(String) });
    expect(banco.insert).not.toHaveBeenCalled();
  });

  it.each([
    ["CASH_CLOSED", "já foi fechado"],
    ["NOT_ENOUGH_CASH", "dinheiro na gaveta"],
    ["INVALID_PIN", "PIN incorreto"],
    ["OUTRO", "recusou"],
  ])("recusa %s vira erro legível e nada é inserido", async (code, texto) => {
    banco.rpc.mockResolvedValue({ data: { ok: false, code }, error: null });
    await expect(registrarMovimentoCaixa(SANGRIA)).rejects.toThrow(texto);
    expect(banco.insert).not.toHaveBeenCalled();
  });

  it("erro do servidor não cai no insert direto", async () => {
    banco.rpc.mockResolvedValue({ data: null, error: { code: "P0001", message: "forbidden" } });
    await expect(registrarMovimentoCaixa(SANGRIA)).rejects.toMatchObject({ code: "P0001" });
    expect(banco.insert).not.toHaveBeenCalled();
  });

  it("banco sem a 380: grava como antes", async () => {
    banco.rpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "Could not find the function" } });
    await registrarMovimentoCaixa(SANGRIA);
    expect(banco.insert).toHaveBeenCalledTimes(1);
  });

  it("venda segue no insert direto", async () => {
    await registrarMovimentoCaixa({ ...SANGRIA, tipo: "venda" });
    expect(banco.rpc).not.toHaveBeenCalled();
    expect(banco.insert).toHaveBeenCalledTimes(1);
  });
});

describe("migration 380", () => {
  const sql = readFileSync("supabase/migrations/380_sangria_suprimento_no_servidor.sql", "utf8").replace(/\r\n/g, "\n");
  const codigo = sql.replace(/--[^\n]*/g, "").toLowerCase();

  it("é a única 380, roda em uma transação e diz como desfazer", () => {
    expect(readdirSync("supabase/migrations").filter((f) => /^380[_.]/.test(f))).toEqual(["380_sangria_suprimento_no_servidor.sql"]);
    expect(codigo).toContain("begin;");
    expect(codigo).toContain("commit;");
    expect(sql).toContain("-- drop function if exists public.app_caixa_movimentar");
  });

  it("insert direto fica restrito a venda, a permissão é a da 379 e a função é fechada a anônimos", () => {
    expect(codigo).toMatch(/as restrictive for insert to anon, authenticated\s+with check \(tipo = 'venda'/);
    expect(codigo).toContain("public.app_pp_caixa_pode_gravar(v_caixa.loja_id)");
    expect(codigo).toContain("revoke all on function public.app_caixa_movimentar(bigint, text, numeric, text, text) from public, anon;");
  });
});

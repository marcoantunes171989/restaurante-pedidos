// Lançamento do Financeiro: só a gestão grava, ninguém apaga e tudo vai para a auditoria (migration 390).
import { readdirSync, readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const banco = vi.hoisted(() => ({ update: vi.fn(), eq: vi.fn(), resposta: null }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: () => ({ update: (campos) => { banco.update(campos); return { eq: (...x) => { banco.eq(...x); return { select: () => ({ single: async () => banco.resposta }) }; } }; } }),
  }),
}));

const supabase = await import("./supabase");
const { motivoDaRecusa } = await import("./financeiro.js");

const sql = readFileSync("supabase/migrations/390_lancamentos_protegidos.sql", "utf8").replace(/\r\n/g, "\n");
const codigo = sql.replace(/--[^\n]*/g, "").toLowerCase();

beforeEach(() => { banco.update.mockReset(); banco.eq.mockReset(); });

describe("cancelarLancamento", () => {
  it("cancela com motivo, sem apagar e sem mandar quem cancelou", async () => {
    banco.resposta = { data: { id: 5, status: "cancelado", motivo_cancelamento: "Em dobro", valor: "10.00" }, error: null };
    await expect(supabase.cancelarLancamento(5, "Em dobro")).resolves.toMatchObject({ id: 5, status: "cancelado", motivoCancelamento: "Em dobro", valor: 10 });
    expect(banco.update).toHaveBeenCalledWith({ status: "cancelado", motivo_cancelamento: "Em dobro" });
    expect(banco.eq).toHaveBeenCalledWith("id", 5);
    expect(supabase.excluirLancamento).toBeUndefined();
  });
  it("a recusa do banco sobe para a tela", async () => {
    banco.resposta = { data: null, error: { message: "lancamento_ja_cancelado" } };
    await expect(supabase.cancelarLancamento(5, "Em dobro")).rejects.toMatchObject({ message: "lancamento_ja_cancelado" });
  });
});

describe("migration 390", () => {
  it("é a única 390, confere os requisitos e tem rollback", () => {
    expect(readdirSync("supabase/migrations").filter((f) => /^390[_.]/.test(f))).toHaveLength(1);
    expect(codigo).toContain("precheck 390");
    expect(sql).toContain("-- Rollback:");
  });
  it("as regras restringem, a API não apaga e o visitante não acessa", () => {
    expect(codigo.match(/as restrictive for (select|insert|update)/g)).toHaveLength(5);
    expect(codigo).toContain("revoke delete, truncate on public.tab_lancamentos from authenticated");
    expect(codigo).toContain("revoke all on public.tab_lancamentos from anon");
    expect(codigo).not.toMatch(/grant [^;]*delete/);
  });
  it("a trava olha quem chama; a auditoria grava como dona do banco", () => {
    expect(codigo).toMatch(/app_pp_lancamento_conferir\(\)\s+returns trigger language plpgsql security invoker/);
    expect(codigo).toMatch(/app_pp_lancamento_auditar\(\)\s+returns trigger language plpgsql security definer set search_path = public/);
  });
  it("a auditoria de lançamento é lida só pela gestão e gravada só pelo banco", () => {
    expect(codigo).toMatch(/pp_auditoria_lancamento_ler on public\.tab_auditoria as restrictive for select\s+using \(entidade is distinct from 'lancamento' or \(select public\.app_pp_financeiro_pode/);
    expect(codigo).toMatch(/pp_auditoria_lancamento_inserir on public\.tab_auditoria as restrictive for insert/);
  });
  it("toda recusa do banco tem texto na tela", () => {
    const codigos = [...codigo.matchAll(/raise exception '(lancamento_[a-z_]+)'/g)].map((m) => m[1]);
    expect(new Set(codigos).size).toBe(7);
    codigos.forEach((c) => expect(motivoDaRecusa({ message: c }, "SEM TEXTO"), c).not.toBe("SEM TEXTO"));
  });
});

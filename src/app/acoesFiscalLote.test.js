import { describe, it, expect, vi } from "vitest";
import { criarAcoesFiscalLote } from "./acoesFiscaisBasicos.js";

function montar(servicos = {}) {
  let produtos = [{ id: 1, name: "Lanche", ncmId: 1 }, { id: 2, name: "Refri", ncmId: null }];
  let logs = [];
  const ctx = {
    currentUser: { id: 5, name: "Ana" }, canAccess: () => true, notify: vi.fn(), auditar: vi.fn(), dbReady: true, lojaAtual: 9,
    setProducts: (f) => { produtos = f(produtos); }, setFiscalLoteLog: (f) => { logs = f(logs); },
    servicos: { atualizarProdutosFiscalLote: vi.fn(), inserirFiscalLoteLog: vi.fn(async (r) => r), marcarFiscalLoteLogRevertido: vi.fn(), gerarTid: () => "t", ...servicos },
  };
  return { ctx, acoes: criarAcoesFiscalLote(ctx), produtos: () => produtos, logs: () => logs };
}
const LOGS = [{ id: 7, produtoId: 1, campo: "ncmId", valorAnterior: 1, valorPosterior: 2 }];

describe("lote fiscal numa transação só (migration 385)", () => {
  it("aplica pelo banco com a justificativa, sem gravar o histórico pelo navegador", async () => {
    const aplicarFiscalLoteSeguro = vi.fn().mockResolvedValue({ ok: true, lote_id: "L1", produtos: 2, registros: LOGS });
    const t = montar({ aplicarFiscalLoteSeguro });
    expect(await t.acoes.aplicarFiscalLote(t.produtos(), { ncmId: 2 }, "ajuste do contador")).toBe(true);
    expect(aplicarFiscalLoteSeguro).toHaveBeenCalledWith({ lojaId: 9, ids: [1, 2], patch: { ncm_id: 2 }, justificativa: "ajuste do contador" });
    expect(t.ctx.servicos.atualizarProdutosFiscalLote).not.toHaveBeenCalled();
    expect(t.produtos().map((p) => p.ncmId)).toEqual([2, 2]);
    expect(t.logs()).toEqual(LOGS);
  });
  it("erro no banco: a tela não mostra o produto como alterado", async () => {
    const t = montar({ aplicarFiscalLoteSeguro: vi.fn().mockRejectedValue(new Error("ncm_invalido")) });
    expect(await t.acoes.aplicarFiscalLote(t.produtos(), { ncmId: 2 }, "ajuste")).toBeUndefined();
    expect(t.produtos().map((p) => p.ncmId)).toEqual([1, null]);
    expect(t.ctx.notify).toHaveBeenCalledWith("error", expect.stringContaining("Nada foi alterado"));
  });
  it("banco sem a migration (null): usa o caminho antigo", async () => {
    const t = montar({ aplicarFiscalLoteSeguro: vi.fn().mockResolvedValue(null) });
    expect(await t.acoes.aplicarFiscalLote(t.produtos(), { ncmId: 2 }, "ajuste")).toBe(true);
    expect(t.ctx.servicos.atualizarProdutosFiscalLote).toHaveBeenCalled();
    expect(t.ctx.servicos.inserirFiscalLoteLog).toHaveBeenCalled();
  });
  it("conflito na reversão: nada muda na tela e o aviso é claro", async () => {
    const t = montar({ reverterFiscalLoteSeguro: vi.fn().mockResolvedValue({ ok: false, code: "CONFLITO" }) });
    await t.acoes.reverterFiscalLote(LOGS);
    expect(t.produtos()[0].ncmId).toBe(1);
    expect(t.ctx.servicos.atualizarProdutosFiscalLote).not.toHaveBeenCalled();
    expect(t.ctx.notify).toHaveBeenCalledWith("error", expect.stringContaining("Nada foi revertido"));
  });
  it("prévia da reversão só consulta (confirmar = false)", async () => {
    const reverterFiscalLoteSeguro = vi.fn().mockResolvedValue({ ok: true, previa: true, itens: [], conflitos: 0 });
    const t = montar({ reverterFiscalLoteSeguro });
    expect(await t.acoes.preverReversaoFiscal(LOGS)).toMatchObject({ previa: true });
    expect(reverterFiscalLoteSeguro).toHaveBeenCalledWith({ lojaId: 9, logIds: [7], confirmar: false });
  });
});

import { describe, expect, it, vi } from "vitest";
import { buscarModoComprovante, definirModoComprovante, mensagemModoComprovante } from "./comprovanteImpressaoParametro.js";

const rpc = (resposta) => ({ rpc: vi.fn().mockResolvedValue(resposta) });

describe("parâmetro de impressão do comprovante (migration 362)", () => {
  it("lê o modo da empresa", async () => {
    expect(await buscarModoComprovante(rpc({ data: { modo: "direta" } }), 1)).toBe("direta");
    expect(await buscarModoComprovante(rpc({ data: { modo: "perguntar" } }), 1)).toBe("perguntar");
  });
  it("banco sem a 362 ou valor estranho: null ou perguntar", async () => {
    expect(await buscarModoComprovante(rpc({ error: { code: "PGRST202" } }), 1)).toBeNull();
    expect(await buscarModoComprovante(rpc({ data: { modo: "x" } }), 1)).toBe("perguntar");
    expect(await buscarModoComprovante(null, 1)).toBeNull();
  });
  it("grava o modo escolhido", async () => {
    const supabase = rpc({ data: { modo: "direta" } });
    expect(await definirModoComprovante(supabase, 7, "direta")).toBe("direta");
    expect(supabase.rpc).toHaveBeenCalledWith("app_comprovante_impressao_definir", { p_loja_id: 7, p_modo: "direta" });
  });
  it("erro de permissão vira mensagem clara", () => {
    expect(mensagemModoComprovante(new Error("forbidden"))).toMatch(/administrador/);
  });
});

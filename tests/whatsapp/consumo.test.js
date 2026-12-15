import { describe, it, expect, vi } from "vitest";
import { linhaDeConsumo, registrarConsumo, integracaoLiberada } from "../../supabase/functions/whatsapp-evolution/consumo.js";

describe("consumo das integrações (servidor)", () => {
  it("grava os quatro tipos de token", () => {
    expect(linhaDeConsumo({ lojaId: 9, servico: "ia_whatsapp", modelo: "m", usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 100, cache_creation_input_tokens: null } }))
      .toMatchObject({ loja_id: 9, tokens_entrada: 10, tokens_saida: 5, tokens_cache_leitura: 100, tokens_cache_escrita: 0, sucesso: true });
  });
  it("falha ao registrar não derruba o atendimento", async () => {
    const db = { from: () => ({ insert: () => Promise.reject(new Error("x")) }) };
    await expect(registrarConsumo(db, { servico: "transcricao" })).resolves.toBeUndefined();
  });
  it("só bloqueia quando o banco responde false", async () => {
    const com = (resposta) => ({ rpc: vi.fn().mockResolvedValue(resposta) });
    expect(await integracaoLiberada(com({ data: false, error: null }), 9, "ia_whatsapp")).toBe(false);
    expect(await integracaoLiberada(com({ data: true, error: null }), 9, "ia_whatsapp")).toBe(true);
    expect(await integracaoLiberada(com({ data: null, error: { code: "PGRST202" } }), 9, "ia_whatsapp")).toBe(true);
    expect(await integracaoLiberada({ rpc: () => Promise.reject(new Error("rede")) }, 9, "ia_whatsapp")).toBe(true);
  });
});

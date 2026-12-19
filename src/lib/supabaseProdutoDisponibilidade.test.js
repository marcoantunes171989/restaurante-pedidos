// Migration 255 — mapeadores de disponibilidade por dia da semana (round-trip
// DB ↔ app). Sentinela estrutural (mesmo padrão de supabase.migrationNNN.test.js):
// lê o próprio arquivo fonte, pois dbParaProduto/produtoParaDb não são exportados.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = readFileSync("src/lib/supabase.js", "utf8").replace(/\r\n/g, "\n");

describe("supabase.js — disponibilidade por dia da semana (Migration 255)", () => {
  it("dbParaProduto mapeia disponivel_hoje (efetivo) e dias_disponibilidade (cru), sem sobrescrever disponivel", () => {
    const fn = src.slice(src.indexOf("const dbParaProduto = ("), src.indexOf("function dbParaUsuario("));
    expect(fn).toContain("disponivel: linha.disponivel !== false,");
    expect(fn).toContain("disponivelHoje: linha.disponivel_hoje !== false,");
    expect(fn).toContain("diasDisponibilidade: Array.isArray(linha.dias_disponibilidade) ? linha.dias_disponibilidade : [],");
  });

  it("produtoParaDb NÃO grava dias_disponibilidade (vai por RPC dedicada, fora do write fence do PDB) e nunca envia disponivelHoje", () => {
    const fn = src.slice(src.indexOf("const produtoParaDb = ("), src.indexOf("const usuarioParaDb = ("));
    expect(fn).not.toContain("dias_disponibilidade:");
    expect(fn).not.toContain("disponivel_hoje");
  });

  it("atualizarDisponibilidadeDiasProduto chama a RPC dedicada app_atualizar_disponibilidade_dias", () => {
    expect(src).toContain("export async function atualizarDisponibilidadeDiasProduto(id, dias) {");
    expect(src).toContain("supabase.rpc('app_atualizar_disponibilidade_dias', { p_produto_id: id, p_dias: payload })");
  });
});

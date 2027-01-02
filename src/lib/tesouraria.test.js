import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { comparar, explicarDiferencas, mensagemDaTesouraria, parcelasDasVendas, textoDoImpedimento, trocasProvaveis } from "./tesouraria.js";

const ler = (n) => readFileSync(`supabase/migrations/${readdirSync("supabase/migrations").find((f) => f.startsWith(`${n}_`))}`, "utf8").replace(/\r\n/g, "\n");

describe("resultado da contagem", () => {
  const formas = [{ forma: "Dinheiro", esperado: 210.1, contado: 210.1 }, { forma: "Crédito", esperado: 190, contado: 210 }, { forma: "PIX", esperado: 180.3, contado: 160.3 }];
  it("diferença em centavos exatos; sobra e falta que se anulam não batem", () => {
    const r = comparar(formas);
    expect(r.linhas.map((l) => l.diferenca)).toEqual([0, 20, -20]);
    expect(r).toMatchObject({ diferenca: 0, bateu: false, esperado: 580.4, contado: 580.4 });
    expect(comparar([{ forma: "PIX", esperado: 0.3, contado: 0.1 + 0.2 }]).bateu).toBe(true);
  });
  it("aponta a troca provável, com o par de mesmo valor primeiro", () => {
    expect(trocasProvaveis(comparar(formas).linhas)).toEqual([{ de: "PIX", para: "Crédito", valor: 20 }]);
    expect(trocasProvaveis([{ forma: "PIX", diferenca: -20 }, { forma: "Débito", diferenca: 50 }, { forma: "Crédito", diferenca: 20 }])[0].para).toBe("Crédito");
    expect(trocasProvaveis([{ forma: "Dinheiro", diferenca: -5 }])).toEqual([]);
  });
  it("uma sobra explica uma falta só; o resto fica sem explicação", () => {
    expect(explicarDiferencas([{ forma: "Dinheiro", diferenca: -20 }, { forma: "Débito", diferenca: -48 }, { forma: "PIX", diferenca: 48 }]))
      .toEqual({ trocas: [{ de: "Débito", para: "PIX", valor: 48 }], semExplicacao: [{ forma: "Dinheiro", valor: -20 }] });
    // Sem par exato, a sobra que restou ainda serve à próxima falta, mas nunca além dela.
    expect(explicarDiferencas([{ forma: "A", diferenca: -30 }, { forma: "B", diferenca: -25.5 }, { forma: "C", diferenca: 40 }]))
      .toEqual({ trocas: [{ de: "A", para: "C", valor: 30 }, { de: "B", para: "C", valor: 10 }], semExplicacao: [{ forma: "B", valor: -15.5 }] });
    expect(explicarDiferencas([{ forma: "A", diferenca: 0 }])).toEqual({ trocas: [], semExplicacao: [] });
  });
  it("a venda com o valor que falta vem primeiro; a que não pode ser corrigida não é sugerida", () => {
    const vendas = [
      { pagamentoId: 1, parcelas: [{ posicao: 1, forma: "PIX", valor: 35, motivo: null }] },
      { pagamentoId: 2, parcelas: [{ posicao: 1, forma: "PIX", valor: 20, motivo: "forma_do_ifood" }] },
      { pagamentoId: 3, parcelas: [{ posicao: 1, forma: "Dinheiro", valor: 20, motivo: null }, { posicao: 2, forma: "PIX", valor: 20, motivo: null }] },
    ];
    const linhas = parcelasDasVendas(vendas, [{ de: "PIX", para: "Crédito", valor: 20 }]);
    expect(linhas.map((l) => [l.chave, l.sugestao])).toEqual([["3-2", "Crédito"], ["1-1", null], ["2-1", null], ["3-1", null]]);
  });
});

describe("migrations 400 e 401", () => {
  const sql = ler(401);
  const codigo = sql.replace(/--[^\n]*/g, "").toLowerCase();
  it("têm número único, requisito e rollback", () => {
    for (const n of [400, 401]) {
      expect(readdirSync("supabase/migrations").filter((f) => f.startsWith(`${n}_`))).toHaveLength(1);
      expect(ler(n)).toContain(`precheck ${n}`);
      expect(ler(n)).toContain("-- Rollback:");
    }
  });
  it("nada é apagado, e nada já gravado muda ao aplicar", () => {
    expect(codigo).not.toMatch(/\bdelete\s+from|\btruncate\b/);
    expect(codigo.replace(/\$\$[\s\S]*?\$\$/g, "")).not.toMatch(/\bupdate\s+public\./);
  });
  it("toda função nova fica fechada ao visitante; as internas, também ao usuário", () => {
    const funcoes = [...codigo.matchAll(/create or replace function public\.(app_[a-z_]+)/g)].map((m) => m[1]).filter((f) => f !== "app_pp_venda_imutavel");
    expect(funcoes).toHaveLength(19);
    funcoes.forEach((f) => expect(codigo, f).toMatch(new RegExp(`revoke all on function public\\.${f}\\([^)]*\\) from public, anon${f.startsWith("app_pp_") ? ", authenticated" : ""};`)));
  });
  it("toda recusa tem texto na tela", () => {
    const padrao = mensagemDaTesouraria(new Error("xyz"));
    const recusas = [...new Set([...sql.matchAll(/raise exception '((?:tesouraria|correcao)_[a-z_]+|forbidden)'/g)].map((m) => m[1]))];
    expect(recusas.length).toBeGreaterThan(15);
    recusas.forEach((c) => expect(mensagemDaTesouraria({ message: c }), c).not.toBe(padrao));
    const impedimentos = [...sql.slice(sql.indexOf("function public.app_pp_parcelas_do_pagamento"), sql.indexOf("function public.app_pp_correcao_json")).matchAll(/then '([a-z_]+)'/g)].map((m) => m[1]);
    expect(impedimentos).toHaveLength(8);
    impedimentos.forEach((c) => { expect(textoDoImpedimento(c), c).not.toBe("Não pode ser corrigida"); expect(mensagemDaTesouraria({ message: `correcao_${c}` }), c).not.toBe(padrao); });
  });
});

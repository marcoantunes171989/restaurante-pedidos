import { describe, it, expect } from "vitest";
import { montarPainel, custoDosTokens, consumoDoLimite, serieDiaria, csvDoPainel } from "./integracoes.js";

const precos = [{ chave: "claude-opus-5-5", entrada: 4, saida: 20, cache_leitura: 0.2, cache_escrita: 5 }, { chave: "usd_brl", entrada: 5 }];
const dados = {
  precos,
  lojas: [
    { id: 1, nome: "Matriz", whatsapp: { status: "desconectado", robo_ativo: true }, certificado_validade: "2026-12-20T00:00:00Z" },
    { id: 9, nome: "Burger" },
  ],
  usos: [
    { loja_id: 9, servico: "ia_whatsapp", dia: "2026-12-02", usos: 8, falhas: 0 },
    { loja_id: 9, servico: "whatsapp_recebidas", dia: "2026-12-02", usos: 3, falhas: 0 },
    { loja_id: null, servico: "email", dia: "2026-12-03", usos: 2, falhas: 0 },
  ],
  usos_mes: [{ loja_id: 9, servico: "ia_whatsapp", usos: 10 }],
  tokens: [{ loja_id: 9, servico: "ia_whatsapp", modelo: "claude-opus-5-5", chamadas: 1, entrada: 1000000, saida: 100000, cache_leitura: 1000000, cache_escrita: 0 }],
  controles: [{ loja_id: 9, servico: "ia_whatsapp", liberado: true, limite_mensal: 10, bloquear_no_limite: true }],
};

describe("painel de integrações", () => {
  it("calcula o custo com preço por tipo de token", () => {
    expect(custoDosTokens(dados.tokens[0], precos)).toBeCloseTo(4 + 2 + 0.2);
    expect(custoDosTokens({ modelo: "desconhecido" }, precos)).toBeNull();
  });
  it("monta linhas por empresa, plataforma e alertas", () => {
    const p = montarPainel(dados, new Date("2026-12-15T12:00:00Z"));
    expect(p.lojas[0].nome).toBe("Burger");
    expect(p.lojas[0].recebidas).toBe(3);
    expect(p.lojas.some((l) => l.id === null)).toBe(true);
    expect(p.cotacao).toBe(5);
    const textos = p.alertas.map((a) => `${a.nivel} ${a.loja}: ${a.texto}`);
    expect(textos).toContain("critico Burger: IA no WhatsApp: 10 de 10 respostas no mês — bloqueado.");
    expect(textos.some((t) => t.includes("Certificado digital vence em 4 dia(s)"))).toBe(true);
    expect(textos.some((t) => t.includes("WhatsApp está desconectado"))).toBe(true);
  });
  it("classifica o limite", () => {
    expect(consumoDoLimite(5, null)).toBeNull();
    expect(consumoDoLimite(8, 10).nivel).toBe("atencao");
    expect(consumoDoLimite(0, 0).nivel).toBe("ok");
  });
  it("preenche os dias sem uso e exporta CSV", () => {
    expect(serieDiaria(dados.usos, "ia_whatsapp", "2026-12-01", "2026-12-03").map((d) => d.valor)).toEqual([0, 8, 0]);
    expect(csvDoPainel(montarPainel(dados))).toContain('"Burger";"IA no WhatsApp";"8"');
  });
});

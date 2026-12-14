import { describe, expect, it } from "vitest";
import { MODELOS_FUNIL, diasNaEtapa, estaParada, etapasDoModelo, filtrarOportunidades, lerValor, montarColunas, resumoQuadro, dataBr, hojeLocal, situacaoTarefa, tarefasPendentes, intervaloDoPeriodo } from "./crmFunil";

const agora = new Date("2026-03-10T12:00:00Z");
const dias = (n) => new Date(agora.getTime() - n * 86400000).toISOString();
const etapas = [{ id: 1, nome: "Novo", probabilidade: 10, dias_alerta: 2 }, { id: 2, nome: "Proposta", probabilidade: 50, dias_alerta: 0 }];
const ops = [
  { id: 1, titulo: "Festa", etapa_id: 1, status: "aberta", valor: 100, etapa_desde: dias(3), telefone: "18999990001" },
  { id: 2, titulo: "Almoço", contato_nome: "Ana", etapa_id: 2, status: "aberta", valor: "200", etapa_desde: dias(30) },
  { id: 3, titulo: "Coffee", etapa_id: 2, status: "ganha", valor: 300 },
  { id: 4, titulo: "Jantar", etapa_id: 1, status: "perdida", valor: 50 },
];

describe("crmFunil", () => {
  it("lê valor digitado no formato brasileiro", () => {
    expect(lerValor("R$ 1.234,56")).toBe(1234.56);
    expect(lerValor("80.5")).toBe(80.5);
    expect(lerValor("")).toBe(0);
    expect(lerValor("-10")).toBe(0);
  });

  it("marca como parada só quem passou do prazo de uma etapa com alerta", () => {
    expect(diasNaEtapa(ops[0], agora)).toBe(3);
    expect(estaParada(ops[0], etapas[0], agora)).toBe(true);
    expect(estaParada(ops[1], etapas[1], agora)).toBe(false); // alerta desligado
  });

  it("monta as colunas só com as abertas e calcula a previsão", () => {
    const colunas = montarColunas(etapas, ops);
    expect(colunas.map((c) => c.cartoes.length)).toEqual([1, 1]);
    expect(colunas.map((c) => c.previsto)).toEqual([10, 100]);
  });

  it("resume o quadro", () => {
    expect(resumoQuadro(etapas, ops, agora)).toEqual({ abertas: 2, valorAberto: 300, previsao: 110, ganhas: 1, valorGanho: 300, perdidas: 1, conversao: 0.5, paradas: 1 });
  });

  it("busca por título, contato e telefone", () => {
    expect(filtrarOportunidades(ops, "ana").map((o) => o.id)).toEqual([2]);
    expect(filtrarOportunidades(ops, "9999-0001").map((o) => o.id)).toEqual([1]);
    expect(filtrarOportunidades(ops, "")).toHaveLength(4);
  });

  it("os modelos geram etapas válidas", () => {
    for (const m of MODELOS_FUNIL) {
      const e = etapasDoModelo(m.id);
      expect(e.length).toBeGreaterThan(0);
      expect(e.every((x) => /^#[0-9A-F]{6}$/i.test(x.cor) && x.probabilidade <= 100)).toBe(true);
    }
  });

  it("classifica a tarefa pela data de São Paulo", () => {
    const noite = new Date("2026-03-11T01:00:00Z"); // ainda é dia 10 no Brasil
    expect(hojeLocal(noite)).toBe("2026-03-10");
    expect(situacaoTarefa({ para: "2026-03-09" }, noite)).toBe("atrasada");
    expect(situacaoTarefa({ para: "2026-03-10" }, noite)).toBe("hoje");
    expect(situacaoTarefa({ para: "2026-03-11" }, noite)).toBe("futura");
    expect(situacaoTarefa({ para: "2026-03-01", feita_em: "x" }, noite)).toBe("feita");
    expect(dataBr("2026-03-09")).toBe("09/03/2026");
  });

  it("pendentes: só de oportunidades em aberto, por data", () => {
    const tarefas = [{ id: 1, oportunidade_id: 2, para: "2026-03-12" }, { id: 2, oportunidade_id: 3, para: "2026-03-01" }, { id: 3, oportunidade_id: 1, para: "2026-03-02" }, { id: 4, oportunidade_id: 1, para: "2026-03-01", feita_em: "x" }];
    expect(tarefasPendentes(tarefas, ops).map((t) => t.id)).toEqual([3, 1]);
  });

  it("calcula os períodos do relatório", () => {
    const d = new Date("2026-03-10T12:00:00Z");
    expect(intervaloDoPeriodo("mes", d)).toEqual({ de: "2026-03-01", ate: "2026-03-10" });
    expect(intervaloDoPeriodo("anterior", d)).toEqual({ de: "2026-02-01", ate: "2026-02-28" });
    expect(intervaloDoPeriodo("90", d)).toEqual({ de: "2025-12-11", ate: "2026-03-10" });
    expect(intervaloDoPeriodo("ano", d)).toEqual({ de: "2026-01-01", ate: "2026-03-10" });
  });
});

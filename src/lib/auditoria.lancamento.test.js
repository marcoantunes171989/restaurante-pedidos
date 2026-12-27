// O resumo da Auditoria diz qual conta do Financeiro mudou (migration 390).
import { describe, expect, it } from "vitest";
import { mapearEvento } from "./auditoria.js";

const dados = { descricao: "Energia", tipo: "despesa", valor: 310, situacao: "pago", motivo: null };
const resumo = (extra) => mapearEvento({ id: 1, entidade: "lancamento", entidadeId: 102, nivelRisco: "alto", dados, ...extra }).resumo.replace(/\u00a0/g, " ");

describe("auditoria de lançamento", () => {
  it("alteração mostra a conta, o antes e o depois", () => {
    expect(resumo({ acao: "editar", dadosAnteriores: { valor: 300, vencimento: null }, dadosNovos: { valor: 310, vencimento: "2026-12-05" } }))
      .toBe("Energia (R$ 310,00) · valor: de R$ 300,00 para R$ 310,00 · vencimento: de vazio para 05/12/2026");
  });
  it("mudança em conta paga mostra o motivo", () => {
    expect(resumo({ acao: "editar", dados: { ...dados, motivo: "Multa" }, dadosAnteriores: { status: "pago" }, dadosNovos: { status: "pendente" } })).toBe("Energia (R$ 310,00) · situação: de pago para pendente · motivo: Multa");
  });
  it("cancelamento mostra o motivo; inclusão, a situação", () => {
    expect(resumo({ acao: "cancelar", dados: { ...dados, motivo: "Em dobro" }, dadosAnteriores: { status: "pago" }, dadosNovos: { status: "cancelado", motivo_cancelamento: "Em dobro" } })).toBe("Energia (R$ 310,00) · motivo: Em dobro");
    expect(resumo({ acao: "criar" })).toBe("Energia (R$ 310,00) · despesa, pago");
  });
  it("outros registros seguem como antes", () => {
    expect(mapearEvento({ id: 2, acao: "editar", entidade: "produto", entidadeId: 5, dadosAnteriores: { preco: 1 }, dadosNovos: { preco: 2 } })).toMatchObject({ resumo: "preco alterado de 1 para 2", entidadeLabel: "produto #5" });
  });
});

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
  it("fornecedor e data da compra (migration 407)", () => {
    expect(resumo({ acao: "criar", dados: { ...dados, situacao: "pendente", fornecedor: "Ambev", data_compra: "2026-12-20" } })).toBe("Energia (R$ 310,00) · despesa, pendente · fornecedor: Ambev · data da compra: 20/12/2026");
    expect(resumo({ acao: "editar", dados: { ...dados, motivo: "Nota trocada" }, dadosAnteriores: { fornecedor: null }, dadosNovos: { fornecedor: "Ambev" } })).toBe("Energia (R$ 310,00) · fornecedor: de sem fornecedor para Ambev · motivo: Nota trocada");
    expect(resumo({ acao: "editar", dados: { descricao: "Forno", motivo: null }, dadosAnteriores: { data_compra: null }, dadosNovos: { data_compra: "2026-12-20" } })).toBe("Forno · data da compra: de não informada para 20/12/2026");
  });
  it("cadastro de fornecedor", () => {
    const ev = (acao, extra) => mapearEvento({ id: 3, acao, entidade: "fornecedor", entidadeId: 7, nivelRisco: "medio", dados: { nome: "Ambev", telefone: "***34" }, ...extra });
    expect(ev("criar")).toMatchObject({ acao: "Fornecedor cadastrado", resumo: "Ambev", entidadeLabel: "Fornecedor #7" });
    expect(ev("editar", { dadosAnteriores: { telefone: null }, dadosNovos: { telefone: "***34" } })).toMatchObject({ acao: "Fornecedor alterado", resumo: "Ambev · telefone: de vazio para ***34" });
    expect(["inativar", "reativar"].map((a) => ev(a, { dadosAnteriores: { ativo: true }, dadosNovos: { ativo: false } })).map((e) => `${e.acao}: ${e.resumo}`)).toEqual(["Fornecedor inativado: Ambev", "Fornecedor reativado: Ambev"]);
  });
  it("outros registros seguem como antes", () => {
    expect(mapearEvento({ id: 2, acao: "editar", entidade: "produto", entidadeId: 5, dadosAnteriores: { preco: 1 }, dadosNovos: { preco: 2 } })).toMatchObject({ resumo: "preco alterado de 1 para 2", entidadeLabel: "produto #5" });
  });
});

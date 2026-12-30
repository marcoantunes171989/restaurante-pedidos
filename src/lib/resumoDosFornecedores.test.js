// Fornecedores → Resumo: as regras do "Comprado", o ranking e o encontro com os cartões de Contas a Pagar.
import { describe, expect, it, vi } from "vitest";
import { resumoDasContas } from "./contas.js";
import { passaNoFornecedor } from "./fornecedores.js";
import { intervaloDoResumo, resumoDosFornecedores } from "./resumoDosFornecedores.js";

const banco = vi.hoisted(() => ({ linhas: [], pedidos: [], erroNa: null }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({
  auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
  from: () => { const c = { select: () => c, eq: () => c, order: () => c, range: async (de, ate) => { banco.pedidos.push(de); return banco.erroNa === de ? { data: null, error: { message: "caiu" } } : { data: banco.linhas.slice(de, Math.min(ate + 1, de + 1000)), error: null }; } }; return c; },
}) }));
const { fetchLancamentosCompletos } = await import("./supabase.js");

const AGORA = new Date("2026-12-27T15:00:00-03:00");
let n = 0;
const conta = (x) => ({ id: ++n, tipo: "despesa", status: "pendente", data: "2026-12-10", vencimento: "2027-02-10", valor: 100, fornecedorId: 1, serieId: null, parcela: null, parcelas: null, ...x });
const parcela = (i, x) => conta({ serieId: 9, parcela: i, parcelas: 3, data: `2027-0${i}-20`, vencimento: `2027-0${i}-20`, ...x });
const F = (id, nome, ativo = true) => ({ id, nome, ativo });
const FORNECEDORES = [F(1, "Alfa"), F(2, "Beta"), F(3, "Área"), F(4, "Delta", false)];
const resumir = (contas, { compras = {}, periodo = "mes", ini, fim, agora = AGORA } = {}) => resumoDosFornecedores({ contas, fornecedores: FORNECEDORES, compras, intervalo: intervaloDoResumo(periodo, ini, fim, agora), agora });
const comprado = (contas, o) => resumir(contas, o).total.comprado;

describe("as sete regras do Comprado", () => {
  it("1. parcelada conta uma vez, pelo total, na data da compra", () => {
    const contas = [parcela(1, { valor: 33.34 }), parcela(2, { valor: 33.33 }), parcela(3, { valor: 33.33 })];
    expect(comprado(contas, { compras: { 9: "2026-12-20" } })).toBe(10000);
    expect(comprado(contas, { compras: { 9: "2026-11-30" } })).toBe(0);
    expect(comprado(contas, { compras: { 9: "2026-12-20" }, periodo: "periodo", ini: "2027-01-01", fim: "2027-03-31" })).toBe(0); // não repete no mês das parcelas
  });
  it("2. conta única conta na data do lançamento, não no vencimento nem no pagamento", () => {
    expect(comprado([conta({ data: "2026-12-01" }), conta({ data: "2026-11-30", vencimento: "2026-12-05", status: "pago", dataPagamento: "2026-12-05" })])).toBe(10000);
  });
  it("3. a que se repete conta no próprio mês, e só depois de chegar", () => {
    const contas = [conta({ serieId: 5, data: "2026-11-27", valor: 1 }), conta({ serieId: 5, data: "2026-12-27", valor: 2 }), conta({ serieId: 5, data: "2026-12-28", valor: 4 }), conta({ serieId: 5, data: "2027-01-27", valor: 8, status: "pago", dataPagamento: "2026-12-27" })];
    expect([comprado(contas), comprado(contas, { periodo: "tudo" })]).toEqual([200, 300]);
    expect(resumir(contas).total).toMatchObject({ pago: 800, aPagar: 700 }); // paga adiantada: é pagamento, ainda não é compra
  });
  it("4. parcela ou conta cancelada não conta, nem no Pago e no A pagar", () => {
    const r = resumir([parcela(1), parcela(2, { status: "cancelado" }), parcela(3), conta({ status: "cancelado" })], { compras: { 9: "2026-12-20" } });
    expect(r.total).toMatchObject({ comprado: 20000, aPagar: 20000, pago: 0 });
    expect(resumir([parcela(1, { status: "cancelado" })]).linhas).toEqual([]); // toda cancelada e sem data: não avisa
  });
  it("5. parcelada sem data da compra fica à parte, em qualquer período", () => {
    const contas = [parcela(1), parcela(2, { fornecedorId: 2 }), parcela(1, { serieId: 10 })];
    for (const periodo of ["hoje", "mes", "tudo"]) {
      const r = resumir(contas, { periodo });
      expect(r.total).toMatchObject({ comprado: 0, semData: 30000, comprasSemData: 2 }); // a compra dividida entre dois conta uma vez
      expect(r.linhas.map((f) => [f.id, f.posicao, f.semData])).toEqual([[1, null, 20000], [2, null, 10000]]);
    }
  });
  it("6. parcelas da mesma compra com fornecedores diferentes: cada um soma só as suas", () => {
    const r = resumir([parcela(1, { valor: 50 }), parcela(2, { valor: 30, fornecedorId: 2 }), parcela(3, { valor: 20, fornecedorId: null })], { compras: { 9: "2026-12-20" } });
    expect([r.linhas.map((f) => [f.id, f.comprado]), r.total.comprado]).toEqual([[[1, 5000], [2, 3000], ["sem", 2000]], 10000]);
  });
  it("7. receita, convênio e conta de nota fiscal não entram", () => {
    expect(comprado([conta({ tipo: "receita" }), conta({ documentoFiscalId: 1 }), conta({ empresaConvenioId: 1 }), conta({ fechamentoConvenioId: 1 }), conta({ pagamentoId: 1 })])).toBe(0);
    expect(resumir([conta({ tipo: "receita" }), conta({ documentoFiscalId: 1 })]).linhas).toEqual([]);
  });
});

describe("período", () => {
  it("bordas do mês, do ano e das datas escolhidas", () => {
    const dias = ["2026-11-30", "2026-12-01", "2026-12-31", "2027-01-01"].map((data, i) => conta({ data, valor: 10 ** i }));
    expect(comprado(dias)).toBe(11000);
    expect(comprado(dias, { periodo: "periodo", ini: "2026-12-31", fim: "2027-01-01" })).toBe(110000);
    expect([intervaloDoResumo("tudo"), intervaloDoResumo("7", "", "", AGORA), intervaloDoResumo("periodo", "", "", AGORA)]).toEqual([[null, null], ["2026-12-21", "2026-12-27"], [null, "2026-12-27"]]);
  });
  it("às 23h30 de 31/12 em São Paulo ainda é dezembro, embora em UTC já seja janeiro", () => {
    expect(new Date(2026, 0, 1).getTimezoneOffset()).toBe(180); // o fuso dos testes é o de São Paulo
    const contas = [conta({ serieId: 5, data: "2026-12-31", vencimento: "2026-12-31" }), conta({ serieId: 5, data: "2027-01-01", vencimento: "2027-01-01", valor: 7 })];
    expect(resumir(contas, { agora: new Date("2027-01-01T02:30:00Z") }).total).toMatchObject({ comprado: 10000, vencido: 0, semana: 10700 });
    expect(resumir(contas, { agora: new Date("2027-01-01T03:00:00Z") }).total).toMatchObject({ comprado: 700, vencido: 10000, semana: 700 });
  });
});

describe("ranking", () => {
  it("quem se compra mais primeiro; empate divide a posição, em ordem alfabética; sem compra não tem posição", () => {
    const r = resumir([conta({ fornecedorId: 2 }), conta({ fornecedorId: 3 }), conta({ fornecedorId: 1, valor: 50 }), conta({ fornecedorId: null, valor: 900 }), conta({ fornecedorId: 4, data: "2025-01-01", vencimento: "2025-01-01" })]);
    expect(r.linhas.map((f) => [f.nome, f.posicao])).toEqual([["Área", 1], ["Beta", 1], ["Alfa", 3], ["Delta", null], ["Sem fornecedor", undefined]]);
    expect(r.linhas[3]).toMatchObject({ inativo: true, vencido: 10000, aPagar: 10000, comprado: 0 }); // inativo com dívida continua aparecendo
  });
  it("fornecedor fora da lista lida não some com o valor", () => {
    expect(resumir([conta({ fornecedorId: 77 })]).linhas).toMatchObject([{ id: 77, nome: "Fornecedor não encontrado", aPagar: 10000 }]);
  });
});

describe("bate com Contas a Pagar", () => {
  it("em cada fornecedor e no total, sem depender do período; Pago do mês é o Pago neste mês, com conta antiga sem dia", async () => {
    const dias = ["2026-11-30", "2026-12-01", "2026-12-26", "2026-12-27", "2027-01-03", "2027-01-04", null];
    banco.linhas = Array.from({ length: 2345 }, (_, i) => ({ id: i + 1, loja_id: 1, tipo: i % 11 ? "despesa" : "receita", status: ["pendente", "pago", "cancelado", "pendente"][i % 4], valor: (i % 997) + 0.1 + (i % 7) / 100,
      data: dias[i % 6], vencimento: dias[(i + 2) % 7], data_pagamento: i % 8 === 1 ? dias[i % 4] : null, fornecedor_id: [1, 2, 3, 4, null][i % 5], documento_fiscal_id: i % 13 ? null : 1 }));
    banco.pedidos = [];
    const contas = await fetchLancamentosCompletos(1);
    expect([contas.length, banco.pedidos]).toEqual([2345, [0, 1000, 2000]]); // a API entrega 1.000 por vez
    const cartoes = (filtro) => { const r = resumoDasContas(contas.filter((l) => l.tipo === "despesa" && !l.documentoFiscalId && passaNoFornecedor(l, filtro)), AGORA); return [r.abertas, r.vencidas, r.semana, r.pagasNoMes].map((x) => Math.round(x.valor * 100)); };
    const numeros = (f) => [f.aPagar, f.vencido, f.semana, f.pago];
    const mes = resumir(contas), tudo = resumir(contas, { periodo: "tudo" });
    expect(numeros(mes.total)).toEqual(cartoes(""));
    expect(mes.linhas).toHaveLength(5);
    for (const f of mes.linhas) {
      expect([f.id, ...numeros(f)]).toEqual([f.id, ...cartoes(String(f.id))]);
      expect(numeros(tudo.linhas.find((x) => x.id === f.id)).slice(0, 3)).toEqual(numeros(f).slice(0, 3));
    }
    for (const k of ["aPagar", "vencido", "semana", "pago", "comprado"]) {
      expect(mes.linhas.reduce((s, f) => s + f[k], 0)).toBe(mes.total[k]);
      expect(Number.isInteger(mes.total[k]) && mes.total[k] > 0).toBe(true);
    }
  });
  it("página que falha no meio derruba a leitura inteira: nunca soma pela metade", async () => {
    banco.erroNa = 1000;
    await expect(fetchLancamentosCompletos(1)).rejects.toMatchObject({ message: "caiu" });
    banco.erroNa = null;
  });
});

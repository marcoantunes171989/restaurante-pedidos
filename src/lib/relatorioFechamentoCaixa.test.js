import { describe, expect, it } from "vitest";
import { fimDoPeriodoCaixa, montarRelatorioFechamento } from "./relatorioFechamentoCaixa";

const FORMAS = [{ nome: "Dinheiro" }, { nome: "Pix" }];

describe("montarRelatorioFechamento", () => {
  it("resumo de vendas vem das entradas finalizar_pagamento (subtotal real, não um palpite)", () => {
    const auditoriaSessao = [
      { acao: "finalizar_pagamento", dados: { total: 100, subtotal: 120, descontoManual: 20, taxaValor: 0, tipoVenda: "mesa" } },
      { acao: "finalizar_pagamento", dados: { total: 50, subtotal: 50, cupom: "PROMO10", descontoCupom: 5, tipoVenda: "balcao" } },
    ];
    const movimentos = [
      { tipo: "venda", valor: 100, descricao: "Venda Dinheiro · Mesa 1" },
      { tipo: "venda", valor: 50, descricao: "Venda Pix · Balcão" },
    ];
    const r = montarRelatorioFechamento({ movimentos, valorAbertura: 0, formasPagamento: FORMAS, informados: {}, auditoriaSessao });

    expect(r.resumoVendas.vendasFinalizadas).toBe(2);
    expect(r.resumoVendas.totalProdutos).toBe(170);
    expect(r.resumoVendas.descontosManuais).toEqual({ qtd: 1, valor: 20 });
    expect(r.resumoVendas.cupons).toEqual({ qtd: 1, valor: 5 });
    expect(r.porTipo.salao).toBe(100);
    expect(r.porTipo.balcao).toBe(50);
  });

  it("retirada (externo sem endereço) e delivery (externo com endereço) não se misturam", () => {
    const auditoriaSessao = [
      { acao: "finalizar_pagamento", dados: { total: 30, subtotal: 30, tipoVenda: "retirada" } },
      { acao: "finalizar_pagamento", dados: { total: 40, subtotal: 40, tipoVenda: "delivery" } },
    ];
    const r = montarRelatorioFechamento({ movimentos: [], valorAbertura: 0, formasPagamento: FORMAS, informados: {}, auditoriaSessao });
    expect(r.porTipo.retirada).toBe(30);
    expect(r.porTipo.delivery).toBe(40);
  });

  it("movimento de dinheiro soma fundo + vendas em dinheiro + suprimentos - sangrias", () => {
    const movimentos = [
      { tipo: "venda", valor: 100, descricao: "Venda Dinheiro · Mesa 1" },
      { tipo: "suprimento", valor: 50, descricao: "Reforço", criadoEmISO: "2026-01-01T12:00:00Z" },
      { tipo: "sangria", valor: 30, descricao: "Cofre", criadoEmISO: "2026-01-01T15:00:00Z" },
    ];
    const r = montarRelatorioFechamento({ movimentos, valorAbertura: 200, formasPagamento: FORMAS, informados: {} });
    expect(r.movimentoDinheiro.esperadoNaGaveta).toBe(320); // 200 + 100 + 50 - 30
    expect(r.movimentoDinheiro.detalhe).toHaveLength(2);
  });

  it("conferência cruza informado (cego) com esperado (sistema), nunca o contrário", () => {
    const movimentos = [{ tipo: "venda", valor: 100, descricao: "Venda Dinheiro · Mesa 1" }];
    const r = montarRelatorioFechamento({
      movimentos, valorAbertura: 0, formasPagamento: FORMAS,
      informados: { Dinheiro: 95, Pix: 0 },
    });
    const dinheiro = r.conferencia.find((c) => c.forma === "Dinheiro");
    expect(dinheiro.esperado).toBe(100);
    expect(dinheiro.informado).toBe(95);
    expect(dinheiro.diferenca).toBe(-5);
    expect(r.quebraCaixa).toBe(-5);
  });

  it("finalizadora não informada (opcional) fica de fora do total e da quebra, sem virar falta", () => {
    const movimentos = [
      { tipo: "venda", valor: 100, descricao: "Venda Dinheiro · Mesa 1" },
      { tipo: "venda", valor: 50, descricao: "Venda Pix · Mesa 2" },
    ];
    const r = montarRelatorioFechamento({
      movimentos, valorAbertura: 0, formasPagamento: FORMAS,
      informados: { Dinheiro: 100 },
    });
    const pix = r.conferencia.find((c) => c.forma === "Pix");
    expect(pix.informada).toBe(false);
    expect(pix.informado).toBeNull();
    expect(pix.diferenca).toBeNull();
    expect(r.totalEsperado).toBe(100);
    expect(r.totalInformado).toBe(100);
    expect(r.quebraCaixa).toBe(0);
    expect(r.esperadoNaoConferido).toBe(50);
    expect(r.avisosCompensacao).toHaveLength(0);
  });

  it("informar zero é diferente de não informar: zero informado ainda gera diferença", () => {
    const movimentos = [{ tipo: "venda", valor: 50, descricao: "Venda Pix · Mesa 2" }];
    const r = montarRelatorioFechamento({
      movimentos, valorAbertura: 0, formasPagamento: FORMAS,
      informados: { Dinheiro: 0, Pix: 0 },
    });
    const pix = r.conferencia.find((c) => c.forma === "Pix");
    expect(pix.informada).toBe(true);
    expect(pix.diferenca).toBe(-50);
    expect(r.quebraCaixa).toBe(-50);
  });

  it("avisa quando duas diferenças se compensam (provável finalizadora errada)", () => {
    const movimentos = [
      { tipo: "venda", valor: 100, descricao: "Venda Dinheiro · Mesa 1" },
      { tipo: "venda", valor: 50, descricao: "Venda Pix · Mesa 2" },
    ];
    const r = montarRelatorioFechamento({
      movimentos, valorAbertura: 0, formasPagamento: FORMAS,
      informados: { Dinheiro: 90, Pix: 60 },
    });
    expect(r.avisosCompensacao).toHaveLength(1);
    expect(r.avisosCompensacao[0]).toMatch(/Dinheiro.*Pix|Pix.*Dinheiro/);
  });

  it("contagem de cédulas só aparece quando o operador usou a contagem (nunca inventada)", () => {
    const semContagem = montarRelatorioFechamento({ movimentos: [], valorAbertura: 0, formasPagamento: FORMAS, informados: {}, cedulasDinheiro: null });
    expect(semContagem.contagemDinheiro).toBeNull();

    const comContagem = montarRelatorioFechamento({ movimentos: [], valorAbertura: 0, formasPagamento: FORMAS, informados: {}, cedulasDinheiro: { 100: "2", moedas: "1,00" } });
    expect(comContagem.contagemDinheiro[100]).toBe(2);
    expect(comContagem.contagemDinheiro.moedas).toBe(1);
  });

  it("descontos acima do limite ficam agrupados por supervisor que autorizou", () => {
    const auditoriaSessao = [
      { acao: "aplicar_desconto", dados: { autorizadoPor: "Paulo Lima", valorNovo: 20 } },
      { acao: "aplicar_acrescimo", dados: { autorizadoPor: "Paulo Lima", valorNovo: 28 } },
      { acao: "aplicar_desconto", dados: { valorNovo: 5 } }, // sem autorizadoPor: dentro do limite, não entra
    ];
    const r = montarRelatorioFechamento({ movimentos: [], valorAbertura: 0, formasPagamento: FORMAS, informados: {}, auditoriaSessao });
    expect(r.repasses.porSupervisor["Paulo Lima"]).toEqual({ qtd: 2, valor: 48 });
  });

  it("itens cancelados e cancelamentos com supervisor são a mesma contagem (exclusão sempre pede PIN)", () => {
    const auditoriaSessao = [
      { acao: "excluir_produto_conta", dados: { valor: 58.9, autorizadoPor: "Ana" } },
    ];
    const r = montarRelatorioFechamento({ movimentos: [], valorAbertura: 0, formasPagamento: FORMAS, informados: {}, auditoriaSessao });
    expect(r.resumoVendas.itensCancelados).toEqual({ qtd: 1, valor: 58.9 });
    expect(r.repasses.cancelamentosComSupervisor).toBe(1);
  });

  it("vendas canceladas (pedido inteiro) busca o valor no próprio pedido, nunca inventa", () => {
    const auditoriaSessao = [{ acao: "cancelar", entidade: "pedido", dados: { pedido: "P1" } }];
    const orders = [{ id: "P1", items: [{ price: 10, quantity: 2 }] }];
    const r = montarRelatorioFechamento({ movimentos: [], valorAbertura: 0, formasPagamento: FORMAS, informados: {}, auditoriaSessao, orders });
    expect(r.resumoVendas.vendasCanceladas).toEqual({ qtd: 1, valor: 20 });
  });

  it("reimpressões de pré-conta contam as entradas imprimir_pre_conta da sessão", () => {
    const auditoriaSessao = [{ acao: "imprimir_pre_conta" }, { acao: "imprimir_pre_conta" }, { acao: "finalizar_pagamento", dados: {} }];
    const r = montarRelatorioFechamento({ movimentos: [], valorAbertura: 0, formasPagamento: FORMAS, informados: {}, auditoriaSessao });
    expect(r.repasses.reimpressoesPreConta).toBe(2);
  });

  it("notas em contingência contam à parte das emitidas normais", () => {
    const notasFiscais = [
      { status: "autorizado", criadoEm: "2026-01-01T10:00:00Z", contingencia: null },
      { status: "autorizado", criadoEm: "2026-01-01T11:00:00Z", contingencia: { prazo: "24h" } },
    ];
    const r = montarRelatorioFechamento({
      movimentos: [], valorAbertura: 0, formasPagamento: FORMAS, informados: {},
      notasFiscais, abertoEmISO: "2026-01-01T00:00:00Z", fechadoEmISO: "2026-01-02T00:00:00Z",
    });
    expect(r.notasFiscaisResumo.emitidas).toBe(2);
    expect(r.notasFiscaisResumo.contingencia).toBe(1);
  });
});

describe("fimDoPeriodoCaixa — relógio do computador atrasado em relação ao servidor", () => {
  // Caso real (HML 21/12/2026): abertura 10:15:31 (servidor), "agora" do navegador 10:15:03 (5 min atrás);
  // a venda e a NFC-e foram gravadas pelo servidor depois da abertura.
  const abertoEmISO = "2026-12-21T10:15:31.000Z";
  const agoraAtrasado = "2026-12-21T10:15:03.000Z";

  it("nunca termina antes da última coisa que o servidor gravou na sessão", () => {
    const fim = fimDoPeriodoCaixa({
      abertoEmISO, agoraISO: agoraAtrasado,
      referenciasISO: ["2026-12-21T10:18:37.254Z", "2026-12-21T10:18:45.383Z", null, "lixo"],
    });
    expect(fim).toBe("2026-12-21T10:18:45.383Z");
  });

  it("nunca termina antes da abertura, mesmo sem nenhuma venda", () => {
    expect(fimDoPeriodoCaixa({ abertoEmISO, agoraISO: agoraAtrasado })).toBe(abertoEmISO);
  });

  it("com o relógio certo, vale o agora", () => {
    const agora = "2026-12-21T10:30:00.000Z";
    expect(fimDoPeriodoCaixa({ abertoEmISO, agoraISO: agora, referenciasISO: ["2026-12-21T10:18:45.383Z"] })).toBe(agora);
  });

  it("a fita conta a venda e a NFC-e feitas depois do 'fechamento' do relógio atrasado", () => {
    const fechadoEmISO = fimDoPeriodoCaixa({ abertoEmISO, agoraISO: agoraAtrasado, referenciasISO: ["2026-12-21T10:18:45.383Z"] });
    const r = montarRelatorioFechamento({
      movimentos: [{ tipo: "venda", valor: 16.5, descricao: "Venda Dinheiro · Mesa 91" }],
      valorAbertura: 0, formasPagamento: FORMAS, informados: { Dinheiro: 16.5 },
      auditoriaSessao: [{ acao: "finalizar_pagamento", dados: { total: 16.5, subtotal: 15, taxaValor: 1.5, tipoVenda: "mesa" } }],
      notasFiscais: [{ status: "autorizado", criadoEm: "2026-12-21T10:18:45.383Z" }],
      abertoEmISO, fechadoEmISO,
    });
    expect(r.notasFiscaisResumo.emitidas).toBe(1);
    expect(r.porTipo.salao).toBe(16.5);
  });
});

import { describe, expect, it } from "vitest";
import {
  alterarDaConta, avisoDoConvenio, daConta, dadosDoAutorizador, dinheiroAposSangria, ESTILO_RAIZ_PDV, fidelidadeDaConta,
  horaDaUltimaSangria, idsAindaEmAberto, impressorasAutomaticas, indicadoresDoPainel, mensagemClienteDoCaixa, numeroDoCaixa,
  numerosDeMesasOcupadas, pontosAGanhar, proximoItemEmFoco,
} from "./pdvPainelCaixa";
import {
  desfechoDaReemissao, extrasDoCupomFiscal, mesclarVinculosFiscais, motivoSemPagamentoParcial, numeroDoCupomInterno,
  planoDeParcelasAGuardar, proximaAcaoDoFechar, textoDaNota,
} from "./pdvFechamentoApoio";

describe("estado por conta", () => {
  it("daConta devolve o valor da conta ou o padrão", () => {
    expect(daConta({ a: [1] }, { key: "a" }, [])).toEqual([1]);
    expect(daConta({ a: [1] }, { key: "b" }, [])).toEqual([]);
    expect(daConta({ a: 0 }, { key: "a" }, null)).toBeNull();
    expect(daConta({ a: 1 }, null, {})).toEqual({});
  });
  it("alterarDaConta troca só a chave pedida", () => {
    const antes = { a: [1], b: [2] };
    expect(alterarDaConta("a", (l) => [...(l || []), 9])(antes)).toEqual({ a: [1, 9], b: [2] });
    expect(alterarDaConta("c", (l) => (l || []).length)(antes)).toEqual({ a: [1], b: [2], c: 0 });
    expect(antes).toEqual({ a: [1], b: [2] });
  });
  it("dadosDoAutorizador só existe com supervisor", () => {
    expect(dadosDoAutorizador(null)).toEqual({});
    expect(dadosDoAutorizador({ nome: "Ana", id: 7 })).toEqual({ autorizadoPor: "Ana", autorizadoPorId: 7 });
  });
  it("idsAindaEmAberto descarta pagos, cancelados e desconhecidos", () => {
    const pedidos = [{ id: 1 }, { id: 2, paymentStatus: "paid" }, { id: 3, status: "cancelled" }];
    expect(idsAindaEmAberto([1, 2, 3, 4], pedidos)).toEqual([1]);
  });
});

describe("fidelidade e convênio", () => {
  const fid = { ativo: true, pontosPorReal: 50, valorPorPonto: 0.1, saldoPorTelefone: { "11999990000": 200, "(11) 98888-0000": 80 } };
  it("fidelidadeDaConta usa o saldo pelo telefone da conta ou só dígitos", () => {
    const a = fidelidadeDaConta(fid, { telefone: "11999990000", cliente: "Zé" });
    expect(a).toMatchObject({ ativa: true, telefone: "11999990000", pontosPorReal: 50, valorPorPonto: 0.1, clienteIdentificado: true, saldo: 200, saldoEmReais: 4 });
    expect(fidelidadeDaConta(fid, { telefone: "(11) 98888-0000" }).saldo).toBe(80);
    expect(fidelidadeDaConta(fid, { telefone: "(11) 99999-0000" }).saldo).toBe(200);
  });
  it("sem fidelidade ou sem conta, nada de saldo e padrões de pontos", () => {
    expect(fidelidadeDaConta(null, null)).toMatchObject({ ativa: false, telefone: "", pontosPorReal: 100, valorPorPonto: 0, clienteIdentificado: false, saldo: 0 });
    expect(fidelidadeDaConta({ ativo: false, saldoPorTelefone: { 1: 5 } }, { telefone: "1" }).saldo).toBe(0);
  });
  it("pontosAGanhar é zero sem fidelidade, telefone ou valor por ponto", () => {
    const base = { conta: { pedidos: [] }, recebido: 10, totalCobrar: 10, taxaEntrega: 0, pontosUsados: 0, taxaServico: { enabled: false } };
    expect(pontosAGanhar({ ...base, ativa: false, telefone: "1", valorPorPonto: 1 })).toBe(0);
    expect(pontosAGanhar({ ...base, ativa: true, telefone: "", valorPorPonto: 1 })).toBe(0);
    expect(pontosAGanhar({ ...base, ativa: true, telefone: "1", valorPorPonto: 0 })).toBe(0);
  });
  it("avisoDoConvenio", () => {
    const clientes = [{ telefone: "(11) 9", empresaConvenioId: 3 }, { telefone: "22", empresaConvenioId: null }];
    const convenio = { tipo: "convenio" };
    expect(avisoDoConvenio({ forma: { tipo: "pix" }, telefone: "", clientes })).toBeNull();
    expect(avisoDoConvenio({ forma: convenio, telefone: "", clientes })).toBe("Identifique o cliente desta conta para usar Convênio.");
    expect(avisoDoConvenio({ forma: convenio, telefone: "119", clientes })).toBeNull();
    expect(avisoDoConvenio({ forma: convenio, telefone: "22", clientes })).toBe("Este cliente não está vinculado a uma empresa conveniada.");
    expect(avisoDoConvenio({ forma: convenio, telefone: "33", clientes })).toBe("Este cliente não está vinculado a uma empresa conveniada.");
  });
  it("mensagemClienteDoCaixa respeita a prioridade", () => {
    expect(mensagemClienteDoCaixa({ avisoConvenio: "x", avisoCliente: { texto: "y" }, conta: {}, clienteIdentificado: false }))
      .toEqual({ texto: "x", tom: "text-[var(--pp-warning-text)]", acao: "convenio" });
    expect(mensagemClienteDoCaixa({ avisoConvenio: null, avisoCliente: { texto: "y" }, conta: {}, clienteIdentificado: false })).toEqual({ texto: "y" });
    expect(mensagemClienteDoCaixa({ avisoConvenio: null, avisoCliente: null, conta: {}, clienteIdentificado: false }))
      .toEqual({ texto: "Cliente não identificado — sem pontos nesta compra", tom: "text-[var(--pp-text-muted)]" });
    expect(mensagemClienteDoCaixa({ avisoConvenio: null, avisoCliente: null, conta: null, clienteIdentificado: false })).toBeNull();
    expect(mensagemClienteDoCaixa({ avisoConvenio: null, avisoCliente: null, conta: {}, clienteIdentificado: true })).toBeNull();
  });
});

describe("impressoras e painel", () => {
  it("impressorasAutomaticas separa por finalidade e ignora inativas ou sem impressão automática", () => {
    const lista = [
      { id: 1, ativo: true, imprimeVendaBalcao: true },
      { id: 2, ativo: false, imprimeVendaBalcao: true },
      { id: 3, imprimeComprovante: true, impressaoAuto: false },
      { id: 4, imprimeNfce: true, imprimeNfe: true },
    ];
    const r = impressorasAutomaticas(lista);
    expect(r.vendaBalcao.map((i) => i.id)).toEqual([1]);
    expect(r.comprovante).toEqual([]);
    expect(r.nfce.map((i) => i.id)).toEqual([4]);
    expect(r.nfe.map((i) => i.id)).toEqual([4]);
  });
  it("indicadoresDoPainel e mesas ocupadas", () => {
    const contasAbertas = [
      { mesa: "Mesa 02", solicitada: true }, { mesa: "Mesa 02" }, { mesa: "Mesa 5", situacao: "pagamento" },
      { mesa: "EXT-1", externo: true, solicitada: true }, { mesa: "Balcão", comandas: ["H-1"] },
    ];
    const mesasPainel = [{ status: "livre" }, { status: "ocupada" }, { status: "livre" }];
    const pagosHoje = [{ table: "Mesa 1" }, { table: "Mesa 1" }, { table: "Externo", command: "EXT-9" }, { table: "Mesa 3" }];
    expect(indicadoresDoPainel({ contasAbertas, mesasPainel, pagosHoje })).toEqual({
      mesasDisponiveis: 2, mesasOcupadas: 3, pagamentoPendente: 3, pagamentoFinalizado: 2,
    });
    expect(numerosDeMesasOcupadas(contasAbertas)).toEqual([2, 2, 5]);
  });
});

describe("sangria e foco", () => {
  it("horaDaUltimaSangria", () => {
    expect(horaDaUltimaSangria([])).toBe("");
    expect(horaDaUltimaSangria([{ criadoEmISO: null }])).toBe("");
    expect(horaDaUltimaSangria([{ criadoEmISO: "2026-12-16T15:30:00" }])).toBe("15:30");
    expect(horaDaUltimaSangria([{ createdAtISO: "2026-12-16T08:05:00" }])).toBe("08:05");
  });
  it("numeroDoCaixa e dinheiroAposSangria", () => {
    expect(numeroDoCaixa({ id: 12345 })).toBe("45");
    expect(numeroDoCaixa({ id: 7 })).toBe("07");
    expect(numeroDoCaixa({})).toBe("");
    expect(numeroDoCaixa(null)).toBe("");
    expect(dinheiroAposSangria(100.1, 40.05)).toBe(60.05);
    expect(dinheiroAposSangria(10, 50)).toBe(0);
  });
  it("proximoItemEmFoco anda entre os itens sem sair da lista", () => {
    const itens = [{ key: "a" }, { key: "b" }, { key: "c" }];
    expect(proximoItemEmFoco(itens, null, "ArrowDown")).toBe("a");
    expect(proximoItemEmFoco(itens, null, "ArrowUp")).toBe("c");
    expect(proximoItemEmFoco(itens, "a", "ArrowDown")).toBe("b");
    expect(proximoItemEmFoco(itens, "c", "ArrowDown")).toBe("c");
    expect(proximoItemEmFoco(itens, "a", "ArrowUp")).toBe("a");
    expect(proximoItemEmFoco(itens, "zzz", "ArrowDown")).toBe("a");
    expect(proximoItemEmFoco([], null, "ArrowDown")).toBeNull();
  });
  it("estilo da raiz respeita as áreas seguras", () => {
    expect(ESTILO_RAIZ_PDV).toEqual({
      height: "100dvh", maxHeight: "100dvh", paddingTop: "env(safe-area-inset-top)",
      paddingLeft: "env(safe-area-inset-left)", paddingRight: "env(safe-area-inset-right)",
    });
  });
});

describe("fechamento e emissão", () => {
  it("proximaAcaoDoFechar", () => {
    expect(proximaAcaoDoFechar({ conta: null, podeFechar: true, passo: 2 })).toBe("sem-conta");
    expect(proximaAcaoDoFechar({ conta: {}, podeFechar: false, passo: 2 })).toBe("pagar");
    expect(proximaAcaoDoFechar({ conta: {}, podeFechar: true, passo: 0 })).toBe("avancar");
    expect(proximaAcaoDoFechar({ conta: {}, podeFechar: true, passo: 1 })).toBe("avancar");
    expect(proximaAcaoDoFechar({ conta: {}, podeFechar: true, passo: 2 })).toBe("fechar");
  });
  it("mesclarVinculosFiscais", () => {
    const produtos = [{ id: 1, ncm: null }, { id: "2" }, { id: 3 }];
    expect(mesclarVinculosFiscais(produtos, [])).toBe(produtos);
    expect(mesclarVinculosFiscais(produtos, [{ id: 1, ncm: "123" }, { id: 2, cfop: "5102" }])).toEqual([{ id: 1, ncm: "123" }, { id: 2, cfop: "5102" }, { id: 3 }]);
  });
  it("desfechoDaReemissao e textoDaNota", () => {
    expect(textoDaNota({ titulo: "T", detalhe: "D" })).toBe("T: D");
    expect(textoDaNota({ titulo: "T" })).toBe("T");
    expect(desfechoDaReemissao({ estado: "autorizada", titulo: "Nota autorizada" }))
      .toEqual({ sairDaFila: true, geradaComSucesso: true, tipo: "success", mensagem: "Nota autorizada. Confira em Notas emitidas." });
    expect(desfechoDaReemissao({ estado: "rejeitada", documentoId: 5, titulo: "Rejeitada", detalhe: "CNPJ" }))
      .toEqual({ sairDaFila: true, geradaComSucesso: false, tipo: "error", mensagem: "Rejeitada: CNPJ. A nota está em Notas emitidas." });
    expect(desfechoDaReemissao({ estado: "erro", documentoId: 5, titulo: "Rejeitada" }).mensagem).toBe("Rejeitada. A nota está em Notas emitidas.");
    expect(desfechoDaReemissao({ estado: "pendente", titulo: "Pendente", detalhe: "SEFAZ fora" }))
      .toEqual({ sairDaFila: false, geradaComSucesso: false, tipo: "error", mensagem: "Pendente: SEFAZ fora" });
  });
  it("motivoSemPagamentoParcial segue a ordem das recusas", () => {
    const ok = { conta: {}, pedidos: [1], caixaAberto: {}, restante: 5 };
    expect(motivoSemPagamentoParcial(ok)).toBeNull();
    expect(motivoSemPagamentoParcial({ ...ok, conta: null })).toBe("Selecione uma conta com produtos.");
    expect(motivoSemPagamentoParcial({ ...ok, pedidos: [] })).toBe("Selecione uma conta com produtos.");
    expect(motivoSemPagamentoParcial({ ...ok, conta: { multiPagamento: true }, caixaAberto: null })).toContain("Pagar vários");
    expect(motivoSemPagamentoParcial({ ...ok, caixaAberto: null, restante: 0 })).toBe("Abra o caixa para receber um pagamento parcial.");
    expect(motivoSemPagamentoParcial({ ...ok, restante: 0.001 })).toBe("Conta já quitada. Feche a conta para concluir.");
  });
  it("planoDeParcelasAGuardar limita cada parcela ao que falta", () => {
    const parcelas = [{ id: "a", valor: 30 }, { id: "b", valor: "50" }, { id: "c", valor: 20 }];
    const plano = planoDeParcelasAGuardar({ parcelas, totalCobrar: 100, jaGravadas: [{ valor: 40 }, { valor: "x" }] });
    expect(plano.map((p) => p.valor)).toEqual([30, 30, 0]);
    expect(planoDeParcelasAGuardar({ parcelas, totalCobrar: 10, jaGravadas: [{ valor: 50 }] }).map((p) => p.valor)).toEqual([0, 0, 0]);
  });
  it("cupom interno e extras fiscais", () => {
    expect(numeroDoCupomInterno("PAG-12345678")).toBe("345678");
    expect(numeroDoCupomInterno("abc")).toBe("abc");
    expect(numeroDoCupomInterno("")).toBe("");
    expect(numeroDoCupomInterno(undefined)).toBe("");
    expect(extrasDoCupomFiscal({ operadorCaixa: { nome: "Caixa", codigo: "C1" }, usuario: { name: "U", id: 9 }, codigoVenda: "PAG-123456789" }))
      .toEqual({ pdv: "PDV-CAIXA", operadorNome: "Caixa", operadorCodigo: "C1", numeroCupom: "456789" });
    expect(extrasDoCupomFiscal({ operadorCaixa: null, usuario: { name: "U", id: 9 }, codigoVenda: null }))
      .toEqual({ pdv: "PDV-CAIXA", operadorNome: "U", operadorCodigo: "9", numeroCupom: "" });
    expect(extrasDoCupomFiscal({ operadorCaixa: null, usuario: null, codigoVenda: undefined }))
      .toEqual({ pdv: "PDV-CAIXA", operadorNome: "", operadorCodigo: "", numeroCupom: "" });
  });
});

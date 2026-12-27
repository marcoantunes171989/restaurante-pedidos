import { describe, expect, it } from "vitest";
import {
  PERIODOS_DAS_CONTAS, diaNaLista, faixaDaConta, gruposPorVencimento, intervaloDasContas, movimentoDoPeriodo, noIntervalo,
  planilhaDosLancamentos, resumoDasContas, textoDoVencimento,
} from "./contas.js";
import { gerarCsv } from "./relatorios/exportacao.js";
import { rotuloPeriodoSelecionado } from "./periodos.js";

const AGORA = new Date(2026, 11, 26, 22, 30);
const conta = (vencimento, extra) => ({ id: vencimento, tipo: "despesa", status: "pendente", data: "2026-12-01", vencimento, valor: 10, descricao: "Conta", categoria: "Aluguel", ...extra });

describe("contas por vencimento", () => {
  it("vence hoje não é vencida, e sem vencimento não fica vencida", () => {
    expect(["2026-12-25", "2026-12-26", "2027-01-02", "2027-01-03", null].map((v) => faixaDaConta(conta(v), AGORA)))
      .toEqual(["vencidas", "semana", "semana", "depois", "sem"]);
  });

  it("agrupa na ordem em que vencem, com o total de cada grupo", () => {
    const g = gruposPorVencimento([conta(null, { id: "s" }), conta("2027-02-01"), conta("2026-12-20"), conta("2026-12-02", { valor: 5 }), conta("2026-12-28")], AGORA);
    expect(g.map((x) => [x.id, x.total, x.linhas.map((l) => l.id)])).toEqual([
      ["vencidas", 15, ["2026-12-02", "2026-12-20"]], ["semana", 10, ["2026-12-28"]], ["depois", 10, ["2027-02-01"]], ["sem", 10, ["s"]],
    ]);
  });

  it("os cartões somam as pendentes e o que foi pago no mês do pagamento", () => {
    const r = resumoDasContas([
      conta("2026-12-20"), conta("2026-12-26", { valor: 7 }), conta("2026-12-30"), conta("2027-03-01"), conta(null), conta("2026-12-01", { status: "cancelado" }),
      conta("2026-11-30", { status: "pago", data: "2026-11-10", dataPagamento: "2026-12-05", valor: 3 }), conta("2026-12-10", { status: "pago", dataPagamento: "2026-11-30" }),
    ], AGORA);
    expect(r).toEqual({ vencidas: { qtd: 1, valor: 10 }, semana: { qtd: 2, valor: 17 }, hoje: 7, abertas: { qtd: 5, valor: 47 }, pagasNoMes: { qtd: 1, valor: 3 } });
  });

  it("escreve o prazo por extenso", () => {
    expect(["2026-12-20", "2026-12-25", "2026-12-26", "2026-12-27", "2026-12-31", null].map((v) => textoDoVencimento(conta(v), AGORA)))
      .toEqual(["Venceu há 6 dias", "Venceu ontem", "Vence hoje", "Vence amanhã", "Vence em 5 dias", ""]);
    expect(textoDoVencimento(conta("2026-12-20", { status: "pago" }), AGORA)).toBe("");
  });
});

describe("período", () => {
  it("o mês das contas vai até o último dia, vira o ano e aceita lado aberto", () => {
    expect(intervaloDasContas("mes", "", "", AGORA)).toEqual(["2026-12-01", "2026-12-31"]);
    expect(intervaloDasContas("proximo", "", "", AGORA)).toEqual(["2027-01-01", "2027-01-31"]);
    expect(intervaloDasContas("proximo", "", "", new Date(2027, 0, 31))).toEqual(["2027-02-01", "2027-02-28"]);
    expect(intervaloDasContas("periodo", "2027-01-05", "")).toEqual(["2027-01-05", null]);
    expect([noIntervalo("2027-05-01", ["2027-01-05", null]), noIntervalo(null, ["2027-01-05", null]), noIntervalo(null, [null, null])]).toEqual([true, false, true]);
    expect(rotuloPeriodoSelecionado("proximo", "", "", PERIODOS_DAS_CONTAS)).toBe("Próximo mês");
    expect(rotuloPeriodoSelecionado("periodo", "2027-01-05", "", PERIODOS_DAS_CONTAS)).toBe("05/01/2027 a fim");
  });

  it("conta paga vale no dia do pagamento; pendente, no vencimento ou na data do lançamento", () => {
    expect(diaNaLista(conta("2026-12-20", { status: "pago", dataPagamento: "2026-12-22" }), true)).toBe("2026-12-22");
    expect([diaNaLista(conta("2026-12-20"), true), diaNaLista(conta("2026-12-20")), diaNaLista(conta(null), true)]).toEqual(["2026-12-20", "2026-12-01", null]);
  });
});

describe("movimentoDoPeriodo", () => {
  const venda = (dia, extra) => ({ createdAtISO: `${dia}T15:00:00Z`, items: [{ price: 100, quantity: 1 }], cobrado: { total: 100, taxa: 0, convenio: 80, pagamentoId: 1 }, ...extra });
  const dezembro = [new Date(2026, 11, 1), new Date(2026, 11, 31, 23, 59, 59)];
  const pago = (extra) => conta(null, { status: "pago", ...extra });

  it("conta o convênio só quando é recebido e não repete a nota fiscal", () => {
    const lancs = [
      pago({ dataPagamento: "2026-12-05", valor: 30 }), pago({ dataPagamento: "2026-11-30", valor: 999 }),
      pago({ tipo: "receita", valor: 7 }), pago({ tipo: "receita", valor: 999, documentoFiscalId: "x" }), conta("2026-12-20", { valor: 999 }),
      pago({ tipo: "receita", valor: 80, empresaConvenioId: 7, pagamentoId: 1, dataPagamento: "2026-12-31" }),
      pago({ tipo: "receita", valor: 999, empresaConvenioId: 7, pagamentoId: 2 }),
    ];
    expect(movimentoDoPeriodo([venda("2026-12-10"), venda("2026-11-10", { cobrado: { total: 50, taxa: 0 } })], lancs, dezembro))
      .toEqual({ vendas: 20, cartao: 0, convenio: 80, outras: 7, despesas: 30, sobra: 77, convenioNaoConferido: false });
  });

  it("convênio de venda do mês passado, recebido agora, entra neste mês", () => {
    const m = movimentoDoPeriodo([venda("2026-11-10")], [pago({ tipo: "receita", valor: 80, empresaConvenioId: 7, pagamentoId: 1, dataPagamento: "2026-12-02" })], dezembro);
    expect([m.vendas, m.convenio, m.sobra]).toEqual([0, 80, 80]);
  });
});

describe("convênio sem a parte informada", () => {
  it("soma a venda inteira e avisa; título cancelado não avisa", () => {
    const venda = { createdAtISO: "2026-12-10T15:00:00Z", items: [{ price: 100, quantity: 1 }], cobrado: { total: 100, taxa: 0 } };
    const titulo = (status) => conta(null, { tipo: "receita", status, data: "2026-12-10", empresaConvenioId: 7, pagamentoId: 1, valor: 80 });
    expect(["pendente", "cancelado"].map((s) => { const m = movimentoDoPeriodo([venda], [titulo(s)]); return [m.vendas, m.convenioNaoConferido]; })).toEqual([[100, true], [100, false]]);
  });
});

describe("planilha", () => {
  it("abre no Excel com vírgula decimal, ponto e vírgula na descrição e sem fórmula", () => {
    const csv = gerarCsv(...planilhaDosLancamentos([
      conta("2027-01-05", { descricao: 'Gás; troca "P13"', valor: 1234.5 }),
      conta(null, { descricao: "=1+1", valor: 0.1 + 0.2, tipo: "receita", status: "cancelado", motivoCancelamento: "Em dobro\nconferido" }),
    ])).split("\r\n");
    expect(csv[1]).toBe('01/12/2026;"Gás; troca ""P13""";Despesa;Aluguel;1234,5;Pendente;;05/01/2027;;;');
    expect(csv[2]).toBe("01/12/2026;'=1+1;Receita;Aluguel;0,3;Cancelado;;;;Em dobro conferido;");
    expect(csv).toHaveLength(3);
  });

  it("com fornecedores, ganha duas colunas no fim, e nome iniciado por = não vira fórmula", () => {
    const nomes = { 1: "=HYPERLINK(1)", 2: "Distribuidora" };
    const csv = gerarCsv(...planilhaDosLancamentos([conta("2027-01-05", { fornecedorId: 1 }), conta("2027-01-05", { fornecedorId: 2, serieId: 9, parcela: 1, parcelas: 3 }), conta("2027-01-05"), conta("2027-01-05", { tipo: "receita" })],
      { nomeDe: (l) => nomes[l.fornecedorId], compras: { 9: "2026-12-20" } })).split("\r\n");
    expect(csv.map((l) => l.split(";").slice(11).join(";"))).toEqual(["Fornecedor;Data da compra", "'=HYPERLINK(1);", "Distribuidora;20/12/2026", "Sem fornecedor;", ";"]);
  });

  it("texto que começa com menos e número não vira fórmula; número negativo continua número", () => {
    expect(gerarCsv(["-2+3+cmd|' /C calc'!A0", "-12,50", -3.5], [])).toBe("'-2+3+cmd|' /C calc'!A0;-12,50;-3,5");
  });
});

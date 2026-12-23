import { describe, expect, it, vi } from "vitest";
import { dadosDeExemplo } from "./dadosDeExemplo.js";
import { blocosDoPeriodo, contasPorVencimento, janelaDoPeriodo, montarDadosDoDashboard, motivoDoCancelamento } from "./dadosDoDashboard.js";
import { montarVisual } from "./modeloVisual.js";
import { lerNotasDesde } from "../../../lib/fiscal/notasFiscais.js";
import { buscarNotas } from "./useDadosAoVivo.js";

const AGORA = new Date(2026, 11, 23, 22, 0); // quarta-feira
const em = (dia, hora = 12, mes = 11) => new Date(2026, mes, dia, hora).toISOString();
const pedido = (dia, extra = {}) => ({
  id: `${dia}-${Math.random()}`, createdAtISO: em(dia), paymentStatus: "paid", status: "delivered", table: "Mesa 1",
  items: [{ name: "X", price: 100, quantity: 1 }], cobrado: { total: 100, taxa: 0 }, ...extra,
});
const montar = (extra) => montarDadosDoDashboard({ agora: AGORA, periodo: "7", ...extra });
const nota = (id, extra = {}) => ({ id, modelo: 65, status: "autorizado", ambiente: "producao", criadoEm: em(22), valorTotal: 10, tpEmis: 1, ...extra });
const lanc = (extra) => ({ tipo: "despesa", status: "pago", categoria: "Aluguel", valor: 10, data: "2026-12-22", ...extra });
const ui = { tip: null, hi: -1, periodos: [], sobre: () => {}, sair: () => {}, irPara: () => {} };

describe("dados do Dashboard", () => {
  it("horas viram média por dia do período", () => {
    const d = montar({ orders: [pedido(22), pedido(23)] });
    expect(d.horas).toEqual([{ rotulo: "12h", valor: 200 / 7 }]);
  });

  it("o mapa de calor divide pelas vezes que o dia da semana ocorreu", () => {
    const d = montarDadosDoDashboard({ agora: AGORA, periodo: "15", orders: [pedido(23), pedido(16)] });
    const quarta = d.calor.linhas.find((l) => l.dia === "Qua");
    expect(quarta.valores).toEqual([2 / 3]); // 2 pedidos em 3 quartas (9, 16 e 23/12)
  });

  it("blocos: diário até 7 dias, de 3 em 3, de 5 em 5 e por mês, nunca mais de 12", () => {
    const blocos = (periodo, ini = "", fim = "") => blocosDoPeriodo(janelaDoPeriodo({ periodo, ini, fim, agora: AGORA }));
    expect(blocos("7")).toHaveLength(7);
    expect(blocos("15")).toHaveLength(5);
    expect(blocos("30")).toHaveLength(6);
    expect(blocos("periodo", "2026-10-01", "2026-12-23").map((b) => b.rotulo)).toEqual(["out/26", "nov/26", "dez/26"]);
    expect(blocos("periodo", "2023-01-01").length).toBeLessThanOrEqual(12);
  });

  it("cliente novo é o do primeiro pedido da vida; depois é recorrente", () => {
    const d = montar({ orders: [pedido(1, { customer: "Ana" }), pedido(22, { customer: "Ana" }), pedido(22, { customer: "Bia" }), pedido(23, { customer: "Bia" }), pedido(23, { customer: "Bia" })] });
    const [dia22, dia23] = d.clientes.slice(-2);
    expect([dia22.novos, dia22.recorrentes]).toEqual([1, 1]);
    expect([dia23.novos, dia23.recorrentes]).toEqual([0, 1]);
  });

  it("agrupa os motivos de cancelamento", () => {
    expect(motivoDoCancelamento("Erro no pedido — autorizado por Maria")).toBe("Erro no pedido");
    expect(motivoDoCancelamento("cliente foi embora")).toBe("Outro");
    expect(motivoDoCancelamento(null)).toBe("Não informado");
  });

  it("separa as contas por faixa de vencimento e ignora o que passa de 30 dias", () => {
    const aberta = (vencimento, extra) => lanc({ status: "pendente", vencimento, ...extra });
    const faixas = contasPorVencimento([
      aberta("2026-12-22"), aberta("2026-12-23"), aberta("2026-12-30"), aberta("2026-12-31"),
      aberta("2027-01-08", { tipo: "receita" }), aberta("2027-03-01"), aberta("2026-12-23", { documentoFiscalId: 9 }),
    ], AGORA);
    expect(faixas.map((f) => [f.receber, f.pagar])).toEqual([[0, 10], [0, 10], [0, 10], [0, 10], [10, 0]]);
  });

  it("o lucro não desconta os insumos duas vezes e o fluxo não soma venda repetida", () => {
    const lancamentos = [
      lanc({ categoria: "Insumos", valor: 30 }), lanc({ categoria: "Impostos", valor: 5 }), lanc({ valor: 20 }),
      lanc({ tipo: "receita", valor: 7 }), lanc({ tipo: "receita", valor: 999, pagamentoId: 1 }),
    ];
    const d = montar({ orders: [pedido(22)], products: [{ name: "X", cost: 40 }], financeiro: { situacao: "ok", lancamentos } });
    expect(d.resultado).toEqual({ receita: 100, produtos: 40, impostos: 5, taxas: null, despesas: 20 });
    expect(d.despesas.map((x) => x.rotulo)).toEqual(["Insumos", "Aluguel", "Impostos"]);
    const dia22 = d.fluxo[d.fluxo.length - 2];
    expect([dia22.entradas, dia22.saidas]).toEqual([107, 55]);
  });

  it("avisa quando o lucro só tem custo de parte das vendas", () => {
    const d = montar({ orders: [pedido(22, { items: [{ name: "X", price: 60, quantity: 1 }, { name: "Y", price: 40, quantity: 1 }] })], products: [{ name: "X", cost: 10 }] });
    expect(d.rodape).toContain("custo de 60% das vendas");
  });

  it("notas: só as do ambiente, sem as descartadas, com cada pendência contada uma vez", () => {
    const notas = [
      nota(1), nota(2, { status: "cancelado" }), nota(3, { status: "descartado" }), nota(4, { ambiente: "homologacao" }),
      nota(5, { status: "contingencia", tpEmis: 9 }), nota(6, { status: "erro" }), nota(7, { status: "rejeitado", modelo: 55 }),
    ];
    const d = montar({ orders: [pedido(22)], fiscal: { situacao: "ok", notas, ambiente: "producao" } });
    expect(d.notas).toEqual({ emitidas: 5, autorizadas: 2 });
    expect(d.pendencias.map((p) => p.qtd)).toEqual([1, 1, 1]);
    expect(d.notasDia[d.notasDia.length - 2]).toMatchObject({ nfce: 4, nfe: 1 });
    expect(d.cobertura).toEqual({ nfce: 10, nfe: 0, total: 100 });
  });

  it("em Hoje, a nota emitida numa hora sem venda também ganha coluna", () => {
    const d = montarDadosDoDashboard({ agora: AGORA, periodo: "hoje", orders: [pedido(23)], fiscal: { situacao: "ok", ambiente: "producao", notas: [nota(1, { criadoEm: em(23, 15) })] } });
    expect(d.serie.map((p) => p.rotulo)).toEqual(["12h", "15h"]);
    expect(d.notasDia.map((x) => x.nfce)).toEqual([0, 1]);
  });

  it("lê mais de 200 notas até cobrir o período e diz quando não deu", async () => {
    const banco = Array.from({ length: 450 }, (_, i) => ({ id: i, criado_em: new Date(AGORA - i * 3600e3).toISOString() }));
    const supabase = { rpc: vi.fn(async (_n, p) => ({ data: { documentos: banco.filter((d) => !p.p_antes || d.criado_em < p.p_antes).slice(0, p.p_limite) } })) };
    const tudo = await lerNotasDesde(supabase, 1, null);
    expect([tudo.notas.length, tudo.coberto]).toEqual([450, true]);
    expect((await lerNotasDesde(supabase, 1, null, 200)).coberto).toBe(false);
    expect((await lerNotasDesde(supabase, 1, new Date(AGORA - 100 * 3600e3))).notas).toHaveLength(200);
  });

  it("sem dados, todo cartão mostra mensagem e nada vira NaN", () => {
    for (const periodo of ["hoje", "30", "tudo"]) {
      const d = montarDadosDoDashboard({ agora: AGORA, periodo, financeiro: { situacao: "ok", lancamentos: [] } });
      const v = montarVisual(d, ui);
      expect(Object.keys(v.vazio).length).toBeGreaterThanOrEqual(19); // o 20º (cobertura) também, pois total = 0
      expect(JSON.stringify(v)).not.toContain("NaN");
    }
  });
});

describe("desenho com os dados de exemplo (valores do mockup)", () => {
  it("30 dias", () => {
    const v = montarVisual(dadosDeExemplo(30), ui);
    expect([v.total, v.cresc, v.metaPct, v.pedidos, v.autPct]).toEqual(["R$ 130.866", "↑ 9,5%", "87%", "3.471", "99,2%"]);
    expect(v.dre.at(-1).v).toBe("35,3 mil");
    expect(v.vazio).toEqual({});
  });
  it("7 dias", () => {
    const v = montarVisual(dadosDeExemplo(7), ui);
    expect([v.total, v.pedidos]).toEqual(["R$ 31.907", "852"]);
  });
});

describe("meta do período", () => {
  const agora = new Date(2026, 11, 23, 15, 0, 0);
  const metas = { situacao: "ok", valores: [{ mes: "2026-12", valor: 31000 }] };
  const montar = (extra) => montarDadosDoDashboard({ periodo: "mes", agora, metas, ...extra });

  it("soma a meta só dos dias já decorridos do período", () => {
    expect(montar().meta).toBe(23000);
    expect(montar({ periodo: "hoje" }).meta).toBe(1000);
  });
  it("explica quando não há como comparar", () => {
    expect(montar({ periodo: "tudo" })).toMatchObject({ meta: null, avisos: { meta: "Escolha um período para comparar com a meta." } });
    expect(montar({ periodo: "30" })).toMatchObject({ meta: null, avisos: { meta: "Há mês sem meta neste período." } });
    expect(montar({ metas: { situacao: "erro" } }).avisos.meta).toBe("Não foi possível carregar a meta.");
  });
});

describe("atualização ao vivo", () => {
  const banco = (lista) => ({ rpc: vi.fn(async (_n, p) => ({ data: { documentos: lista.slice(0, p.p_limite) } })) });
  const linha = (id, status) => ({ id, status, modelo: 65, ambiente: "producao", criado_em: new Date(AGORA - id * 1000).toISOString() });

  it("relê só as notas recentes e troca a que mudou de situação", async () => {
    const antigas = Array.from({ length: 80 }, (_, i) => ({ id: i + 1, status: "reservado", criadoEm: new Date(AGORA - (i + 1) * 1000).toISOString() }));
    const supabase = banco([linha(0, "autorizado"), ...antigas.map((n) => linha(n.id, n.id === 1 ? "autorizado" : "reservado"))]);
    const r = await buscarNotas(supabase, 1, null, { situacao: "ok", ambiente: "producao", notas: antigas });
    expect(supabase.rpc).toHaveBeenCalledTimes(1);
    expect(r.notas).toHaveLength(81);
    expect(r.notas.slice(0, 2).map((n) => n.status)).toEqual(["autorizado", "autorizado"]);
  });

  it("mostra no subtítulo a hora da última atualização", () => {
    const d = montar({ atualizadoEm: new Date(2026, 11, 23, 19, 5).getTime() });
    expect(montarVisual(d, ui).subtitulo).toContain("atualizado às 19:05");
  });
});

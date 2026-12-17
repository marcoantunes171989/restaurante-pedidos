import { describe, it, expect } from "vitest";
import * as N from "./pdvHelpers.js";
const termos = ["", "2", "02", "0002", "99999", "mesa 5", "Mesa05", "mesa  12", "comanda 2", "cmd 3", "cartão 7", "ham-2", "HAM-000002", "abc", "  7 ", "12345678", "123456789", null, undefined, "x-1", "ab cd"];
const contas = [null, { mesa: "Mesa 02", comandas: ["HAM-000002"], pedidos: [{ id: 2, command: "HAM-000003", customer: "Zé", table: "Mesa 02", items: [] }] }, { mesa: "Balcão", comandas: [], pedidos: [] }, { mesa: "Mesa 12" }];
const nums = [0, 1, 45, 59, 60, 61, 75, 125, -5, 3.6, "x", null, undefined, NaN, "90"];
const pedidos = [
  { table: "Mesa 1", command: "", status: "received", items: [{ price: 79.9, quantity: 0.642 }, { price: "10", quantity: 2 }] },
  { table: "Externo", command: "EXT-1", status: "cancelled", paymentStatus: "paid", clienteTelefone: "(11) 99999-0000" },
  { table: "Balcão", command: "HAM-1", status: "delivered", updatedAtISO: new Date().toISOString(), paymentStatus: "paid", clienteTelefone: "11999990000", items: [{ price: 300, quantity: 1 }] },
  { table: "balcao", command: "D-9", status: "ready", customer: "Ana" },
  { table: "", command: "HAM-5", status: "preparing", createdAtISO: "2020-01-01T00:00:00Z" },
  { table: "Mesa 3", status: "delivered", createdAtISO: "2020-01-01T00:00:00Z" },
  { table: "Mesa 3", status: "weird" },
];
describe("caracterização pdvHelpers", () => {
  it("exportações", () => { expect(Object.keys(N).sort()).toMatchSnapshot(); });
  it("busca por número", () => { for (const t of termos) { expect(N.numeroDaBuscaDigitada(t)).toMatchSnapshot(); for (const c of contas) expect(N.contaCombinaNumero(c, c?.pedidos, t)).toMatchSnapshot(); expect(N.combinaBusca("mesa 02 ze", String(t))).toMatchSnapshot(); } });
  it("números", () => { for (const n of nums) { expect(N.formatarDuracaoMin(n)).toMatchSnapshot(); expect(N.numeroParaMoeda(n)).toMatchSnapshot(); expect(N.moedaParaNumero(n)).toMatchSnapshot(); expect(N.numeroMesaDe(n)).toMatchSnapshot(); } for (const s of ["R$ 12,34", "", "abc", "0,05", null]) expect(N.moedaParaNumero(s)).toMatchSnapshot(); });
  it("pedidos", () => {
    for (const p of pedidos) { expect(N.ehPedidoExterno(p)).toMatchSnapshot(); expect(N.chaveConta(p)).toMatchSnapshot(); expect(N.orderTotal(p)).toMatchSnapshot(); expect(N.rotuloStatusPedido(p.status)).toMatchSnapshot(); expect(N.nomeClienteDe(p, [{ telefone: "11999990000", nome: "Cad" }])).toMatchSnapshot(); }
    expect(N.ehPedidoExterno(null)).toMatchSnapshot(); expect(N.orderTotal(null)).toMatchSnapshot();
    for (let i = 0; i <= pedidos.length; i++) { const l = pedidos.slice(0, i); expect(N.statusPedidosConta(l)).toMatchSnapshot(); expect(N.resumoCozinha(l)).toMatchSnapshot(); }
    expect(N.resumoCozinha()).toMatchSnapshot();
    for (const cfg of [{}, { vipPedidos: 1 }, { vipValor: 100 }, null, { vipPedidos: 0 }]) for (const tel of ["11999990000", "", "(11) 99999-0000", null]) expect(N.clienteEhVip({ telefone: tel, orders: pedidos, configCrm: cfg })).toMatchSnapshot();
  });
  it("mesa e formas", () => {
    for (const c of [null, { paymentStatus: "paid" }, { situacao: "finalizada" }, { solicitada: true }, { situacao: "solicitado" }, {}]) for (const o of [{}, { chamandoGarcom: true }, { pagamentoParcial: true }, { chamandoGarcom: true, pagamentoParcial: true }]) expect(N.situacaoMesaVisual(c, o)).toMatchSnapshot();
    expect(N.situacaoMesaVisual(null)).toMatchSnapshot();
    for (const ch of [[], [{ tipo: "garcom", mesa: "MESA 07" }, { tipo: "x", mesa: "Mesa 08" }]]) for (const m of ["Mesa 07", "mesa 08", "", null]) expect(N.mesaTemChamadoGarcom(ch, m)).toMatchSnapshot();
    for (const f of [null, { nome: "Dinheiro" }, { nome: "Pix" }, { permiteTroco: true, nome: "x" }, { nome: "Cartão de Crédito" }, { nome: "Voucher Alimentação Super Longo Mesmo" }, { nome: "" }, { nome: "Cartão de Convênio Empresa" }]) { expect(N.formaPermiteTroco(f)).toMatchSnapshot(); expect(N.rotuloFormaCurto(f?.nome)).toMatchSnapshot(); expect(N.estiloFormaPagamento(f?.nome)).toMatchSnapshot(); }
    for (const t of ["João", "  ÁÉ ", null, "Joao"]) expect(N.normalizarBusca(t)).toMatchSnapshot();
    for (const n of [1, 12, "3"]) expect(N.rotuloMesa(n)).toMatchSnapshot();
    expect(N.TAXA_SERVICO_DEFAULT).toMatchSnapshot();
    for (const l of ["", "L1", null]) expect(N.lerConfigTaxaServico(l)).toMatchSnapshot();
  });
  it("comandas e tempo", () => {
    const cards = [[], [{ total: "10", aberturaISO: "2024-01-02", comanda: "A" }, { total: 5, aberturaISO: "2024-01-01", comanda: "B" }, { total: null, comanda: "C" }], [{ comanda: "X" }, { comanda: "Y", aberturaISO: "2024-05-05" }]];
    for (const c of cards) expect(N.resumoComandas(c)).toMatchSnapshot();
    expect(N.resumoComandas()).toMatchSnapshot();
    const agora = new Date("2025-01-01T12:00:00Z");
    for (const i of [null, "", "2025-01-01T10:55:00Z", "2025-01-01T13:00:00Z"]) expect(N.tempoAbertoISO(i, agora)).toMatchSnapshot();
    const conta = { mesa: "Mesa 2", cliente: "Zé", telefone: "(11) 9", comandas: ["H-1"], pedidosIds: [1], total: 12.5 };
    expect(N.textoBuscaConta(conta, pedidos)).toMatchSnapshot();
    for (const c of [{ mesa: "Mesa 1" }, { mesa: "H-1", comandas: ["H-1"] }, { externo: true }, { mesa: "Balcão" }]) expect(N.categoriaDaConta(c)).toMatchSnapshot();
  });
});

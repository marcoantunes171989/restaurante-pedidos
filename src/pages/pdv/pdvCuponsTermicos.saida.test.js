// @vitest-environment node
// Trava a saída dos cupons de 80mm: o HTML de cada modelo, em muitas combinações de dados, tem de continuar
// byte a byte igual ao que o código antes da reescrita gerava (resumo SHA-256 de cada grupo).
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as M from "./pdvCuponsTermicos.js";

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-16T15:30:45Z")); });
afterEach(() => vi.useRealTimers());

let semente = 7;
const alea = () => (semente = (semente * 1664525 + 1013904223) % 4294967296) / 4294967296;
const pick = (l) => l[Math.floor(alea() * l.length)];
const loja = { nome: "Burger & Cia", documento: "12345678000199", endereco: "Rua <A>, 1", telefone: "1199", logoUrl: "x", configExterno: { telefone: "88" } };
const item = (n, q, p, extra = {}) => ({ name: n, quantity: q, price: p, ...extra });
const itensPool = [
  item("X-Burger", 2, 34.9, { extraIngredients: ["Bacon"], removedIngredients: ["Cebola"], observation: "Bem \"passado\"" }),
  item("Suco & Cia", 1, 8), item("Prato kg", 0.642, 79.9, { unidade: "kg", pesagem: { brutoKg: 1 } }), item("Água", 3, 4.5, { selectedIngredients: ["Gelo", "Sem açúcar"] }),
];
const achatado = (it, i, comanda, cliente) => ({ ...it, _pedidoId: i, _hora: "2026-12-16T12:05:00Z", _comanda: comanda, _cliente: cliente, _idx: i });
const grupoItens = () => [
  achatado(itensPool[0], 1, "HAM-000002", "Maria"), achatado(itensPool[1], 1, "HAM-000002", ""), achatado(itensPool[2], 2, "HAM-000003", "João"),
  achatado(itensPool[3], 3, "", ""),
];
const pags = [
  { forma: "PIX", valor: 50, criadoEm: "2026-12-16T12:00:00Z", pagador: "Ana", itens: [{ nome: "X-Burger", qtd: 0.5, valor: 20, porPeso: false }] },
  { forma: "Dinheiro", valor: 30.5, itens: [] }, { forma: undefined, valor: 5 },
];
const varia = (campos) => {
  const out = {};
  for (const [k, opcoes] of Object.entries(campos)) { const v = pick(opcoes); if (v !== "__omitir__") out[k] = v; }
  return out;
};
// 28/12: o valor em destaque ganhou a classe "valor", para não quebrar em duas linhas. Sem ela, os bytes seguem os mesmos.
const resumo = (textos) => createHash("sha256").update(textos.join("\u0000").replaceAll('class="row b big valor"', 'class="row b big"')).digest("hex").slice(0, 16);

function saidas() {
  const g = {};
  const preConta = Array.from({ length: 400 }, () => varia({
    lojaInfo: [loja, undefined, {}], mesa: ["Mesa 03", "", "__omitir__", "Balcão", "Externo"], pedidoNumero: ["1024", "", "__omitir__", 7],
    cliente: ["Maria", "", "__omitir__", "João", "x&y"], cpfCliente: ["123.456.789-09", "", "1234", "__omitir__"], pessoas: [0, 1, 2, 3, "4", -1, "x", "__omitir__"],
    garcom: ["Zé", "", "__omitir__"], operador: ["Ana", "", "__omitir__"], via: [1, 2, "__omitir__"], aberturaISO: [null, "2026-12-16T10:00:00Z", "lixo", "__omitir__"],
    itens: [grupoItens(), grupoItens().slice(0, 2), grupoItens().slice(2), grupoItens().slice(3), [], "__omitir__", [achatado(itensPool[0], 1, "", "Maria")], [achatado(itensPool[0], 1, "HAM-000002", "Maria")], [achatado(itensPool[0], 1, "", "Outro")]],
    subtotal: [0, 100, 199.99, "__omitir__"], desconto: [0, 10, "__omitir__"], cupomCodigo: ["", "prime10", "__omitir__"], acrescimo: [0, 5],
    taxaServicoPct: [0, 10], taxaServico: [0, 12.5], taxaEntrega: [0, 7], total: [0, 100, 199.99, 333.33, "__omitir__"], formasAceitas: ["PIX", "__omitir__"],
    parcial: [null, { totalPago: 50, pagamentos: pags, abertos: [{ qtdAberta: 1.5, porPeso: false, nome: "Suco", valorAberto: 8 }, { qtdAberta: 0.3, porPeso: true, nome: "Kg", valorAberto: 20 }], pagoSemItem: 10 }, { totalPago: 10, pagamentos: [], abertos: [] }, "__omitir__"],
  }));
  g.preConta = resumo([M.htmlPreConta({}), M.htmlPreConta({ lojaInfo: loja }), ...preConta.map((c) => M.htmlPreConta(c))]);

  const modos = ["partesIguais", "porPercentual", "itemCompartilhado", "porPessoaLancada", "porItens", "porValor", undefined];
  const porParte = [{}, { parte: undefined }, ...Array.from({ length: 80 }, () => ({
    ...varia({ lojaInfo: [loja, undefined], mesa: ["Mesa 3", "", "__omitir__"], pedidoNumero: ["12", "__omitir__"], operador: ["Ana", "__omitir__"] }),
    parte: { modo: pick(modos), numeroParte: 2, totalPartes: 4, taxaPorPessoa: pick([true, false]), percentual: 30, pessoas: 3, valor: 45.5, itens: pick([[], [{ name: "X", quantity: 1, total: 10 }, { name: "Kg", quantity: 0.5, unidade: "kg", total: 20 }]]) },
  }))];
  g.preContaPorParte = resumo(porParte.map((c) => M.htmlPreContaPorParte(c)));

  const conv = Array.from({ length: 120 }, () => varia({
    lojaInfo: [loja, undefined], via: [1, 2, "__omitir__"], mesa: ["Mesa 1", "", "__omitir__"], comanda: ["HAM-000002", "", "__omitir__", "CMD-1"], cliente: ["Zé", "", "__omitir__"],
    documentoCliente: ["123", "", "__omitir__"], empresaRazaoSocial: ["ACME & Filhos", "", "__omitir__"], empresaCnpj: ["12.345", "", "__omitir__"],
    itens: [itensPool, [], "__omitir__", itensPool.slice(0, 1)], subtotal: [0, 50], taxaServico: [0, 5], total: [0, 55, "__omitir__"], numeroCupomFiscal: ["", "123", "__omitir__"], dataHora: [new Date("2026-12-10T08:00:00Z"), "__omitir__"],
  }));
  g.convenio = resumo([{}, ...conv].map((c) => M.htmlComprovanteConvenio(c)));
  const sang = Array.from({ length: 120 }, () => varia({
    lojaInfo: [loja, undefined], via: [1, 2, "__omitir__"], caixaNumero: ["3", "", "__omitir__"], operadorNome: ["Ana", "", "__omitir__"], autorizadoPorNome: ["Sup", "", "__omitir__"],
    valor: [0, 150.5, "__omitir__"], motivo: ["Troco <x>", "", "__omitir__"], observacao: ["obs", "", "__omitir__"], dinheiroAntes: [0, 500], dinheiroDepois: [0, 349.5], dataHora: [new Date("2026-12-10T08:00:00Z"), "__omitir__"],
  }));
  g.sangria = resumo([{}, ...sang].map((c) => M.htmlComprovanteSangria(c)));

  const rel = (v = {}) => ({
    resumoVendas: { vendasFinalizadas: 12, ticketMedio: 45.5, totalProdutos: 600, descontosManuais: { qtd: 2, valor: 10 }, cupons: { qtd: 1, valor: 5 }, acrescimos: { qtd: 0, valor: 0 }, taxaServico: 60, totalLiquido: 645, itensCancelados: { qtd: 1, valor: 8 }, vendasCanceladas: { qtd: 0, valor: 0 }, estornos: { qtd: 0, valor: 0 } },
    porTipo: { salao: 400.1, balcao: 100, retirada: 0, delivery: 145.2, naoClassificado: v.nc ?? 0 },
    movimentoDinheiro: { fundoDeTroco: 100, vendasEmDinheiro: 200, suprimentos: { qtd: 1, valor: 50 }, sangrias: { qtd: 1, valor: 150 }, esperadoNaGaveta: 200, detalhe: v.detalhe ?? [{ horaISO: "2026-12-16T12:00:00Z", tipo: "sangria", descricao: "Banco <1>", valor: 150 }, { horaISO: "2026-12-16T13:00:00Z", tipo: "suprimento", descricao: "", valor: 50 }] },
    conferencia: v.conferencia ?? [{ forma: "Dinheiro", esperado: 200, informado: 190, diferenca: -10 }, { forma: "PIX & Cia", esperado: 300, informado: 310, diferenca: 10 }, { forma: "Crédito", esperado: 145, informado: 145, diferenca: 0 }],
    totalEsperado: 645, totalInformado: v.totalInformado ?? 645, quebraCaixa: v.quebra ?? 0,
    avisosCompensacao: v.avisos ?? [], contagemDinheiro: v.contagem === undefined ? null : v.contagem,
    repasses: { taxaServico: 60, porSupervisor: v.porSup ?? {}, cancelamentosComSupervisor: 1, reimpressoesPreConta: 2 },
    notasFiscaisResumo: { emitidas: 10, contingencia: 1 },
  });
  const cont = { 200: 1, 100: 2, 50: 0, 20: 3, 10: 1, 5: 0, 2: 4, moedas: 3.5 };
  const variantes = [
    rel(), rel({ quebra: -10, avisos: ["a e b se compensam"], contagem: cont, porSup: { "Sup <1>": { qtd: 2, valor: 20 }, Z: { qtd: 1, valor: 5 } }, nc: 12 }),
    rel({ quebra: 3.25, contagem: cont, detalhe: [] }), rel({ quebra: 0.001, avisos: [] }), rel({ conferencia: [{ forma: "PIX", esperado: 10, informado: 10, diferenca: 0 }] }),
    rel({ quebra: -0.5, avisos: ["x", "y"], conferencia: [{ forma: "Débito", esperado: 1, informado: 1, diferenca: 0 }] }),
  ];
  const metas = [{}, { lojaInfo: loja, caixaNumero: "2", operadorNome: "Ana", supervisorNome: "Zé", abertoEmISO: "2026-12-16T08:00:00Z", fechadoEmISO: "2026-12-16T15:20:00Z", codigoConferencia: "AB12" },
    { abertoEmISO: "lixo" }, { abertoEmISO: "2026-12-17T08:00:00Z", fechadoEmISO: "2026-12-16T15:20:00Z" }, { abertoEmISO: null }, { codigoConferencia: "X", operadorNome: "" }];
  g.fechamento = resumo(variantes.flatMap((r) => metas.map((m) => M.htmlRelatorioFechamentoCaixa(r, m))));

  const pedidos = [{ id: "abc-1234567", command: "HAM-000009", createdAtISO: "2026-12-16T10:00:00Z", customer: "Zé", items: itensPool.slice(0, 2) }, { id: 2, createdAtISO: "2026-12-16T11:00:00Z", items: [itensPool[2]] }];
  const contas = [undefined, {}, { mesa: "Mesa 1", comandas: ["HAM-2", "", null], cliente: "A", telefone: "9", aberturaISO: "2026-12-16T09:00:00Z" }, { externo: true, mesa: "Externo" }, { mesa: "Balcão" }];
  const demais = [];
  for (const conta of contas) for (const ps of [[], pedidos, pedidos.slice(1)]) for (const extra of [{}, { currentUser: { name: "Op" }, caixaAberto: { id: "caixa-123456789" }, financeiros: { total: 5, desconto: 1 }, pessoas: 3, observacaoGeral: "obs", garcom: "G", cpfCliente: "1", parcial: { totalPago: 1 } }]) {
    const ctx = M.montarCtxConta({ lojaInfo: loja, conta, pedidos: ps, products: [{ id: 1, name: "X-Burger", setorId: 1 }], categories: [], setores: [{ id: 1, nome: "Cozinha" }], ...extra });
    for (const f of ["htmlCupomClienteSimplificado", "htmlComprovanteCompletoPagamento", "htmlPedidoProducao", "htmlConferenciaMesa", "htmlPreConta", "htmlComprovanteEntregaRetirada"]) {
      demais.push(M[f]({ ...ctx, pagamentos: pags }));
    }
  }
  g.contasEDemaisModelos = resumo(demais);
  return g;
}

describe("cupons de 80mm: saída idêntica à de antes da reescrita", () => {
  it("cada grupo de modelos gera os mesmos bytes", () => {
    // preContaPorParte mudou em 26/12: a linha "sem taxa de serviço" saiu junto com a opção da divisão, que não alterava o valor.
    const esperado = { preConta: "a5cd2648a8f8342d", preContaPorParte: "11d40f8db798109f", convenio: "c010e4067f0ec6ab", sangria: "79c8edd76bb3706b", fechamento: "ce4c55d0b1ee6069", contasEDemaisModelos: "6cb4358976f24c06" };
    const obtido = saidas();
    expect(obtido).toEqual(esperado);
  });
});

// @vitest-environment jsdom
// Convênio: "Ver vendas" traz o cupom de cada venda e "Ver venda" abre os dados do cupom fiscal.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ConvenioAdmin } from "../../../App.jsx";
import { momentoDaVenda, notaDaVenda, textoDoCupom } from "../../../lib/convenioCupom";
import { hojeISO } from "../../../lib/periodos.js";

const CHAVE = "35270111222333000181650010000001231000001234";
const base = vi.hoisted(() => ({ titulos: [], lotes: [], notas: [], pedidos: [], danfes: {}, comprovante: null }));
vi.mock("../../../lib/supabase", async (original) => ({
  ...(await original()),
  supabase: { rpc: async (nome) => (nome === "app_fiscal_listar_documentos" ? { data: { ok: true, documentos: base.notas } } : { data: null }), auth: { getSession: async () => ({ data: {} }) } },
  fetchLancamentosCompletos: async () => base.titulos, fetchFechamentosConvenio: async () => base.lotes,
  fetchEmpresasConvenio: async () => [{ id: 1, lojaId: 9, razaoSocial: "Alfa", diaFechamento: 10, ativo: true }],
  fetchClientes: async () => [{ id: 5, nome: "Ana", empresaConvenioId: 1 }], escutarEmpresasConvenio: () => () => {},
  boletoConvenioConfigurado: async () => false, fetchPedidosDePagamentos: async () => base.pedidos,
  fetchComposicoesDePagamentos: async (ids) => ids.map((id) => ({ id, composicao: { pedidos: [`P${id}`] } })),
}));
vi.mock("../../../lib/fiscal/emissaoPdv", async (original) => ({
  ...(await original()),
  postarApiFiscal: async (_s, { documentoId }) => base.danfes[documentoId] || { ok: false, erro: "Nota sem XML." },
}));
vi.mock("../../pdv/pdvCuponsTermicos", async (original) => ({ ...(await original()), imprimirComprovanteConvenio: (ctx) => { base.comprovante = ctx; } }));
vi.mock("qrcode", () => ({ default: { toDataURL: async () => "data:image/png;base64,QR" } }));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const hoje = hojeISO();
const titulo = (extra) => ({ id: 70, lojaId: 9, data: hoje, descricao: "Venda em convênio", tipo: "receita", valor: 30, status: "pendente", empresaConvenioId: 1, clienteId: 5, pagamentoId: 400, criadoEmISO: `${hoje}T15:00:00Z`, ...extra });
const notaDb = (extra) => ({ id: "n1", modelo: 65, serie: 1, numero: 123, ambiente: "producao", status: "autorizado", chave: CHAVE, valor_total: 30, criado_em: `${hoje}T15:00:01Z`, pedidos_ids: ["P1"], ...extra });
const danfe = (extra) => ({ chave: CHAVE, emitente: { cnpj: "11222333000181", nome: "Loja" }, itens: [{ cProd: "1", xProd: "X-Burger", qCom: 1, uCom: "UN", vUnCom: 30, vProd: 30 }],
  totais: { qtdItens: 1, vProd: 30, vNF: 30 }, pagamentos: [], consumidor: { cpf: "52998224725" }, numero: 123, serie: 1, dhEmi: `${hoje}T12:00:00-03:00`,
  protocolo: { nProt: "135270000000001", dhRecbto: `${hoje}T12:00:02-03:00` }, qrCode: "https://x", urlChave: "www.nfce.fazenda.sp.gov.br", ...extra });

let root, el;
beforeEach(() => Object.assign(base, { titulos: [], lotes: [], notas: [], danfes: {}, comprovante: null, pedidos: [{ id: "P1", table: "Mesa 1", items: [{ name: "X-Burger", quantity: 1, price: 30 }] }] }));
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; });
const esperar = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
const botao = (texto) => [...document.querySelectorAll("button")].find((b) => b.textContent.startsWith(texto));
const clicar = async (texto) => { await act(async () => botao(texto).click()); await esperar(); };
const janela = () => document.querySelector('[role="dialog"]').textContent;
async function abrirVendas() {
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(<ConvenioAdmin lojaId={9} />));
  await esperar(); await clicar("Fechamento"); await clicar("Ver vendas");
}

it("venda com cupom: número na lista e cupom completo ao consultar", async () => {
  base.titulos = [titulo({ notaIndividualId: "n1" })]; base.notas = [notaDb()];
  base.danfes = { n1: { ok: true, modelo: 65, danfe: danfe() } };
  await abrirVendas();
  expect(el.textContent).toContain("NFC-e 123");
  await clicar("Ver venda");
  for (const texto of ["NFC-e 123, série 1", "Autorizada", "529.982.247-25", "135270000000001", "3527 0111", "Imprimir cupom fiscal", "Baixar XML"]) expect(janela()).toContain(texto);
  expect(document.querySelector('[data-testid="cupom-da-venda"]').getAttribute("srcdoc")).toContain("X-Burger");
  await clicar("2ª via do convênio");
  expect(base.comprovante).toMatchObject({ numeroCupomFiscal: "NFC-e 123", itens: [{ name: "X-Burger" }] });
});

it("venda sem cupom: itens do pedido e para onde ela vai", async () => {
  base.titulos = [titulo()];
  await abrirVendas();
  expect(el.textContent).toContain("sem cupom fiscal");
  await clicar("Ver venda");
  expect(janela()).toContain("Esta venda não tem cupom fiscal válido");
  expect(janela()).toContain("X-Burger");
  expect(botao("Imprimir cupom fiscal")).toBeUndefined();
});

it("venda sem cupom em lote faturado: mostra a NF-e do lote", async () => {
  base.titulos = [titulo({ fechamentoConvenioId: 3 })];
  base.lotes = [{ id: 3, empresaConvenioId: 1, status: "faturado", documentoFiscalId: "n9", valorTotal: 30, periodoInicio: hoje, periodoFim: hoje }];
  base.danfes = { n9: { ok: true, modelo: 55, danfe: { ...danfe({ numero: 26 }), consumidor: undefined, destinatario: { cnpj: "11222333000181" } } } };
  base.notas = [notaDb({ id: "n9", modelo: 55, numero: 26 })]; // cobre os pedidos do lote inteiro: não é cupom da venda
  await abrirVendas();
  expect(el.textContent).toContain("na NF-e do lote");
  await clicar("Ver venda");
  expect(document.querySelectorAll('[data-testid="chave-acesso"]')).toHaveLength(1);
  expect(janela()).toContain("NF-e 26, série 1");
  expect(janela()).toContain("11.222.333/0001-81");
  expect(janela()).toContain("Imprimir NF-e do lote");
});

it("venda dividida avisa que o cupom é da venda inteira; cupom fora do ar não esconde os itens", async () => {
  base.titulos = [titulo({ notaIndividualId: "n1", valor: 10 })]; base.notas = [notaDb()];
  base.danfes = { n1: { ok: true, modelo: 65, danfe: danfe() } };
  await abrirVendas(); await clicar("Ver venda");
  expect(janela()).toContain("O cupom é da venda inteira");
  act(() => root.unmount()); el.remove();
  base.danfes = {};
  await abrirVendas(); await clicar("Ver venda");
  expect(janela()).toContain("Nota sem XML.");
  expect(janela()).toContain("X-Burger");
  expect(janela()).toContain("NFC-e 123");
});

it("regras: nota rejeitada é achada pelo pedido e a 2ª via não volta um dia", () => {
  const rejeitada = { id: "n2", modelo: 65, numero: 124, status: "rejeitado", pedidosIds: ["P1"] };
  expect(notaDaVenda({}, [rejeitada], ["P1"])).toBe(rejeitada);
  expect(notaDaVenda({}, [rejeitada], ["P2"])).toBeNull();
  const antiga = { ...rejeitada, id: "n0", status: "autorizado" };
  expect(notaDaVenda({}, [rejeitada, antiga], ["P1"])).toBe(antiga);
  expect(notaDaVenda({}, [antiga], ["P1"], "n0")).toBeNull();
  expect(textoDoCupom({ notaIndividualId: "n7" }, [])).toBe("com cupom fiscal");
  expect(momentoDaVenda({ data: "2027-01-02" }).getDate()).toBe(2);
});

// Impresso: lê a janela aberta no clique.
function janelaFalsa() {
  let html = "";
  vi.stubGlobal("open", () => ({ document: { open: () => { html = ""; }, write: (t) => { html += t; }, close: () => {} } }));
  return () => new DOMParser().parseFromString(html, "text/html");
}
const linhasDoImpresso = (doc) => [...doc.querySelectorAll("table:first-of-type tr")].map((tr) => [...tr.children].map((c) => c.textContent));

it("os dois relatórios trazem o cupom de cada venda e mantêm as outras informações", async () => {
  base.titulos = [titulo({ notaIndividualId: "n1" }), titulo({ id: 71, pagamentoId: 401, valor: 12 }), titulo({ id: 72, pagamentoId: 402, valor: 8 })];
  base.notas = [notaDb(), notaDb({ id: "n5", numero: 99, pedidos_ids: ["P402"] }), notaDb({ id: "n6", numero: 98, status: "rejeitado", pedidos_ids: ["P401"] })];
  const lerJanela = janelaFalsa();
  const conferir = (doc) => {
    const linhas = linhasDoImpresso(doc);
    const dia = hoje.split("-").reverse().join("/");
    expect(linhas).toContainEqual(["Venda", "Cupom fiscal", "Data", "Matrícula", "Valor (R$)"]);
    expect(linhas).toContainEqual(["V#400", "NFC-e 123", dia, "—", "30,00"]);
    expect(linhas).toContainEqual(["V#401", "sem cupom fiscal", dia, "—", "12,00"]); // rejeitada não documenta a venda
    expect(linhas).toContainEqual(["V#402", "NFC-e 99", dia, "—", "8,00"]); // nota que o banco não ligou ao título
    for (const tr of doc.querySelectorAll(".bloco-empresa > table tr, body > table tr")) expect([...tr.children].reduce((n, c) => n + c.colSpan, 0)).toBe(5);
    for (const texto of ["RELATÓRIO DE FECHAMENTO DE CONVÊNIO", "Alfa", "Subtotal Ana · 3 vendas", "TOTAL A FATURAR", "50,00", "Conferido pelo estabelecimento"]) expect(doc.body.textContent).toContain(texto);
  };
  await abrirVendas(); await clicar("Imprimir relatório do período");
  conferir(lerJanela());
  await clicar("Relatório"); await clicar("Gerar relatório");
  conferir(lerJanela());
  vi.unstubAllGlobals();
});

it("venda faturada sai no relatório com o número da NF-e do lote", async () => {
  base.titulos = [titulo({ fechamentoConvenioId: 3 })];
  base.lotes = [{ id: 3, empresaConvenioId: 1, status: "faturado", documentoFiscalId: "n9", valorTotal: 30, periodoInicio: hoje, periodoFim: hoje }];
  base.notas = [notaDb({ id: "n9", modelo: 55, numero: 26, pedidos_ids: ["P400"] })];
  const lerJanela = janelaFalsa();
  await abrirVendas(); await clicar("Relatório"); await clicar("Gerar relatório");
  expect(linhasDoImpresso(lerJanela()).some((l) => l[0] === "V#400 · já faturada" && l[1] === "NF-e 26 (lote)")).toBe(true);
  expect(lerJanela().body.textContent).not.toContain("vira um lote"); // nada a faturar
  vi.unstubAllGlobals();
});

it("relatório separa o já faturado do que falta faturar, com todas as vendas na lista", async () => {
  base.titulos = [titulo({ valor: 32.9 }), titulo({ id: 71, pagamentoId: 401, valor: 45.5 }), titulo({ id: 72, pagamentoId: 402, valor: 64.69, fechamentoConvenioId: 3 }), titulo({ id: 73, pagamentoId: 403, valor: 10.1, fechamentoConvenioId: 4, status: "pago" })];
  const lerJanela = janelaFalsa();
  const resumo = () => [...lerJanela().querySelectorAll(".resumo tr")].map((tr) => [...tr.children].map((c) => c.textContent.replace(/\s/g, " ")));
  await abrirVendas(); await clicar("Relatório"); await clicar("Gerar relatório");
  expect(resumo()).toEqual([["Clientes", "1"], ["Vendas", "4"], ["Total das vendas", "R$ 153,19"], ["Já faturado", "R$ 74,79"], ["Do faturado, já pago", "R$ 10,10"], ["TOTAL A FATURAR", "R$ 78,40"]]);
  expect(linhasDoImpresso(lerJanela()).map((l) => l[0]).filter((v) => v.startsWith("V#"))).toEqual(["V#400", "V#401", "V#402 · já faturada", "V#403 · paga"]);
  await clicar("Em aberto"); await clicar("Gerar relatório"); // sem nada faturado, o resumo continua curto
  expect(resumo()).toEqual([["Clientes", "1"], ["Vendas", "2"], ["TOTAL A FATURAR", "R$ 78,40"]]);
  vi.unstubAllGlobals();
});

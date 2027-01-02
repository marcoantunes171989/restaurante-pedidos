// @vitest-environment jsdom
// Resultados (docs/dev/resultados.md): as contas de cada tela, a pesquisa, a exportação e os cliques.
import { act } from "react";
import { createRoot } from "react-dom/client";
import * as XLSX from "xlsx";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RELATORIOS_IDS } from "../../../lib/relatoriosNav.js";
import { montarBase } from "./base.js";
import { folhaDeInformacoes, htmlDaPesquisa, montarPlanilha } from "../../../components/painel/exportar.js";
import { textoDe } from "../../../components/painel/formatos.js";
import { criterios, filtrosDe, ordenar, pesquisar } from "../../../components/painel/pesquisa.js";
import { MONTAR, folhasDoFechamento } from "./telas/index.js";

vi.mock("../../../lib/supabase", () => ({ supabase: { rpc: async () => ({ data: null, error: null }) } }));
const { RelatoriosAdmin } = await import("../../../app/RelatoriosAdmin.jsx");

const AGORA = new Date();
AGORA.setHours(21, 0, 0, 0);
const ha = (dias, hora = 12, minuto = 0) => { const d = new Date(AGORA); d.setDate(d.getDate() - dias); d.setHours(hora, minuto, 0, 0); return d.toISOString(); };
const PRODUTOS = [
  { id: 1, name: "Burger", category: "Lanches", cost: 10, active: true, controlaEstoque: true, estoque: 2, estoqueMinimo: 5 },
  { id: 2, name: "Suco", category: "Bebidas", cost: 2, active: true, controlaEstoque: true, estoque: 50 },
  { id: 3, name: "Self-service", category: "Pratos", cost: 30, active: true, operacao: { vendaPorPeso: true } },
];
let n = 0;
const pedido = (dias, total, extra = {}) => {
  n += 1;
  const criado = extra.criado || ha(dias);
  return { id: `PED-${n}`, numero: n, command: `C-${n}`, customer: "Ana", clienteTelefone: "18991112233", table: "Mesa 01", status: "delivered", paymentStatus: "paid", pagamentoForma: "Pix", createdAtISO: criado,
    preparoEmISO: new Date(+new Date(criado) + 5 * 6e4).toISOString(), prontoEmISO: new Date(+new Date(criado) + 20 * 6e4).toISOString(), updatedAtISO: new Date(+new Date(criado) + 50 * 6e4).toISOString(),
    items: [{ name: "Burger", price: total, quantity: 1 }], cobrado: { total, taxa: 0 }, ...extra };
};
const ORDERS = [
  pedido(1, 100), pedido(2, 60, { customer: "Bia", clienteTelefone: "18992223344", table: "Balcão", pdvId: 1, pagamentoForma: "Dinheiro" }),
  pedido(3, 40, { items: [{ name: "Suco", price: 20, quantity: 2 }], table: "Externo · Entrega", criado: ha(3, 19) }),
  pedido(4, 30, { status: "cancelled", paymentStatus: "open", cancelReason: "Cliente desistiu" }),
  pedido(1, 25, { paymentStatus: "open", status: "ready" }),
  pedido(5, 51.3, { items: [{ name: "Self-service", price: 79.9, quantity: 0.642, unidade: "kg" }] }),
  pedido(35, 80), pedido(50, 90, { customer: "Caio", clienteTelefone: "18993334455" }), pedido(70, 10, { customer: "Caio", clienteTelefone: "18993334455" }),
];
const PESQUISAS = [
  { id: 1, pedidoId: ORDERS[0].id, criadoEmISO: ha(1), notas: { exp_geral: 5, tempo: 4, recomendacao: 5 }, comentario: "Muito bom", origem: "mesa" },
  { id: 2, pedidoId: ORDERS[1].id, criadoEmISO: ha(2), notas: { exp_geral: 2, tempo: 1, recomendacao: 2 }, comentario: "Demorou", origem: "mesa" },
];
const PDVS = [{ id: 1, codigo: "01", nome: "Caixa", ativo: true }];
const base = (extra) => montarBase({ orders: ORDERS, products: PRODUTOS, pesquisas: PESQUISAS, pdvs: PDVS, turnos: [], periodo: "30", ini: "", fim: "", agora: AGORA, ...extra });
const soma = (linhas, campo) => Math.round(linhas.reduce((s, l) => s + (l[campo] || 0), 0) * 100) / 100;
const PAGO = 251.3;

describe("contas das telas", () => {
  it("as dez telas têm o mesmo formato, com e sem movimento", () => {
    for (const b of [base(), base({ orders: [], pesquisas: [], products: [], pdvs: [] })]) {
      for (const id of RELATORIOS_IDS) {
        const t = MONTAR[id](b, b.pesquisas);
        expect(t, id).toMatchObject({ titulo: expect.any(String), topo: expect.any(Object), quadros: [expect.any(Object), expect.any(Object)], tabela: { colunas: expect.any(Array), linhas: expect.any(Array) } });
        expect(JSON.stringify([t.topo, t.numeros, t.avisos]), id).not.toMatch(/NaN|undefined|Infinity/);
        t.tabela.linhas.forEach((l) => t.tabela.colunas.forEach((c) => expect(textoDe(c, l), `${id}.${c.id}`).not.toMatch(/NaN|undefined|Invalid/)));
        expect(new Set(t.tabela.linhas.map((l) => l.id)).size, id).toBe(t.tabela.linhas.length);
      }
    }
  });
  it("produtos, canais e PDV somam o mesmo que as vendas", () => {
    const b = base();
    expect(b.resumo.faturamento).toBeCloseTo(PAGO, 6);
    expect(soma(MONTAR.vendas(b).tabela.linhas, "valor")).toBe(PAGO);
    for (const id of ["canais", "pdv"]) { const { tabela } = MONTAR[id](b); expect(soma(tabela.linhas, "valor"), id).toBe(PAGO); expect(tabela.total.valor, id).toBeCloseTo(PAGO, 6); }
  });
  it("cliente conta só compra paga, e quem parou de comprar aparece no fim", () => {
    const { tabela, numeros } = MONTAR.clientes(base());
    expect(tabela.linhas.map((c) => [c.cliente, c.pedidosPeriodo, c.situacao])).toEqual([["Ana", 3, "Frequente"], ["Bia", 1, "Novo"], ["Caio", 0, "Sumiu"]]);
    expect(numeros.at(-1).valor).toBe("1");
  });
  it("atendimento mede da abertura ao pagamento e separa as etapas", () => {
    const { topo, quadros } = MONTAR.permanencia(base());
    expect(topo.par[0]).toBe(50);
    expect(quadros[0].itens.map((i) => i.valor)).toEqual([5, 15, 30]);
  });
  it("satisfação aponta quem ficou insatisfeito", () => {
    const { tabela, numeros } = MONTAR.satisfacao(base(), PESQUISAS);
    expect(numeros[2]).toMatchObject({ valor: "1", ruim: true });
    expect(tabela.linhas.map((q) => q.pedido.id)).toEqual([ORDERS[0].id, ORDERS[1].id]);
  });
  it("satisfação soma cardápio e WhatsApp, mostra quem só comentou e diz o que ficou de fora", () => {
    const todas = [...PESQUISAS,
      { id: "whatsapp-1", pedidoId: ORDERS[2].id, criadoEmISO: ha(3), notas: { exp_geral: 4 }, comentario: "", origem: "whatsapp" },
      { id: 3, pedidoId: null, criadoEmISO: ha(4), notas: {}, comentario: "Só comentei", origem: "externo" },
      { id: 4, pedidoId: null, criadoEmISO: ha(200), notas: { exp_geral: 5 }, comentario: "", origem: "mesa" }];
    const recente = MONTAR.satisfacao(base({ pesquisas: todas }), todas, [new Date(ha(5)), new Date(ha(100))]);
    expect(recente.tabela.linhas).toHaveLength(4);
    expect(recente.tabela.aviso).toBe("1 outra está fora do período escolhido. 1 enviada no WhatsApp não foi respondida");
    const onde = recente.tabela.colunas.find((c) => c.id === "onde");
    expect(recente.tabela.linhas.map((q) => textoDe(onde, q))).toContain("WhatsApp");
    expect(recente.numeros[1]).toMatchObject({ valor: "66,7%", detalhe: "2 clientes" }); // só quem deu nota
    const tudo = MONTAR.satisfacao(base({ pesquisas: todas, periodo: "tudo" }), todas);
    expect(tudo.tabela.linhas).toHaveLength(5); // mais antiga que o primeiro pedido
    expect(tudo.tabela.aviso).toBe("");
  });
  it("estoque avisa o que repor", () => {
    const { tabela } = MONTAR.estoque(base());
    const situacao = tabela.colunas.find((c) => c.id === "situacao");
    expect(textoDe(situacao, tabela.linhas.find((p) => p.name === "Burger" || p.nome === "Burger"))).toBe("Repor");
  });
});

describe("pesquisa", () => {
  const { tabela } = MONTAR.cupom(base());
  it("busca sem acento e filtro valem juntos; os critérios saem escritos", () => {
    const filtros = { situacao: "Cancelado" };
    expect(pesquisar({ ...tabela, busca: "", filtros }).map((o) => o.id)).toEqual([ORDERS[3].id]);
    expect(pesquisar({ ...tabela, busca: "balcao" }).map((o) => o.id)).toEqual([ORDERS[1].id]);
    expect(pesquisar({ ...tabela, busca: "bia", filtros })).toEqual([]);
    expect(criterios({ ...tabela, busca: " bia ", filtros })).toEqual([["Busca", "bia"], ["Situação", "Cancelado"]]);
    expect(filtrosDe(tabela.colunas, tabela.linhas).find((f) => f.id === "situacao").opcoes).toContain("Pago");
  });
  it("ordena número e deixa sem valor no fim nos dois sentidos", () => {
    const linhas = [{ v: 2 }, { v: null }, { v: 10 }];
    const c = { id: "v", tipo: "inteiro" };
    expect(ordenar(linhas, c, 1).map((l) => l.v)).toEqual([2, 10, null]);
    expect(ordenar(linhas, c, -1).map((l) => l.v)).toEqual([10, 2, null]);
  });
});

describe("exportação", () => {
  it("o fechamento tem uma folha por tela, com número de verdade e de onde veio", () => {
    const folhas = folhasDoFechamento(base(), PESQUISAS, RELATORIOS_IDS);
    const livro = montarPlanilha(XLSX, [...folhas, folhaDeInformacoes([["Empresa", "Loja"]])]);
    expect(livro.SheetNames).toHaveLength(RELATORIOS_IDS.length + 2);
    const resumo = XLSX.utils.sheet_to_json(livro.Sheets.Resumo, { header: 1 });
    expect(resumo[1]).toEqual(["Vendas", 251.3, 170]);
    expect(XLSX.utils.sheet_to_json(livro.Sheets.Sobre, { header: 1 })[1]).toEqual(["Empresa", "Loja"]);
    expect(() => XLSX.write(livro, { type: "buffer", bookType: "xlsx" })).not.toThrow();
  });
  it("o PDF escapa o que o cliente escreveu", () => {
    const html = htmlDaPesquisa({ titulo: "X", loja: "<b>Loja", pares: [["Busca", "<img>"]], colunas: [{ id: "a", titulo: "A" }], linhas: [{ a: "<script>alert(1)</script>" }] });
    expect(html).not.toMatch(/<img>|<b>Loja|<script>alert/);
  });
});

describe("tela", () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  let root, el;
  afterEach(() => { act(() => root?.unmount()); document.body.innerHTML = ""; });
  const texto = () => document.body.textContent.replace(/\u00a0/g, " ");
  const clicar = (alvo) => act(async () => alvo.click());
  const botao = (nome) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === nome);
  async function montar(aba, extra = {}) {
    el = document.body.appendChild(document.createElement("div")); root = createRoot(el);
    const props = { orders: ORDERS, products: PRODUTOS, pesquisas: PESQUISAS, pdvs: PDVS, lojaInfo: { id: 9, nome: "Loja" }, vendePorPeso: true, mudarDeTela: vi.fn(), irPara: vi.fn(), telaLiberada: () => true, ...extra };
    const desenhar = (a) => act(async () => root.render(<RelatoriosAdmin {...props} aba={a} />));
    await desenhar(aba);
    await vi.waitFor(async () => { await act(async () => {}); expect(document.querySelector(".rs-pesquisa")).not.toBeNull(); }, { timeout: 20000 });
    return { ...props, desenhar };
  }

  it.each(RELATORIOS_IDS)("abre %s e o que a primeira linha mostra", async (aba) => {
    await montar(aba);
    const linha = document.querySelector(".rs-tabela .rs-link");
    if (!linha) return;
    const antes = texto().length;
    await clicar(linha);
    expect(texto().length).toBeGreaterThan(antes);
  }, 30000);

  it("o aviso leva à lista já filtrada, e Limpar volta a mostrar tudo", async () => {
    const { mudarDeTela, desenhar } = await montar("cupom");
    await clicar(botao("Ver"));
    expect(mudarDeTela).not.toHaveBeenCalled(); // é na mesma tela
    expect(document.querySelectorAll(".rs-tabela tbody tr")).toHaveLength(1);
    expect(texto()).toContain("1 pedido na sua pesquisa");
    await clicar(botao("Limpar"));
    expect(document.querySelectorAll(".rs-tabela tbody tr").length).toBeGreaterThan(1);
    await desenhar("vendas");
    expect(botao("Limpar")).toBeUndefined();
  }, 30000);

  it("pedido: o detalhe imprime e mostra o cupom completo", async () => {
    await montar("cupom");
    await clicar(document.querySelector(".rs-tabela .rs-link"));
    expect(texto()).toContain("Imprimir ou enviar");
    await clicar(botao("Ver completo"));
    expect(document.querySelector("[role=dialog]")).not.toBeNull();
  }, 30000);

  it("satisfação abre com todas as pesquisas; as vendas continuam em 30 dias", async () => {
    await montar("satisfacao", { pesquisas: [...PESQUISAS, { ...PESQUISAS[0], id: 9, criadoEmISO: ha(200) }] });
    expect(document.querySelectorAll(".rs-tabela tbody tr")).toHaveLength(3);
  }, 30000);

  it("loja sem balança cai na visão geral e não mostra Quilo", async () => {
    await montar("quilo", { vendePorPeso: false });
    expect(document.querySelector("h1").textContent).toBe("Resultados");
    expect([...document.querySelectorAll(".rs-trocar option")].map((o) => o.value)).not.toContain("quilo");
  }, 30000);
});

// @vitest-environment jsdom
// Compara a Operação Mobile nova com a antiga (cópia textual do HEAD no fim deste arquivo).
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { achar, clicar, limpar, montarPar as montarParBase, telaParaAPessoa } from "../lib/testing/compararAntigoNovo.jsx";
import { AMOSTRAS } from "../lib/testing/stubDePropsTeste.jsx";
import OperacaoNova from "./OperacaoMobileView.jsx";
// Imports usados pela cópia do código antigo (no fim do arquivo).
import { useEffect, useMemo, useState } from "react";
import { Bell, Bike, CalendarCheck, CheckCircle2, ChefHat, ClipboardList, Clock, CreditCard, Hourglass, Receipt, TrendingUp, Utensils, Wallet, Wine } from "lucide-react";
import CentralDePedidos from "./CentralDePedidos";
import OpEntregas from "./operacional/OpEntregas";
import OperationalBottomNav from "../components/OperationalBottomNav";
import { OperationalBrandLogo } from "../components/BrandLogo";
import preguicoso from "../components/preguicoso.jsx";
import BlocoDoIfood from "../components/ifood/BlocoDoIfood.jsx";
import { useParametrosCaixa } from "../hooks/useParametrosCaixa";
import { supabase } from "../lib/supabase";
import { formatCurrency } from "../lib/formatCurrency.js";
import { OP_MODULOS, OP_MODULO_ENTREGAS } from "../lib/modulosOperacionais.js";
import { numeroPedidoDigitos } from "../lib/numeroPedido";
import { taxaDaMesa, totalDoPedido } from "../lib/parametrosCaixa";
import { abrirCupomTermico, htmlPedidoProducao } from "./pdv/pdvCuponsTermicos";

vi.mock("./CentralDePedidos", async () => ({ default: (await import("../lib/testing/stubDePropsTeste.jsx")).criarStub("pedidos") }));
vi.mock("./CentralDoCaixa", async () => ({ default: (await import("../lib/testing/stubDePropsTeste.jsx")).criarStub("caixa") }));
vi.mock("./CentralDaCozinha", async () => ({ default: (await import("../lib/testing/stubDePropsTeste.jsx")).criarStub("cozinha") }));
vi.mock("./CentralDoBar", async () => ({ default: (await import("../lib/testing/stubDePropsTeste.jsx")).criarStub("bar") }));
vi.mock("./OperationalCentral", async () => ({ default: (await import("../lib/testing/stubDePropsTeste.jsx")).criarStub("central") }));
vi.mock("./operacional/OpEntregas", async () => ({ default: (await import("../lib/testing/stubDePropsTeste.jsx")).criarStub("entregas") }));
vi.mock("../components/ifood/BlocoDoIfood.jsx", async () => ({ default: (await import("../lib/testing/stubDePropsTeste.jsx")).criarStub("ifood") }));
vi.mock("../hooks/useParametrosCaixa", async () => {
  const { PARAMETROS_PADRAO } = await vi.importActual("../lib/parametrosCaixa");
  return { useParametrosCaixa: () => ({ parametros: { ...PARAMETROS_PADRAO, taxaServico: { padrao: 10 } } }) };
});
vi.mock("./pdv/pdvCuponsTermicos", () => ({
  abrirCupomTermico: (...a) => { globalThis.__impr.push(["abrir", ...a]); },
  htmlPedidoProducao: (d) => JSON.stringify(d),
  imprimirComprovanteConvenio: () => {},
}));

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(AGORA); globalThis.__impr = []; });
afterEach(() => { limpar(); vi.useRealTimers(); });

const AGORA = new Date("2026-12-16T15:00:00-03:00").getTime();
const hoje = (min) => new Date(AGORA - min * 60000).toISOString();
const orders = [
  { id: "a", numero: 7, status: "received", paymentStatus: "pending", table: "Mesa 1", command: "CMD-1", createdAtISO: hoje(5), items: [{ name: "Burger", quantity: 2, price: 30 }, { name: "Suco", quantity: 1, price: 8 }] },
  { id: "b", status: "preparing", paymentStatus: "paid", table: "Externo", command: "EXT-5", createdAtISO: hoje(70), items: [{ name: "Pizza", quantity: 1, price: 45 }], observation: "sem cebola" },
  { id: "c", status: "ready", paymentStatus: "pending", table: "Externo", command: "EXT-9", createdAtISO: hoje(130), origem: "ifood", items: [{ name: "Burger", quantity: 1, price: 30 }] },
  { id: "d", status: "ready", paymentStatus: "pending", table: "Externo", command: "EXT-10", createdAtISO: hoje(20), items: [{ name: "Torta", quantity: 3, price: 12 }], setorStatus: { Sobremesa: "ready" } },
  { id: "e", status: "ready", paymentStatus: "paid", table: "Mesa 2", command: "CMD-2", createdAtISO: hoje(3000), origem: "whatsapp", items: [{ name: "Suco", quantity: 1, price: 8 }, { name: "Burger", quantity: 1, price: 30 }] },
  { id: "f", status: "delivered", paymentStatus: "paid", table: "Mesa 3", createdAtISO: hoje(15), items: [{ name: "Burger", quantity: 1, price: 30 }] },
  { id: "g", status: "delivered", paymentStatus: "pending", table: "Mesa 4", createdAtISO: hoje(10), items: [{ name: "Suco", quantity: 4, price: 8 }] },
  { id: "h", status: "cancelled", paymentStatus: "pending", table: "Mesa 5", createdAtISO: hoje(9), items: [{ name: "Burger", quantity: 1, price: 30 }] },
  { id: "i", status: "received", paymentStatus: "paid", table: "Mesa 6", items: [] },
];
const products = [
  { id: 1, name: "Burger", category: "Lanches", setorId: 1, active: true },
  { id: 2, name: "Suco", category: "Bebidas", setorId: null, active: true },
  { id: 3, name: "Pizza", category: "Pizzas", setorId: 3, active: true },
  { id: 4, name: "Torta", category: "Sobremesas doces", active: true },
];
const setores = [
  { id: 1, nome: "Cozinha", ativo: true }, { id: 2, nome: "Bar", ativo: true }, { id: 3, nome: "Pizzaria", ativo: true },
  { id: 4, nome: " cozinha ", ativo: true }, { id: 5, nome: "Velho", ativo: false },
];
AMOSTRAS.orders = orders;

const PERMS_TOTAL = { pedidos: true, cozinha: true, bar: true, caixa: true, total: true };
function fabrica(extra = {}) {
  return () => {
    const chamadas = [];
    const reg = (nome) => (...a) => { chamadas.push([nome, ...a]); };
    return {
      log: () => chamadas,
      props: {
        fiscalVendaPdv: { ctx: { x: 1 }, emitente: { cnpj: "1" }, config: { c: 2 } },
        orders, products, setores, formasPagamento: [{ id: 1, nome: "Pix" }], lojaInfo: { id: 9, nome: "Loja Teste" },
        usuarioNome: "Ana", clientes: [{ id: 1 }], currentUser: { id: 3 }, operadorCaixaAtual: { id: 4 }, empresasConvenio: [{ id: 5 }], impressoras: [{ id: 6 }],
        fidCaixa: { a: 1 }, podeCancelarPedido: true,
        updateOrderStatus: reg("update"), marcarEntregue: reg("entregue"), marcarSetorPronto: reg("setorPronto"), baixarComandas: reg("baixar"),
        confirmarRetirada: reg("retirada"), cancelarPedido: reg("cancelar"), onFechar: reg("fechar"), onTabChange: reg("tab"),
        ...extra,
      },
    };
  };
}
const stubDe = (el) => el.querySelector("[data-stub]");
const propsDe = (el) => stubDe(el).__props;
async function esperarTela() { for (let i = 0; i < 4; i++) await act(async () => { await vi.advanceTimersByTimeAsync(5); }); }

// Design System: sem emojis nem classes de cor nos dados entregues às telas; Entregas e "acesso não autorizado" com o
// cabeçalho e os botões padrão. Compara os dados entregues a cada tela e os botões que a pessoa usa.
const semDadosVisuais = (t) => t.replace(/,?"(?:ic|c|tint)":"[^"]*"/g, "").replace(/🔒 /gu, "");
const retrato = (html) => {
  const d = document.createElement("div");
  d.innerHTML = html;
  return {
    telas: [...d.querySelectorAll("[data-stub]")].map((e) => [e.dataset.stub, semDadosVisuais(e.textContent)]),
    botoes: telaParaAPessoa(html).botoes,
    negado: d.textContent.includes("Acesso não autorizado"),
  };
};
const montarPar = (antigo, novo, fab) => montarParBase(antigo, novo, fab, retrato);

describe("OperacaoMobileView: novo × antigo", () => {
  for (const tabInicial of [null, "central", "pedidos", "caixa", "cozinha", "bar", "entregas", "invalida"]) {
    it(`telas por aba (${tabInicial}) com acesso total e com entregas`, async () => {
      for (const perms of [PERMS_TOTAL, { ...PERMS_TOTAL, entregas: true }]) {
        const par = await montarPar(OperacaoAntiga, OperacaoNova, fabrica({ perms, tabInicial }));
        await esperarTela();
        par.iguais(`aba ${tabInicial}`);
        limpar();
      }
    });
  }

  it("acessos parciais: aba padrão, aba negada, sem acesso", async () => {
    const casos = [
      { pedidos: true }, { cozinha: true }, { bar: true }, { caixa: true }, { entregas: true },
      { pedidos: true, caixa: true }, {}, { total: true }, { pedidos: true, cozinha: true, bar: true, caixa: true },
    ];
    for (const perms of casos) {
      for (const tabInicial of [null, "caixa", "pedidos", "cozinha", "entregas"]) {
        const par = await montarPar(OperacaoAntiga, OperacaoNova, fabrica({ perms, tabInicial }));
        await esperarTela();
        par.iguais(`${JSON.stringify(perms)} / ${tabInicial}`);
        limpar();
      }
    }
  });

  it("navegação: onNavigate/onOpen, aba negada, voltar para a Central e onTabChange", async () => {
    const par = await montarPar(OperacaoAntiga, OperacaoNova, fabrica({ perms: { pedidos: true, entregas: true }, tabInicial: null }));
    await esperarTela();
    const ir = (id) => par.passo(`ir ${id}`, async (el) => { propsDe(el).onNavigate?.(id) ?? propsDe(el).onOpen?.(id); await esperarTela(); });
    await ir("caixa");
    expect(par.b.el.textContent).toContain("Acesso não autorizado");
    await par.passo("voltar", async (el) => { clicar(achar(el, "button", "Voltar para a Central")); await esperarTela(); });
    await ir("pedidos");
    await ir("entregas");
    await ir("central");
    await par.passo("sair", async (el) => { propsDe(el).onExit?.(); });
    await par.rerender("rota muda", (p) => ({ ...p, tabInicial: "pedidos" }));
    await par.rerender("rota inválida", (p) => ({ ...p, tabInicial: "caixa" }));
    await par.rerender("novos pedidos", (p) => ({ ...p, orders: orders.slice(0, 4) }));
    await par.rerender("sem dados", (p) => ({ ...p, orders: [], products: [], setores: [] }));
  });

  it("Central de Pedidos: filtro por setor e ações (aceitar, pronto, entregue, cancelar, imprimir)", async () => {
    const par = await montarPar(OperacaoAntiga, OperacaoNova, fabrica({ perms: PERMS_TOTAL, tabInicial: "pedidos" }));
    await esperarTela();
    for (const setor of ["Cozinha", "Bar", "Pizzaria", "todos", "caixa"]) {
      await par.passo(`filtro ${setor}`, async (el) => { propsDe(el).onFiltroChange(setor); await esperarTela(); });
    }
    await par.passo("ações dos pedidos", async (el) => {
      const p = propsDe(el);
      for (const o of orders) { const a = p.acaoPrincipal(o); a?.fn?.(); }
      p.cancelarPedido("a", "motivo");
    });
    await par.passo("imprimir", async (el, ctx) => {
      const p = propsDe(el);
      globalThis.__impr = [];
      await p.imprimirTicketOperacional(orders[0], "kitchen");
      await p.imprimirTicketOperacional(orders[1], "bar", ["Bar"]);
      await p.imprimirTicketOperacional(orders[4], "bar", ["Bar", "Cozinha"]);
      await p.imprimirTicketOperacional({ id: "z", table: "Mesa 9", items: [] }, "kitchen");
      await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
      ctx.log().push(["impressoes", ...globalThis.__impr]);
    });
    expect(par.b.ctx.log().find((c) => c[0] === "impressoes").length).toBeGreaterThan(2);
  });

  it("Cozinha e Bar: ações dos setores", async () => {
    for (const tabInicial of ["cozinha", "bar"]) {
      const par = await montarPar(OperacaoAntiga, OperacaoNova, fabrica({ perms: PERMS_TOTAL, tabInicial }));
      await esperarTela();
      await par.passo("ações", async (el, ctx) => {
        const p = propsDe(el);
        p.onIniciarPreparo("a"); p.onMarcarSetorPronto("a", "Cozinha", ["Cozinha"]); p.onBaixarEntregue("c");
        globalThis.__impr = [];
        await p.imprimirTicketOperacional(orders[0], p.context, ["Cozinha"]);
        await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
        ctx.log().push(["impressoes", ...globalThis.__impr]);
      });
      limpar();
    }
  });

  it("Caixa: onMarcarPronto só com acesso à cozinha", async () => {
    for (const perms of [PERMS_TOTAL, { caixa: true }, { caixa: true, cozinha: true }]) {
      const par = await montarPar(OperacaoAntiga, OperacaoNova, fabrica({ perms, tabInicial: "caixa" }));
      await esperarTela();
      await par.passo("marcar pronto", (el) => { const b = propsDe(el).blocoIfood.props.onMarcarPronto; b?.("x"); });
      limpar();
    }
  });
});


// ════════════════════════════════════════════════════════════
// CÓPIA TEXTUAL do código antigo (git HEAD 023d6193, src/App.jsx), só para comparação. Não editar.
// ════════════════════════════════════════════════════════════
/* eslint-disable */
const CentralDoCaixa = preguicoso(() => import("../pages/CentralDoCaixa"));
const CentralDaCozinha = preguicoso(() => import("../pages/CentralDaCozinha"));
const CentralDoBar = preguicoso(() => import("../pages/CentralDoBar"));
const OperationalCentral = preguicoso(() => import("../pages/OperationalCentral"));
function formatarDuracaoMin(mins) {
  const minutosTotais = Math.max(0, Math.round(Number(mins) || 0));
  if (minutosTotais < 60) return `${minutosTotais}min`;
  const h = Math.floor(minutosTotais / 60), mm = minutosTotais % 60;
  // Espaçamento elegante entre hora e minuto ("50h 25min"); minutos zerados
  // somem ("2h") para uma leitura mais limpa/gourmet.
  return mm === 0 ? `${h}h` : `${h}h ${mm}min`;
}

function orderTotal(order) {
  let acumulado = 0;
  for (const linha of order.items) {
    acumulado += linha.price * linha.quantity;
  }
  return acumulado;
}
function OperacaoMobileView({ fiscalVendaPdv = null, orders = [], updateOrderStatus, marcarEntregue, confirmarRetirada = async () => {}, marcarSetorPronto = async () => {}, baixarComandas, products = [], setores = [], formasPagamento = [], lojaInfo, perms = { pedidos: true, cozinha: true, bar: true, caixa: true, total: true }, usuarioNome = "", tabInicial = null, onTabChange = null, onFechar = null, cancelarPedido, podeCancelarPedido = false, fidCaixa = null, clientes = [], currentUser = null, operadorCaixaAtual = null, empresasConvenio = [], impressoras = [] }) {
  // Módulos liberados para este usuário (ordem fixa)
  const liberados = [...OP_MODULOS.filter((m) => perms[m.id]), ...(perms.entregas ? [OP_MODULO_ENTREGAS] : [])];
  // Itens da bottom nav única (OperationalBottomNav) — "Central" só entra
  // quando há mais de um módulo liberado (mesma regra de sempre). Calculado
  // uma vez aqui (fonte única) em vez de cada tela decidir sozinha.
  const navItems = liberados.length > 1 ? [{ id: "central", label: "Central" }, ...liberados] : liberados;
  const permitido = (t) => t === "central" || (perms[t] === true);
  // Tela inicial: rota (tabInicial) tem prioridade. Senão: acesso a TODOS os módulos → Central;
  // acesso parcial → abre direto no primeiro módulo que o usuário tem.
  const tabValida = (t) => t && (t === "central" || permitido(t));
  const temTodos = OP_MODULOS.every((m) => perms[m.id]);
  const tabPadrao = temTodos ? "central" : (liberados[0]?.id || "central");
  const [tab, setTabState] = useState(tabValida(tabInicial) ? tabInicial : tabPadrao);
  const setTab = (t) => { setTabState(t); onTabChange?.(t); };
  // Sincroniza com a rota (voltar/avançar do navegador → /operacional/:sub)
  useEffect(() => { if (tabValida(tabInicial) && tabInicial !== tab) setTabState(tabInicial); }, [tabInicial]);
  const [filtroCentral, setFiltroCentral] = useState("todos"); // todos | cozinha | bar
  // Origem: iFood (migration 345), WhatsApp (pedido feito na conversa, migration 247), Delivery (externo) ou Mesa / QR.
  const origemDe = (o) => (o.origem === "ifood" ? { l: "iFood", ic: "🛍️" } : o.origem === "whatsapp" ? { l: "WhatsApp", ic: "💬" } : (o.table === "Externo" || /^EXT-/.test(o.command || "")) ? { l: "Delivery", ic: "🛵" } : { l: "Mesa / QR", ic: "🍽️" });
  const setorPorNome = useMemo(() => { const m = {}; products.forEach((p) => { if (p.setorId != null) m[p.name] = p.setorId; }); return m; }, [products]);
  const catPorNome = useMemo(() => { const m = {}; products.forEach((p) => { m[p.name] = p.category; }); return m; }, [products]);
  const setorNomePorId = useMemo(() => { const m = {}; setores.forEach((s) => { if (s.id != null) m[s.id] = s.nome; }); return m; }, [setores]);
  // Ordem dos setores = ordem de cadastro (setores ativos), sem duplicar por nome
  // (defensivo: evita setor repetido no filtro/agrupamento se a origem tiver duplicidade).
  const normSetor = (s) => String(s || "").trim().toLowerCase();
  const ordemSetores = useMemo(() => {
    const vistos = new Set(); const out = [];
    setores.filter((s) => s.ativo !== false).forEach((s) => {
      const k = normSetor(s.nome);
      if (k && !vistos.has(k)) { vistos.add(k); out.push(s.nome); }
    });
    return out;
  }, [setores]);
  const iconeSetor = (nome) => /bar|bebida|drink/i.test(nome) ? "🍹" : /sobremesa|doce|sweet|confeit/i.test(nome) ? "🍰" : "👨‍🍳";
  const metaSetor = (nome) => ({ label: nome, ic: iconeSetor(nome) });
  const barLike = (nome) => /bar|bebida|drink/i.test(nome);
  // Setor REAL do item: o setor CADASTRADO a que o produto está vinculado (dinâmico).
  // Sem vínculo, cai na heurística por categoria (Bar/Sobremesa/Cozinha).
  const setorDoItem = (it) => {
    const sid = setorPorNome[it.name];
    const nome = sid != null ? (setorNomePorId[sid] || "") : "";
    if (nome) return nome;
    const cat = catPorNome[it.name] || "";
    if (/bebida|drink|suco|refri/i.test(cat)) return "Bar";
    if (/sobremesa|doce|bolo|sweet/i.test(cat)) return "Sobremesa";
    return "Cozinha";
  };
  const itensDoSetor = (o, setor) => (o.items || []).filter((it) => setorDoItem(it) === setor);
  const qtdItens = (o, setor) => itensDoSetor(o, setor).reduce((s, it) => s + it.quantity, 0);
  // Setores presentes no pedido, na ordem de cadastro (extras ao fim).
  const setoresPresentes = (o) => {
    const pres = [...new Set((o.items || []).map(setorDoItem))];
    return [...ordemSetores.filter((n) => pres.includes(n)), ...pres.filter((n) => !ordemSetores.includes(n))];
  };
  const setorPronto = (o, s) => (o.setorStatus || {})[s] === "ready";

  // Fluxo operacional independe do pagamento: o pedido continua na Cozinha/Bar/Pedidos
  // até ser ENTREGUE (mesmo já pago). Só conclui com pago E entregue.
  const ativos = orders.filter((o) => o.status !== "cancelled" && o.status !== "delivered");
  // Contas do Caixa: todo pedido ativo aparece imediatamente (pode pagar a qualquer momento);
  // sai da lista só quando estiver pago E retirado.
  const contas = orders.filter((o) => o.status !== "cancelled" && !(o.paymentStatus === "paid" && o.status === "delivered") && !(o.origem === "ifood" && o.paymentStatus !== "paid"));
  const contasAbertas = contas.filter((o) => o.paymentStatus !== "paid"); // contas ainda não pagas (badge da Central)
  const minutos = (o) => o.createdAtISO ? Math.max(0, Math.floor((Date.now() - new Date(o.createdAtISO).getTime()) / 60000)) : null;
  const haTxt = (o) => { const m = minutos(o); return m == null ? "" : (m < 1 ? "agora" : m < 60 ? `há ${m} min` : `há ${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}`); };
  // Telefone mascarado: oculta tudo menos os 4 últimos dígitos (privacidade na operação)
  const telMascarado = (t) => { const d = String(t || "").replace(/\D/g, ""); return d.length >= 4 ? `****-${d.slice(-4)}` : ""; };
  // Número curto do pedido: o da loja (servidor, migration 247 — igual em todas
  // as telas e aparelhos); pedidos antigos sem número usam a contagem do dia.
  const numeroPedido = useMemo(() => {
    const porDia = {}; const map = {};
    [...orders].filter((o) => o.createdAtISO).sort((a, b) => new Date(a.createdAtISO) - new Date(b.createdAtISO)).forEach((o) => {
      const dia = new Date(o.createdAtISO).toLocaleDateString("pt-BR");
      porDia[dia] = (porDia[dia] || 0) + 1;
      map[o.id] = Number(o.numero) > 0 ? Number(o.numero) : porDia[dia];
    });
    return map;
  }, [orders]);
  const { parametros: parametrosCaixa } = useParametrosCaixa(supabase, lojaInfo?.id ?? null);
  const totalCom = (o) => totalDoPedido(o, parametrosCaixa.taxaServico);
  const novos = ativos.filter((o) => o.status === "received");
  const emPreparo = ativos.filter((o) => o.status === "preparing");
  const prontos = ativos.filter((o) => o.status === "ready");

  // Pedido externo (delivery/retirada) deve estar PAGO antes de liberar a entrega.
  const ehExterno = (o) => o.table === "Externo" || /^EXT-/.test(o.command || "");
  const bloqueadoPorPagamento = (o) => ehExterno(o) && o.paymentStatus !== "paid";
  const acaoPrincipal = (o) =>
    o.status === "received" ? { l: "Aceitar", fn: () => updateOrderStatus(o.id, "preparing"), c: "bg-[#F38525] text-[#182230]" }
    : o.status === "preparing" ? { l: "Marcar pronto", fn: () => updateOrderStatus(o.id, "ready"), c: "bg-[#16A34A] text-white" }
    : o.status === "ready" ? (bloqueadoPorPagamento(o)
        ? { l: o.origem === "ifood" ? "Despache pelo Caixa" : "🔒 Aguardando pagamento", fn: null, c: "bg-[#F3F4F6] text-[#98A2B3]", disabled: true }
        : { l: "Entregue", fn: () => marcarEntregue(o.id), c: "bg-[#012E46] text-white" })
    : null;
  // Comanda operacional (Pedidos/Cozinha/Bar): cupom térmico de produção
  // (modelo 3 do PDV), um ticket por setor quando há vários setores no pedido.
  async function imprimirTicketOperacional(pedido, contexto, setoresNoPedido = []) {
    const numero = numeroPedido[pedido.id] ?? "";
    const setoresAlvo = setoresNoPedido.length ? setoresNoPedido : setoresPresentes(pedido);
    const lista = setoresAlvo.length ? setoresAlvo : ["Cozinha"];
    lista.forEach((setorNome, i) => {
      const itens = itensDoSetor(pedido, setorNome);
      if (!itens.length && lista.length > 1) return;
      const tituloSetor = setorNome || (contexto === "bar" ? "Bar" : "Cozinha");
      setTimeout(() => {
        abrirCupomTermico(
          `${tituloSetor} · Pedido Nº ${numero || numeroPedidoDigitos(pedido)}`,
          htmlPedidoProducao({
            lojaInfo,
            setor: tituloSetor,
            pedidoNumero: numero || numeroPedidoDigitos(pedido),
            mesa: pedido.table || "",
            comanda: pedido.command || "",
            atendimento: pedido.table === "Externo" || /^Externo/i.test(pedido.table || "") ? "Delivery / Retirada" : "Salão",
            entradaISO: pedido.createdAtISO || null,
            itens: itens.length ? itens : (pedido.items || []),
            prioridade: pedido.prioritario === true,
            observacaoGeral: pedido.observation || pedido.observacao || "",
          }),
        );
      }, i * 350);
    });
  }
  const titulo = tab === "central" ? "Central Operacional" : tab === "pedidos" ? "Pedidos" : tab === "cozinha" ? "Cozinha" : tab === "bar" ? "Bar" : tab === "entregas" ? "Entregas" : "Venda PDV";

  // Central Operacional — tela dedicada (src/pages/OperationalCentral.jsx),
  // substitui totalmente o antigo grid de cards + cabeçalho compartilhado
  // (as demais abas — pedidos/cozinha/bar/caixa — continuam usando o layout
  // abaixo, inalterado). KPIs e contagens por módulo vêm dos dados reais já
  // carregados nesta função (orders/products/setores), não são fixos.
  if (tab === "central") {
    const mesasAbertas = new Set(ativos.filter((o) => !ehExterno(o)).map((o) => o.table)).size;
    const hojeStr = new Date().toLocaleDateString("pt-BR");
    const faturamentoTurno = orders
      .filter((o) => o.paymentStatus === "paid" && o.createdAtISO && new Date(o.createdAtISO).toLocaleDateString("pt-BR") === hojeStr)
      .reduce((s, o) => s + totalCom(o), 0);
    // Mesmas definições já usadas no Caixa (src/pages/CentralDoCaixa.jsx):
    // "aguardando pagamento" = conta não paga E ainda não pronta (categoriaDe
    // "aguardando"); "contas em aberto" = todas as contas que ainda precisam
    // de alguma ação do caixa (não pagas OU pagas aguardando retirada) —
    // mesmo array `contas`; "total a receber" = soma das não pagas.
    const aguardandoPagamento = contas.filter((o) => o.paymentStatus !== "paid" && o.status !== "ready").length;
    const totalReceberCentral = contasAbertas.reduce((s, o) => s + totalCom(o), 0);
    const qtdPorTipoSetor = (bar) => ativos.reduce((acc, o) => acc + (o.items || []).filter((it) => barLike(setorDoItem(it)) === bar).reduce((s, it) => s + it.quantity, 0), 0);
    const ICONE_MODULO = { pedidos: ClipboardList, cozinha: ChefHat, bar: Wine, caixa: CreditCard, entregas: Bike };
    const TINT_MODULO = { pedidos: "#F38525", cozinha: "#f38525", bar: "#012E46", caixa: "#16a34a", entregas: "#012E46" };
    const CONTAGEM_MODULO = { pedidos: ativos.length, cozinha: qtdPorTipoSetor(false), bar: qtdPorTipoSetor(true), caixa: contasAbertas.length };
    const modulosReais = liberados.map((m) => ({ id: m.id, label: m.label, desc: m.desc, icon: ICONE_MODULO[m.id], tint: TINT_MODULO[m.id], count: CONTAGEM_MODULO[m.id] }));
    // Variantes semânticas (ver OperationalMetricCard): info/warning/success
    // seguem EXATAMENTE a semântica de status de pedido já documentada em
    // docs/design-tokens.md (recebido/em preparo/pronto) — "Mesas abertas" e
    // "Contas em aberto" não são uma etapa do pipeline, ficam neutras.
    const kpisReais = [
      { label: "Mesas abertas", value: String(mesasAbertas), icon: Utensils, variant: "neutral" },
      { label: "Novos", value: String(novos.length), icon: Bell, variant: "info" },
      { label: "Em preparo", value: String(emPreparo.length), icon: Clock, variant: "warning" },
      { label: "Prontos", value: String(prontos.length), icon: CheckCircle2, variant: "success" },
      { label: "Aguardando pagamento", value: String(aguardandoPagamento), icon: Hourglass, variant: "warning" },
      { label: "Contas em aberto", value: String(contas.length), icon: Receipt, variant: "neutral" },
    ];
    const kpisFinanceirosReais = [
      { label: "Total a receber", value: formatCurrency(totalReceberCentral), icon: Wallet },
      { label: "Faturado hoje", value: formatCurrency(faturamentoTurno), icon: CalendarCheck },
      { label: "Turno atual", value: formatCurrency(faturamentoTurno), icon: TrendingUp },
    ];
    const roleLabel = perms.total ? "Acesso total" : (liberados.map((m) => m.label).join(" · ") || "Sem acesso");
    return (
      <OperationalCentral
        user={usuarioNome || lojaInfo?.nome || "Operador"}
        role={roleLabel}
        active={tab}
        modules={modulosReais}
        kpis={kpisReais}
        kpisFinanceiro={kpisFinanceirosReais}
        navItems={navItems}
        onOpen={(id) => setTab(id)}
        onExit={onFechar}
      />
    );
  }

  // Central de Pedidos — tela dedicada (src/pages/CentralDePedidos.jsx),
  // mesmo padrão da Central Operacional acima: substitui o cabeçalho/board
  // compartilhados só para esta aba. Toda a lógica de negócio (setores
  // dinâmicos, fila cronológica, status/pagamento, ações) continua sendo
  // calculada aqui, com os MESMOS helpers já usados pelas outras abas —
  // o componente só recebe os arrays prontos e formata a UI.
  if (tab === "pedidos" && permitido("pedidos")) {
    const setoresChip = (() => {
      const vistos = new Set(); const out = [];
      setores.filter((s) => s.ativo !== false && products.some((p) => p.setorId === s.id && p.active !== false)).forEach((s) => {
        const k = normSetor(s.nome);
        if (k && !vistos.has(k)) { vistos.add(k); out.push(s.nome); }
      });
      return out;
    })();
    const setorFiltrado = (filtroCentral !== "todos" && filtroCentral !== "caixa") ? filtroCentral : null;
    const porSetorEOrdem = (arr) => arr
      .filter((o) => setorFiltrado ? itensDoSetor(o, setorFiltrado).length > 0 : true)
      // Fila em ordem cronológica fixa: o mais antigo no topo (#1, #2, #3…),
      // para o atendimento seguir a ordem de chegada sem pedido novo "pular".
      .sort((a, b) => new Date(a.createdAtISO || 0) - new Date(b.createdAtISO || 0));
    const qtdSetorAtivos = (nome) => ativos.reduce((acc, o) => acc + qtdItens(o, nome), 0);
    const colunas = {
      novos: porSetorEOrdem(novos),
      preparo: porSetorEOrdem(emPreparo),
      prontos: porSetorEOrdem(prontos),
      pgto: porSetorEOrdem(contasAbertas),
    };
    const hojeStr = new Date().toLocaleDateString("pt-BR");
    const pedidosHoje = orders.filter((o) => o.createdAtISO && new Date(o.createdAtISO).toLocaleDateString("pt-BR") === hojeStr).length;
    const temposPreparo = emPreparo.map((o) => minutos(o)).filter((m) => m != null);
    const mediaPreparo = temposPreparo.length ? Math.round(temposPreparo.reduce((a, b) => a + b, 0) / temposPreparo.length) : null;
    const valorAguardando = contasAbertas.reduce((s, o) => s + totalCom(o), 0);
    // Mesmo "nível de acesso" já exibido no cabeçalho da Central Operacional
    // (perms/liberados computados uma vez no topo desta função) — reaproveitado
    // aqui, não é um dado novo.
    const nivelAcesso = perms.total ? "Acesso total" : (liberados.map((m) => m.label).join(" · ") || "Sem acesso");
    return (
      <CentralDePedidos
        blocoIfood={<BlocoDoIfood modo="pedidos" lojaId={lojaInfo?.id} orders={orders} produtos={products} />}
        usuarioNome={usuarioNome}
        lojaInfo={lojaInfo}
        onFechar={onFechar}
        navItems={navItems}
        onNavigate={(id) => setTab(id)}
        nivelAcesso={nivelAcesso}
        setoresChip={setoresChip}
        filtroCentral={filtroCentral}
        onFiltroChange={setFiltroCentral}
        qtdSetorAtivos={qtdSetorAtivos}
        colunas={colunas}
        listaTodos={porSetorEOrdem(ativos)}
        trendNovos={`${pedidosHoje} hoje`}
        trendPreparo={mediaPreparo != null ? `tempo médio ${formatarDuracaoMin(mediaPreparo)}` : "sem pedidos em preparo"}
        valorAguardando={valorAguardando}
        origemDe={origemDe}
        haTxt={haTxt}
        telMascarado={telMascarado}
        numeroPedido={numeroPedido}
        setoresPresentes={setoresPresentes}
        itensDoSetor={itensDoSetor}
        metaSetor={metaSetor}
        totalCom={totalCom}
        acaoPrincipal={acaoPrincipal}
        podeCancelarPedido={podeCancelarPedido}
        cancelarPedido={cancelarPedido}
        imprimirTicketOperacional={imprimirTicketOperacional}
      />
    );
  }

  // Caixa — tela dedicada (src/pages/CentralDoCaixa.jsx), mesmo padrão das
  // duas telas acima: só a camada de apresentação é nova. Toda a lógica
  // (formas de pagamento, baixar comandas, confirmar retirada) continua
  // vindo das props já recebidas por esta função, sem duplicação.
  if (tab === "caixa" && permitido("caixa")) {
    const hojeStrCaixa = new Date().toLocaleDateString("pt-BR");
    const faturadoHoje = orders
      .filter((o) => o.paymentStatus === "paid" && o.createdAtISO && new Date(o.createdAtISO).toLocaleDateString("pt-BR") === hojeStrCaixa)
      .reduce((s, o) => s + totalCom(o), 0);
    // Mesmo "nível de acesso" já exibido em Pedidos/Cozinha/Bar/Central
    // Operacional (perms/liberados computados uma vez no topo desta função).
    const nivelAcesso = perms.total ? "Acesso total" : (liberados.map((m) => m.label).join(" · ") || "Sem acesso");
    return (
      <CentralDoCaixa
        blocoIfood={<BlocoDoIfood modo="caixa" lojaId={lojaInfo?.id} orders={orders} produtos={products} formasPagamento={formasPagamento} ctxFiscal={fiscalVendaPdv?.ctx} impressoras={impressoras} onMarcarPronto={perms.cozinha ? (id) => updateOrderStatus(id, "ready") : undefined} />}
        usuarioNome={usuarioNome}
        lojaInfo={lojaInfo}
        onFechar={onFechar}
        navItems={navItems}
        onNavigate={(id) => setTab(id)}
        nivelAcesso={nivelAcesso}
        contas={contas}
        totalCom={totalCom}
        taxaDe={(o) => taxaDaMesa(parametrosCaixa.taxaServico, o.table)}
        formasPagamento={formasPagamento}
        baixarComandas={baixarComandas}
        confirmarRetirada={confirmarRetirada}
        haTxt={haTxt}
        numeroPedido={numeroPedido}
        telMascarado={telMascarado}
        faturadoHoje={faturadoHoje}
        fidCaixa={fidCaixa}
        subtotalDe={orderTotal}
        supabase={supabase}
        emitenteFiscal={fiscalVendaPdv?.emitente ?? null}
        configFiscalVenda={fiscalVendaPdv?.config}
        ctxFiscal={fiscalVendaPdv?.ctx}
        produtos={products}
        clientes={clientes}
        currentUser={currentUser}
        operadorCaixaAtual={operadorCaixaAtual}
        empresasConvenio={empresasConvenio}
        impressoras={impressoras}
      />
    );
  }

  // Cozinha (src/pages/CentralDaCozinha.jsx) e Bar (src/pages/
  // CentralDoBar.jsx) — tema CLARO nas duas. Eram a mesma tela
  // compartilhada (CentralDoSetor.jsx, tema escuro) antes de cada uma
  // ganhar sua própria tela dedicada; setoresPresentesSetor já filtra só
  // os itens desta aba, nunca mistura Cozinha com Bar — preservado
  // idêntico nas duas.
  if ((tab === "cozinha" || tab === "bar") && permitido(tab)) {
    const ehBar = tab === "bar";
    const naTabSetor = ehBar ? barLike : (nome) => !barLike(nome);
    const temNaTabSetor = (o) => setoresPresentes(o).some(naTabSetor);
    const porSetorEOrdem = (arr) => arr.filter(temNaTabSetor)
      .sort((a, b) => new Date(a.createdAtISO || 0) - new Date(b.createdAtISO || 0));
    // Mesmo "nível de acesso" já exibido em Pedidos/Central Operacional
    // (perms/liberados computados uma vez no topo desta função).
    const nivelAcesso = perms.total ? "Acesso total" : (liberados.map((m) => m.label).join(" · ") || "Sem acesso");
    const propsComuns = {
      usuarioNome, lojaInfo, onFechar, navItems, onNavigate: (id) => setTab(id), nivelAcesso,
      colunas: { novos: porSetorEOrdem(novos), preparo: porSetorEOrdem(emPreparo), prontos: porSetorEOrdem(prontos) },
      listaTodos: porSetorEOrdem(ativos),
      origemDe, haTxt, numeroPedido, itensDoSetor, metaSetor, setorPronto,
      setoresPresentes, setoresPresentesSetor: (o) => setoresPresentes(o).filter(naTabSetor),
      bloqueadoPorPagamento,
      onIniciarPreparo: (id) => updateOrderStatus(id, "preparing"),
      onMarcarSetorPronto: (id, sk, setores) => marcarSetorPronto(id, sk, setores),
      onBaixarEntregue: (id) => marcarEntregue(id),
      context: ehBar ? "bar" : "kitchen",
      podeCancelarPedido, cancelarPedido, imprimirTicketOperacional,
    };
    return ehBar ? <CentralDoBar {...propsComuns} /> : <CentralDaCozinha {...propsComuns} />;
  }

  return (
    <div className="tema-claro-area fixed inset-0 z-[60] w-full max-w-[100vw] overflow-x-hidden overflow-y-auto bg-[#F7F8FA]" data-theme="light" style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "calc(env(safe-area-inset-bottom) + 76px)" }}>
    <div className="mx-auto w-full max-w-md px-4 pt-4 sm:max-w-2xl sm:px-6 lg:max-w-4xl">
      <div className="mb-4 flex items-center gap-3 rounded-3xl border border-[#E5E7EB] bg-white p-4 shadow-[0_8px_24px_rgba(16,24,40,.06)]">
        <OperationalBrandLogo />
        <div className="min-w-0 flex-1"><p className="page-title text-base font-semibold text-[#182230]">{titulo}</p><p className="pp-cabe text-xs text-[#667085]">{lojaInfo?.nome || "Operação da loja"}{usuarioNome ? ` · ${usuarioNome}` : ""}</p></div>
        {onFechar && <button onClick={onFechar} className="min-h-[44px] shrink-0 rounded-2xl border border-[#FDA4AF] bg-[#FFF1F2] px-3.5 text-xs font-semibold text-[#B42318] transition hover:bg-[#FEE2E2]">✕ Sair</button>}
      </div>

      {/* Acesso não autorizado (guard por módulo) */}
      {!permitido(tab) && (
        <div className="rounded-[2rem] border border-[#FDA4AF] bg-[#FFF1F2] p-6 text-center">
          <p className="text-3xl">🔒</p>
          <p className="mt-2 page-title text-lg font-semibold text-[#182230]">Acesso não autorizado</p>
          <p className="mx-auto mt-1 max-w-xs text-sm text-[#475467]">Você não possui permissão para acessar este módulo. Entre em contato com o administrador do estabelecimento.</p>
          <button onClick={() => setTab("central")} className="button-primary mt-4 min-h-[44px] px-5 py-2.5 text-sm">Voltar para a Central</button>
        </div>
      )}

      {tab === "entregas" && permitido("entregas") && <OpEntregas />}

      <OperationalBottomNav items={navItems} active={tab} onNavigate={(id) => setTab(id)} />
    </div>
    </div>
  );
}
const OperacaoAntiga = OperacaoMobileView;
/* eslint-enable */

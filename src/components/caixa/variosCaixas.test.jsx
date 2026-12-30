// @vitest-environment jsdom
// Vários caixas abertos (migration 394): escolha no computador, painel da gestão, topo do PDV, estorno e abertura.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import EscolhaDoCaixa from "./EscolhaDoCaixa.jsx";
import EstornoDeVenda from "../admin/EstornoDeVenda.jsx";
import CaixaSessaoAdmin from "../../pages/admin/CaixaSessaoAdmin.jsx";
import PdvTopoCaixa from "../../pages/pdv/PdvTopoCaixa.jsx";
import { useCaixaDoComputador } from "../../hooks/useCaixaDoComputador.js";
import { ContextoCaixaDoComputador } from "../../lib/caixaDoComputador.js";
import { criarAcoesCaixa } from "../../app/acoesGestao.js";
import { notasDoCaixa, registrosDaSessaoDoCaixa } from "../../lib/relatorioFechamentoCaixa.js";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia ??= () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
let root, el;
const montar = async (tela) => {
  if (!root) { el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el); }
  await act(async () => root.render(tela));
};
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; document.body.innerHTML = ""; localStorage.clear(); });
const texto = () => document.body.textContent.replace(/\u00a0/g, " ");
const item = (id) => document.querySelector(`[data-testid="${id}"]`);
const botao = (t) => [...document.querySelectorAll("button")].find((b) => b.textContent.includes(t));
const clicar = (b) => act(async () => b.click());

const PDVS = [{ id: 1, numero: 1, codigo: "P1", nome: "Balcão" }, { id: 2, numero: 2, codigo: "P2", nome: "Salão" }];
const C1 = { id: 41, lojaId: 3, status: "aberto", pdvId: 1, valorAbertura: 100, abertoEmISO: "2026-12-26T12:00:00Z" };
const C2 = { id: 42, lojaId: 3, status: "aberto", pdvId: 2, valorAbertura: 50, abertoEmISO: "2026-12-26T12:10:00Z" };

describe("escolha do caixa", () => {
  it("um toque escolhe, sem mostrar valores", async () => {
    const onUsar = vi.fn();
    await montar(<EscolhaDoCaixa abertos={[C1, C2]} atualId={41} pdvs={PDVS} onUsar={onUsar} onFechar={() => {}} />);
    expect(texto()).toContain("Em uso aqui");
    expect(texto()).not.toContain("R$");
    await clicar(botao("PDV 2 · Salão"));
    expect(onUsar).toHaveBeenCalledWith(42);
  });
});

describe("caixa lembrado neste computador", () => {
  let atual;
  function Sonda(props) { atual = useCaixaDoComputador(props); return null; }
  it("usa o único, segue nele quando abre outro, lembra ao recarregar e pergunta se for fechado", async () => {
    await montar(<Sonda caixas={[C1]} lojaId={3} noPdv />);
    expect(atual.caixa.id).toBe(41);
    await montar(<Sonda caixas={[C2, C1]} lojaId={3} noPdv />);
    expect(atual.caixa.id).toBe(41);
    await act(async () => atual.usarCaixa(42));
    expect(atual.caixa.id).toBe(42);
    act(() => root.unmount()); root = null;
    await montar(<Sonda caixas={[C2, C1]} lojaId={3} noPdv />);
    expect(atual.caixa.id).toBe(42);
    await montar(<Sonda caixas={[C1, { ...C2, status: "fechado" }]} lojaId={3} noPdv />);
    expect(atual).toMatchObject({ caixa: null, precisaEscolher: true, fechouOdaqui: true });
    await montar(<Sonda caixas={[]} lojaId={3} noPdv />);
    expect(atual.precisaEscolher).toBe(false);
  });
  it("olhar o painel não fixa caixa nenhum", async () => {
    await montar(<Sonda caixas={[C1]} lojaId={3} noPdv={false} />);
    await montar(<Sonda caixas={[C1, C2]} lojaId={3} noPdv={false} />);
    expect(atual.caixa).toBeNull();
  });
});

describe("topo do PDV", () => {
  it("com vários, mostra o caixa e abre a troca; com um só, segue como antes", async () => {
    const trocar = vi.fn();
    await montar(<PdvTopoCaixa caixaAberto={C2} caixaDoPc={{ varios: true, nome: "PDV 2 · Salão", trocar }} />);
    expect(item("trocar-caixa").textContent).toContain("PDV 2 · Salão");
    await clicar(item("trocar-caixa"));
    expect(trocar).toHaveBeenCalled();
    await montar(<PdvTopoCaixa caixaAberto={C2} caixaDoPc={{ varios: false, nome: "PDV 2 · Salão", trocar }} />);
    expect(item("trocar-caixa")).toBeNull();
    expect(item("topo-caixa").textContent).toContain("Caixa 42");
  });
});

describe("painel Fechamento de Caixa", () => {
  const api = { fetchMovimentos: vi.fn(async (id) => (id === 42 ? [{ id: 1, tipo: "venda", valor: 30, descricao: "Venda Dinheiro" }] : [])) };
  it("gestão vê todos com o esperado e escolhe um", async () => {
    const onEscolherCaixa = vi.fn();
    await montar(<CaixaSessaoAdmin administrador caixaAberto={C1} abertos={[C1, C2]} variosAbertos onEscolherCaixa={onEscolherCaixa} pdvs={PDVS} api={api} />);
    const lista = item("caixas-abertos").textContent.replace(/\u00a0/g, " ");
    expect(lista).toContain("R$ 100,00");
    expect(lista).toContain("R$ 80,00");
    expect(botao("Fechar PDV 1")).toBeTruthy();
    await clicar(botao("PDV 2 · Salão"));
    expect(onEscolherCaixa).toHaveBeenCalledWith(42);
  });
  it("operador vê só o caixa dele, sem os outros nem os valores deles", async () => {
    await montar(<CaixaSessaoAdmin caixaAberto={C2} variosAbertos pdvs={PDVS} api={api} />);
    expect(item("caixas-abertos")).toBeNull();
    expect(texto()).not.toContain("PDV 1");
    expect(texto()).not.toContain("R$ 100,00");
  });
});

describe("estorno", () => {
  const PLANO = { vendaId: 3, total: 10, pedidos: ["P"], bloqueios: [], estoque: [], semRegistroDeEstoque: true, caixa: [{ forma: "Dinheiro", valor: 10 }], caixaId: 42 };
  const abertos = [{ id: 41, nome: "PDV 1 · Balcão" }, { id: 42, nome: "PDV 2 · Salão" }];
  const banco = () => ({ rpc: vi.fn(async (n, a) => ({ data: a.p_caixa_id ? PLANO : { ...PLANO, bloqueios: [{ codigo: "escolha_o_caixa_do_estorno" }] }, error: null })) });
  const tela = (supabase, caixaId) => <ContextoCaixaDoComputador.Provider value={{ caixaId, abertos }}><EstornoDeVenda supabase={supabase} vendaId={3} onFechar={() => {}} /></ContextoCaixaDoComputador.Provider>;
  it("sai do caixa deste computador, sem perguntar", async () => {
    const s = banco();
    await montar(tela(s, 42));
    expect(s.rpc).toHaveBeenCalledWith("app_venda_estorno_previa", { p_venda_id: 3, p_caixa_id: 42 });
    expect(item("estorno-caixa")).toBeNull();
    expect(texto()).toContain("lançada no PDV 2 · Salão");
  });
  it("computador sem caixa: pede para escolher antes de liberar", async () => {
    const s = banco();
    await montar(tela(s, null));
    expect(item("estorno-continuar")).toBeNull();
    await act(async () => { const c = item("estorno-caixa"); c.value = "41"; c.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(s.rpc).toHaveBeenLastCalledWith("app_venda_estorno_previa", { p_venda_id: 3, p_caixa_id: 41 });
    expect(item("estorno-continuar")).toBeTruthy();
  });
});

describe("abrir o segundo caixa", () => {
  const ctx = (podeAbrirMaisUm) => ({
    canAccess: () => true, currentUser: { id: 1 }, dbReady: true, lojaAtual: 3, caixaAberto: C1, caixasAbertos: [C1], politicaCaixa: { controla: true },
    notify: vi.fn(), auditar: vi.fn(), setCaixas: vi.fn(), servicos: { abrirCaixa: vi.fn(async () => C2), podeAbrirMaisUm },
  });
  it("só com a migration 394 no banco", async () => {
    const sem = ctx(async () => false);
    await criarAcoesCaixa(sem).abrirCaixaFn(50);
    expect(sem.servicos.abrirCaixa).not.toHaveBeenCalled();
    const com = ctx(async () => true);
    expect((await criarAcoesCaixa(com).abrirCaixaFn(50)).id).toBe(42);
    expect(com.setCaixas.mock.calls[0][0]([C2, C1]).map((c) => c.id)).toEqual([42, 41]);
  });
});

describe("fita do fechamento", () => {
  it("não soma registros nem notas de outro caixa", () => {
    const r = (id, dados) => ({ id, lojaId: 3, criadoEmISO: "2026-12-26T13:00:00Z", dados });
    const lista = [r(1, { caixaId: 42 }), r(2, { caixaId: 41 }), r(3, null), { ...r(4, {}), lojaId: 9 }];
    expect(registrosDaSessaoDoCaixa(lista, { lojaId: 3, desde: "2026-12-26T12:00:00Z", caixaId: 42 }).map((x) => x.id)).toEqual([1, 3]);
    const notas = [{ id: "a", pedidosIds: ["1"] }, { id: "b", pedidosIds: ["2"] }, { id: "c", pedidosIds: [] }, { id: "d", pedidosIds: ["fora-da-lista"] }];
    const pedidos = [{ id: "1", pdvId: 2 }, { id: "2", pdvId: 1 }];
    expect(notasDoCaixa(notas, { pedidos, caixa: C2 }).map((n) => n.id)).toEqual(["a", "c", "d"]);
    expect(notasDoCaixa(notas, { pedidos, caixa: { pdvId: null } })).toHaveLength(4);
  });
});

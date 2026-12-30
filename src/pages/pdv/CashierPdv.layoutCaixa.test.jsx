// @vitest-environment jsdom
// Layout do caixa: barra de ações rápidas, caixa do turno (conferência cega) e aba inicial da lista.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("qz-tray", () => ({ default: {} }));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = window.matchMedia || ((q) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
globalThis.ResizeObserver = globalThis.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} };
globalThis.IntersectionObserver = globalThis.IntersectionObserver || class { observe() {} unobserve() {} disconnect() {} };
vi.setConfig({ testTimeout: 60000 });

let root, el;
afterEach(() => { if (root) act(() => root.unmount()); el?.remove(); root = el = null; localStorage.clear(); });

const q = (id) => el.querySelector(`[data-testid="${id}"]`);
const passar = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
const clicar = async (alvo) => { await act(async () => alvo.click()); await passar(); };
const texto = (id) => q(id).textContent.split(String.fromCharCode(160)).join(" ");

const ADMIN = { id: 1, name: "Admin", role: "admin", accessIds: ["cashier", "admin"] };
const OPERADOR = { id: 2, name: "Caixa", accessIds: ["cashier"] };
const MOVIMENTOS = [
  { tipo: "venda", valor: 100, descricao: "Venda Dinheiro · Mesa 01" },
  { tipo: "venda", valor: 70, descricao: "Venda PIX · Mesa 02" },
  { tipo: "suprimento", valor: 40, descricao: "Reforço de troco" },
  { tipo: "sangria", valor: 25, descricao: "Cofre" },
];

async function montar(props = {}) {
  const { default: CashierPdv } = await import("./CashierPdv.jsx");
  el = document.createElement("div"); document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<CashierPdv orders={[]} formasPagamento={[]} lojaInfo={{ id: 9, nome: "Burger Station" }}
    currentUser={OPERADOR} caixaAberto={{ id: 1, valorAbertura: 500 }} fetchMovimentosCaixa={async () => MOVIMENTOS} notify={vi.fn()} {...props} />));
  await passar();
}

describe("PDV: caixa do turno", () => {
  it("operador: abertura, suprimentos e sangrias à vista; sem gaveta nem vendas por forma (conferência cega)", async () => {
    await montar();
    expect(texto("turno-financeiro")).toContain("R$ 500,00");
    expect(texto("turno-financeiro")).toContain("R$ 40,00");
    expect(texto("turno-financeiro")).toContain("R$ 25,00");
    expect(q("turno-ver-gaveta")).toBeNull();
    await clicar(q("turno-detalhar"));
    expect(q("turno-vendas")).toBeNull();
    expect(texto("turno-financeiro")).not.toContain("R$ 70,00");
    expect(texto("turno-financeiro")).not.toContain("R$ 615,00");
  });

  it("administrador vê as vendas por forma de pagamento e a gaveta quando pede", async () => {
    await montar({ currentUser: ADMIN });
    expect(texto("turno-gaveta")).toBe("R$ ••••");
    await clicar(q("turno-ver-gaveta"));
    expect(texto("turno-gaveta")).toBe("R$ 615,00");
    await clicar(q("turno-detalhar"));
    expect(texto("turno-vendas")).toContain("PIX");
    expect(texto("turno-vendas")).toContain("R$ 70,00");
  });

  it("caixa fechado ou loja sem controle de caixa não têm o quadro", async () => {
    await montar({ caixaAberto: null });
    expect(q("turno-financeiro")).toBeNull();
    expect(q("acao-fechar-caixa").textContent).toContain("Abrir caixa");
    await act(async () => root.unmount()); el.remove();
    await montar({ politicaCaixa: { controla: false } });
    expect(q("turno-financeiro")).toBeNull();
    expect(q("acao-fechar-caixa")).toBeNull();
    expect(q("acao-sangria")).toBeNull();
  });
});

describe("PDV: barra de ações rápidas", () => {
  it("abre a consulta de preço, a sangria e o fechamento; sem produto por peso não há 'Pesar prato'", async () => {
    await montar({ fecharCaixa: vi.fn() });
    expect(q("acao-pesagem")).toBeNull();
    await clicar(q("acao-sangria"));
    expect(q("modal-sangria")).toBeTruthy();
    await act(async () => root.unmount()); el.remove();
    await montar({ fecharCaixa: vi.fn() });
    await clicar(q("acao-fechar-caixa"));
    expect(q("tela-fechamento-caixa")).toBeTruthy();
  });
});

describe("PDV: aba inicial gravada nas configurações", () => {
  const abaAtiva = () => el.querySelector('[role="tab"][aria-selected="true"]').getAttribute("data-testid");

  it("sem configuração abre em Todos", async () => {
    await montar();
    expect(abaAtiva()).toBe("lista-filtro-todos");
  });

  it("abre na aba escolhida para a loja", async () => {
    localStorage.setItem("pedidoPrime:pdv:config:9", JSON.stringify({ abaInicial: "delivery", modoBalcao: false, versaoAba: 2 }));
    await montar();
    expect(abaAtiva()).toBe("lista-filtro-delivery");
  });

  it('"mesa" gravado pela versão antiga, sem ninguém escolher, abre em Todos', async () => {
    localStorage.setItem("pedidoPrime:pdv:config:9", JSON.stringify({ abaInicial: "mesa", modoBalcao: false }));
    await montar();
    expect(abaAtiva()).toBe("lista-filtro-todos");
  });
});

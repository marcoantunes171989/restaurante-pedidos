// @vitest-environment jsdom
// F12 e F11: sem resposta do banco o caixa não fecha, e o segundo clique não grava outra sangria.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("../../hooks/useExigirPinSupervisor", () => ({ useExigirPinSupervisor: () => false }));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = window.matchMedia || ((q) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
globalThis.ResizeObserver = globalThis.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} };
globalThis.IntersectionObserver = globalThis.IntersectionObserver || class { observe() {} unobserve() {} disconnect() {} };
vi.setConfig({ testTimeout: 60000 });

let root, el;
afterEach(() => { if (root) act(() => root.unmount()); el?.remove(); root = el = null; });
const q = (id) => document.querySelector(`[data-testid="${id}"]`);
const esperar = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
const clicar = async (alvo) => { await act(async () => alvo.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))); await esperar(); };

async function abrirPdv(fetchMovimentosCaixa, extra = {}) {
  const { default: CashierPdv } = await import("./CashierPdv.jsx");
  const fecharCaixa = vi.fn(async () => null); const notify = vi.fn();
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(<CashierPdv orders={[]} formasPagamento={[{ id: 1, nome: "Dinheiro", active: true }]} lojaInfo={{ id: 9, nome: "Loja" }}
    currentUser={{ id: 1, name: "Admin", role: "admin", accessIds: ["cashier", "admin"] }} caixaAberto={{ id: 5, lojaId: 9, valorAbertura: 100, abertoEmISO: "2026-12-25T10:00:00Z" }}
    fetchMovimentosCaixa={fetchMovimentosCaixa} fecharCaixa={fecharCaixa} notify={notify} {...extra} />));
  await esperar();
  return { fecharCaixa, notify };
}

async function fecharPeloF12(fetchMovimentosCaixa) {
  const { fecharCaixa, notify } = await abrirPdv(fetchMovimentosCaixa);
  expect(q("atalho-f12")).toBeNull(); // o botão vive só na barra
  await clicar(q("acao-fechar-caixa"));
  await clicar(q("fechamento-informar"));
  await clicar(q("fechamento-encerrar"));
  return { fecharCaixa, notify };
}

it("sem resposta do banco: avisa e não fecha", async () => {
  const { fecharCaixa, notify } = await fecharPeloF12(vi.fn(async () => { throw new Error("rede"); }));
  expect(notify).toHaveBeenCalledWith("error", expect.stringContaining("Não foi possível conferir"));
  expect(fecharCaixa).not.toHaveBeenCalled();
});

it("com resposta: fecha com o esperado lido do banco", async () => {
  const { fecharCaixa } = await fecharPeloF12(vi.fn(async () => [{ id: 1, tipo: "venda", valor: 50, descricao: "Venda Dinheiro", criadoEmISO: "2026-12-25T11:00:00Z" }]));
  expect(fecharCaixa.mock.calls[0]?.[1]).toBe(150);
});

it("venda que entrou durante o fechamento: a fita relê os movimentos que o servidor contou (393)", async () => {
  const buscar = vi.fn(async () => []);
  await abrirPdv(buscar, { fecharCaixa: vi.fn(async () => ({ id: 5, valorEsperado: 130 })) });
  await clicar(q("acao-fechar-caixa"));
  await clicar(q("fechamento-informar"));
  buscar.mockClear();
  await clicar(q("fechamento-encerrar"));
  expect(buscar).toHaveBeenCalledTimes(2);
});

it("F12 pelo teclado continua abrindo a conferência", async () => {
  await abrirPdv(vi.fn(async () => []));
  await act(async () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "F12", bubbles: true })));
  await esperar();
  expect(q("tela-fechamento-caixa")).toBeTruthy();
});

it("F11 suprimento: dois cliques seguidos registram um só", async () => {
  let concluir;
  const registrarMovimentoCaixa = vi.fn(() => new Promise((r) => { concluir = r; }));
  await abrirPdv(vi.fn(async () => []), { registrarMovimentoCaixa });
  await clicar(q("acao-sangria"));
  await clicar(q("movimento-suprimento"));
  const valor = q("sangria-valor");
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(valor, "30,00");
    valor.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => { q("sangria-confirmar").click(); q("sangria-confirmar").click(); });
  await clicar(q("sangria-confirmar"));
  expect(registrarMovimentoCaixa).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(registrarMovimentoCaixa.mock.calls[0])).toContain("suprimento");
  await act(async () => concluir(false));
});

it("F11: dois cliques seguidos registram uma sangria só", async () => {
  let concluir;
  const registrarMovimentoCaixa = vi.fn(() => new Promise((r) => { concluir = r; }));
  await abrirPdv(vi.fn(async () => []), { registrarMovimentoCaixa });
  await act(async () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "F11", bubbles: true })));
  await esperar();
  const valor = q("sangria-valor");
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(valor, "30,00");
    valor.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => { q("sangria-confirmar").click(); q("sangria-confirmar").click(); });
  await clicar(q("sangria-confirmar"));
  expect(registrarMovimentoCaixa).toHaveBeenCalledTimes(1);
  await act(async () => concluir(false));
});

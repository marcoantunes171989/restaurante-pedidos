// @vitest-environment jsdom
// Promoção que acaba com o item já no carrinho: o cliente confirma o preço novo antes de o pedido ser gravado.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const banco = vi.hoisted(() => ({ promocoes: [], criar: null }));
vi.mock("./lib/supabase", async (original) => ({
  ...(await original()),
  fetchLojaPublica: vi.fn(async () => ({ id: 9, nome: "Loja Teste", prefixo: "BS", modoUso: "ambos", configExterno: {}, funcionamento: {} })),
  fetchCategoriasPublicas: vi.fn(async () => [{ id: 7, nome: "Lanches", ativo: true }]),
  fetchProdutosPublicos: vi.fn(async () => [{ id: 1, name: "Burger", price: 25, category: "Lanches", categoriaId: 7, active: true, ingredients: [], adicionais: [] }]),
  fetchPromocoesPublicas: vi.fn(async () => { if (banco.promocoes instanceof Error) throw banco.promocoes; return banco.promocoes; }),
  fetchGruposOpcoesPublicos: vi.fn(async () => []),
  fetchOpcoesPublicas: vi.fn(async () => []),
  escutarLojaPublica: vi.fn(() => () => {}),
  rpcSetoresPublico: vi.fn(async () => []),
  rpcPedidosComanda: vi.fn(async () => []),
  rpcStatusMesa: vi.fn(async () => ({ existe: true, ativa: true, ocupada: false, numero: 1 })),
  rpcCriarPedidoPublicoV2: (...args) => banco.criar(...args),
}));
vi.mock("./hooks/useTaxaPublica", () => ({ useTaxaPublica: () => 0 }));

import CardapioPublico from "./CardapioPublico.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const PROMO = { id: 90, nome: "Happy hour", tipo: "valor", descontoValor: 5, produtoIds: [1], ativo: true };
let root;
beforeEach(() => {
  window.scrollTo = () => {};
  window.matchMedia = (consulta) => ({ matches: consulta.includes("min-width"), addEventListener() {}, removeEventListener() {} });
  globalThis.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
  globalThis.ResizeObserver = globalThis.IntersectionObserver;
  window.history.replaceState({}, "", "/cardapio?e=BS&mesa=1&c=BS-0001");
  sessionStorage.setItem("pp_cart_BS_1", JSON.stringify([{ _uid: 1, id: 1, name: "Burger", price: 20, precoOriginal: 25, economiaUnit: 5, quantity: 1, selectedOptions: [], extraIngredients: [], removedIngredients: [] }]));
  banco.criar = vi.fn(async () => "PED-1");
});
afterEach(() => { act(() => root?.unmount()); document.body.innerHTML = ""; sessionStorage.clear(); });

const texto = () => document.body.textContent.replace(/\u00a0/g, " ");
const botao = (rotulo) => [...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") || b.textContent).trim().startsWith(rotulo));
const clicar = async (rotulo) => {
  const b = botao(rotulo);
  if (!b) throw new Error(`botão "${rotulo}" ausente em: ${[...document.querySelectorAll("button")].map((x) => x.getAttribute("aria-label") || x.textContent).join(" | ")}`);
  await act(async () => { b.click(); await new Promise((r) => setTimeout(r, 20)); });
};
async function irAteOEnvio() {
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => { root.render(<CardapioPublico />); await new Promise((r) => setTimeout(r, 50)); });
  await clicar("Ver card");
  await clicar("Finalizar pedido");
  await clicar("Continuar");
}

it("promoção encerrada: avisa, não grava, e só envia depois da nova confirmação", async () => {
  banco.promocoes = [PROMO];
  await irAteOEnvio();
  banco.promocoes = [];
  await clicar("Confirmar pedido");
  expect(banco.criar).not.toHaveBeenCalled();
  expect(texto()).toContain("O preço do seu pedido mudou");
  expect(texto()).toContain("1× Burger: de R$ 20,00 para R$ 25,00");
  expect(texto()).toContain("Novo total: R$ 25,00");
  await clicar("Confirmar e enviar");
  expect(banco.criar).toHaveBeenCalledTimes(1);
  expect(texto()).toContain("R$ 25,00");
});

it("preço igual segue direto; e sem conseguir reler, confere com o que já estava na tela", async () => {
  banco.promocoes = [PROMO];
  await irAteOEnvio();
  banco.promocoes = new Error("sem rede");
  await clicar("Confirmar pedido");
  expect(texto()).not.toContain("O preço do seu pedido mudou");
  expect(banco.criar).toHaveBeenCalledTimes(1);
});

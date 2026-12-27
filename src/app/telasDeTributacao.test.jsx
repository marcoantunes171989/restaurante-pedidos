// @vitest-environment jsdom
// Tributação e Cadastros fiscais no padrão clean: a quantidade do filtro bate com a lista e as ações em lote usam a seleção.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import NcmLista from "../components/admin/fiscal/cadastros/NcmLista.jsx";
import ProdutosTributacao from "../components/admin/fiscal/tributacao/ProdutosTributacao.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el;
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; });
async function abrir(tela) {
  el = document.body.appendChild(document.createElement("div")); root = createRoot(el);
  await act(async () => root.render(tela));
}
const botao = (inicio) => [...el.querySelectorAll("button")].find((b) => b.textContent.startsWith(inicio));
const clicar = (alvo) => act(async () => alvo.click());

it("NCM: filtro contado, inativar pela linha e trava de NCM em uso", async () => {
  const editarNcm = vi.fn();
  const ncm = [{ id: 1, codigo: "2106.90.90" }, { id: 2, codigo: "2202.10.00" }, { id: 3, codigo: "0401.10.10", ativo: false }];
  await abrir(<NcmLista ncm={ncm} icms={[]} api={{ editarNcm }} produtos={[{ id: 9, name: "Lanche", ncmId: 1 }]} produtosPorNcm={(id) => (id === 1 ? 1 : 0)} />);
  for (const nome of ["Todos", "Ativos", "Inativos"]) {
    const filtro = botao(nome);
    await clicar(filtro);
    expect(filtro.textContent).toBe(`${nome}${el.querySelectorAll("ul > li").length}`);
  }
  await clicar(botao("Todos"));
  await clicar(el.querySelector('[aria-label="Inativar 2106.90.90"]')); // em uso: explica e não grava
  expect(editarNcm).not.toHaveBeenCalled();
  await clicar(el.querySelector('[aria-label="Inativar 2202.10.00"]'));
  expect(editarNcm).toHaveBeenCalledWith(2, { ativo: false });
});

it("Produtos: a regra escolhida vai só para os marcados", async () => {
  const vincularProdutos = vi.fn(async () => true);
  const produtos = [{ id: 1, name: "Lanche", active: true, fiscal: {} }, { id: 2, name: "Suco", active: true, fiscal: {} }];
  await abrir(<ProdutosTributacao produtos={produtos} importadas={[{ id: 3, regraNome: "Regra A" }]} api={{ vincularProdutos }} />);
  expect(el.querySelector("#regra-em-lote")).toBeNull(); // sem seleção, sem ação em lote
  await clicar(el.querySelector('[aria-label="Selecionar Suco"]'));
  await act(async () => {
    const campo = el.querySelector("#regra-em-lote");
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(campo, "3");
    campo.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await clicar(botao("Aplicar regra"));
  expect(vincularProdutos).toHaveBeenCalledWith([2], 3);
});

// @vitest-environment jsdom
// Nova venda: produto com grupos de opções, adicionais ou ingredientes abre as escolhas antes de
// entrar na venda, como na inclusão em conta aberta (PdvIncluirNaConta).
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import PdvNovaVenda from "./PdvNovaVenda";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const PRODUTOS = [
  { id: 1, name: "Picanha", price: 50, category: "Pratos" },
  { id: 7, name: "Burger", price: 30, category: "Pratos", adicionais: [{ nome: "Queijo extra", preco: 4 }], ingredients: ["Cebola"] },
  { id: 9, name: "Água", price: 5, category: "Pratos" },
];
const GRUPOS = [{ id: 10, produtoId: 1, nome: "Ponto da carne", obrigatorio: true, maxSelect: 1 }];
const OPCOES = [{ id: 100, grupoId: 10, nome: "Ao ponto" }, { id: 101, grupoId: 10, nome: "Bem passada", precoDelta: 2 }];
const COMANDAS = [{ codigo: "HAM-000101", lojaId: 9, ativo: true }];

let root, el;
afterEach(() => { if (root) act(() => root.unmount()); el?.remove(); root = el = null; });
const q = (id) => el.querySelector(`[data-testid="${id}"]`);
const clicar = (no) => act(async () => { (typeof no === "string" ? q(no) : no).click(); });
async function digitar(campo, valor) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(campo, valor);
    campo.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const tecla = (key, alvo = window) => act(async () => { alvo.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })); });

async function montar({ comComanda = true, ...extra } = {}) {
  const onCriar = vi.fn();
  const onFechar = vi.fn();
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(
    <PdvNovaVenda products={PRODUTOS} grupos={GRUPOS} opcoes={OPCOES} comandasRegistradas={COMANDAS}
      lojaId={9} prefixoLoja="HAM" onCriar={onCriar} onFechar={onFechar} {...extra} />,
  ));
  if (comComanda) {
    await digitar(q("nova-venda-comanda"), "101");
    await tecla("Enter", q("nova-venda-comanda"));
  }
  return { onCriar, onFechar };
}

const janela = (nome) => el.querySelector(`[role="dialog"][aria-label="${nome}"]`);
const opcao = (texto) => [...el.querySelectorAll('[role="dialog"] [role="radio"], [role="dialog"] [role="checkbox"]')].find((b) => b.textContent.includes(texto));
const produto = (id) => q(`novavenda-produto-${id}`);
const linhas = () => [...el.querySelectorAll("ul li")];
const porRotulo = (rotulo) => [...el.querySelectorAll(`[aria-label="${rotulo}"]`)];

describe("Nova venda: opções do item", () => {
  it("grupo obrigatório: abre as opções, só confirma com a escolha e grava o item com ela", async () => {
    const { onCriar } = await montar();
    await clicar(produto(1));
    expect(janela("Picanha")).toBeTruthy();
    expect(linhas()).toHaveLength(0);
    expect(q("opcoes-confirmar").disabled).toBe(true);
    await clicar(opcao("Bem passada"));
    await clicar("opcoes-confirmar");
    expect(janela("Picanha")).toBeNull();
    expect(linhas()).toHaveLength(1);
    expect(linhas()[0].textContent).toContain("Bem passada");
    expect(linhas()[0].textContent).toContain("52,00");
    await clicar("nova-venda-cozinha");
    const { items } = onCriar.mock.calls[0][0];
    expect(items).toEqual([expect.objectContaining({
      name: "Picanha", quantity: 1, price: 52,
      selectedOptions: [expect.objectContaining({ grupo: "Ponto da carne", nome: "Bem passada", optionId: 101 })],
    })]);
  });

  it("escolhas iguais somam na linha; diferentes viram linha nova; o + mantém as escolhas", async () => {
    const { onCriar } = await montar();
    for (const ponto of ["Ao ponto", "Ao ponto", "Bem passada"]) {
      await clicar(produto(1));
      await clicar(opcao(ponto));
      await clicar("opcoes-confirmar");
    }
    expect(linhas()).toHaveLength(2);
    expect(produto(1).textContent).toContain("3"); // selo da grade soma as linhas
    await clicar(porRotulo("Aumentar quantidade")[1]);
    await clicar("nova-venda-receber");
    const { items } = onCriar.mock.calls[0][0];
    expect(items.map((i) => [i.selectedOptions[0].nome, i.quantity])).toEqual([["Ao ponto", 2], ["Bem passada", 2]]);
  });

  it("adicional, ingrediente retirado e QTD*código: quantidade e preço vão para o item", async () => {
    const { onCriar } = await montar();
    await digitar(q("nova-venda-busca"), "3*7");
    await tecla("Enter", q("nova-venda-busca"));
    expect(janela("Burger")).toBeTruthy();
    await clicar(opcao("Queijo extra"));
    await clicar(opcao("Sem Cebola"));
    await clicar("opcoes-confirmar");
    await clicar("nova-venda-receber");
    expect(onCriar.mock.calls[0][0].items).toEqual([expect.objectContaining({
      quantity: 3, price: 34, extraIngredients: ["Queijo extra"], removedIngredients: ["Cebola"], selectedIngredients: [],
    })]);
  });

  it("sem comanda, pede a comanda primeiro e depois abre as opções", async () => {
    await montar({ comComanda: false });
    await clicar(produto(1));
    expect(q("modal-vincular-comanda")).toBeTruthy();
    expect(janela("Picanha")).toBeNull();
    await digitar(q("vincular-comanda"), "101");
    await clicar("vincular-confirmar");
    expect(q("modal-vincular-comanda")).toBeNull();
    expect(janela("Picanha")).toBeTruthy();
    expect(linhas()).toHaveLength(0);
  });

  it("Esc fecha só as opções, sem sair da venda nem perder o que já foi lançado", async () => {
    const { onFechar } = await montar();
    await clicar(produto(9));
    await clicar(produto(1));
    await tecla("Escape");
    expect(janela("Picanha")).toBeNull();
    expect(onFechar).not.toHaveBeenCalled();
    expect(linhas()).toHaveLength(1);
    await tecla("Escape");
    expect(onFechar).toHaveBeenCalledTimes(1);
  });

  it("produto sem escolhas continua entrando direto", async () => {
    await montar();
    await clicar(produto(9));
    expect(el.querySelector('[role="dialog"]')).toBeNull();
    expect(linhas()).toHaveLength(1);
  });
});

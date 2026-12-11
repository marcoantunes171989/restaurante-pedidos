// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import CentralDePedidos from "./CentralDePedidos";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = window.matchMedia || (() => ({ matches: true, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
let root, container;
afterEach(() => { if (root) act(() => root.unmount()); container?.remove(); root = container = null; sessionStorage.clear(); vi.restoreAllMocks(); });

const base = { items: [{ name: "Smash", quantity: 1, price: 30 }], createdAt: "10:00", paymentStatus: "open", setorStatus: {} };
const P3 = { ...base, pagamentoForma: "PIX", origem: "whatsapp", id: "PED-111111113", numero: 3, table: "Externo · Retirada", command: "EXT-992216", customer: "Ana", clienteTelefone: "18996992216", status: "received" };
const P4 = { ...base, pagamentoForma: "Dinheiro", id: "PED-111111114", numero: 4, table: "Externo · Consumo no local", command: "EXT-465499", customer: "Marco", clienteTelefone: "18981465499", status: "received" };
const P5 = { ...base, id: "PED-111111115", numero: 5, table: "Mesa 07", command: "HAM-000012", customer: "Bia", status: "preparing" };

function montar() {
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
  const colunas = { novos: [P3, P4], preparo: [P5], prontos: [] };
  act(() => root.render(
    <CentralDePedidos usuarioNome="Admin" lojaInfo={{ nome: "Burger Station" }} onFechar={vi.fn()} navItems={[]} onNavigate={vi.fn()}
      colunas={colunas} listaTodos={[P3, P4, P5]}
      origemDe={() => ({ rotulo: "Cardápio", tom: "neutro" })} haTxt={() => "agora"} numeroPedido={{ [P3.id]: "3", [P4.id]: "4", [P5.id]: "5" }}
      setoresPresentes={() => ["Cozinha"]} itensDoSetor={(o) => o.items} metaSetor={() => ({})}
      acaoPrincipal={() => null} />,
  ));
}
function digitar(valor) {
  const input = container.querySelector('input[aria-label="Buscar pedido"]');
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
  act(() => { setter.call(input, valor); input.dispatchEvent(new Event("input", { bubbles: true })); });
}
const numeros = () => ["Pedido Nº 3", "Pedido Nº 4", "Pedido Nº 5"].filter((t) => container.textContent.includes(t));

describe("Central de Pedidos: busca por número", () => {
  it("sem busca mostra todos", () => {
    montar();
    expect(numeros()).toEqual(["Pedido Nº 3", "Pedido Nº 4", "Pedido Nº 5"]);
  });
  it("Pedido Nº 4, #4, 4 e L4 acham só o pedido 4", () => {
    montar();
    for (const q of ["Pedido Nº 4", "#4", "4", "L4"]) { digitar(q); expect(numeros()).toEqual(["Pedido Nº 4"]); }
  });
  it("letra de outro canal não acha; número inexistente não acha", () => {
    montar();
    digitar("R4"); expect(numeros()).toEqual([]);
    digitar("99"); expect(numeros()).toEqual([]);
  });
  it("texto acha por cliente, mesa e telefone; limpar volta todos", () => {
    montar();
    digitar("marco"); expect(numeros()).toEqual(["Pedido Nº 4"]);
    digitar("mesa 07"); expect(numeros()).toEqual(["Pedido Nº 5"]);
    digitar("99699"); expect(numeros()).toEqual(["Pedido Nº 3"]);
    digitar(""); expect(numeros()).toEqual(["Pedido Nº 3", "Pedido Nº 4", "Pedido Nº 5"]);
  });
  it("busca completa: tipo, pagamento, whatsapp, interno", () => {
    montar();
    digitar("whatsapp"); expect(numeros()).toEqual(["Pedido Nº 3"]);
    digitar("pix"); expect(numeros()).toEqual(["Pedido Nº 3"]);
    digitar("dinheiro"); expect(numeros()).toEqual(["Pedido Nº 4"]);
    digitar("interno"); expect(numeros()).toEqual(["Pedido Nº 5"]);
    digitar("externo"); expect(numeros()).toEqual(["Pedido Nº 3", "Pedido Nº 4"]);
    digitar("externo dinheiro"); expect(numeros()).toEqual(["Pedido Nº 4"]);
    digitar("preparo"); expect(numeros()).toEqual(["Pedido Nº 5"]);
  });
  it("lembra a busca ao sair e voltar para a tela (mesma aba)", () => {
    montar();
    digitar("pix");
    act(() => root.unmount()); container.remove(); root = container = null;
    montar();
    expect(container.querySelector('input[aria-label="Buscar pedido"]').value).toBe("pix");
    expect(numeros()).toEqual(["Pedido Nº 3"]);
    act(() => container.querySelector('button[aria-label="Limpar busca"]').dispatchEvent(new MouseEvent("click", { bubbles: true })));
    act(() => root.unmount()); container.remove(); root = container = null;
    montar();
    expect(container.querySelector('input[aria-label="Buscar pedido"]').value).toBe("");
  });
  it("não acha pela chave EXT- escondida", () => {
    montar();
    digitar("EXT-"); expect(numeros()).toEqual([]);
  });
});

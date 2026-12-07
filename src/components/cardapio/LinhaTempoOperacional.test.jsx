// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import LinhaTempoOperacional from "./LinhaTempoOperacional";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, container;
afterEach(() => { if (root) act(() => root.unmount()); container?.remove(); root = container = null; });

function montar(props) {
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
  act(() => root.render(<LinhaTempoOperacional {...props} />));
}
const atual = () => container.querySelector('[aria-current="step"]');

describe("Linha do tempo do pedido", () => {
  it("pedido cancelado: mostra só o aviso, sem a linha do tempo", () => {
    montar({ status: "cancelled" });
    expect(container.textContent).toContain("Pedido cancelado");
    expect(container.querySelectorAll("li").length).toBe(0);
  });

  it("recebido: é a etapa atual, com o horário real, e nada feito ainda", () => {
    montar({ status: "received", setoresPedido: ["Cozinha"], horas: { recebido: "19:42" } });
    expect(atual().textContent).toContain("Pedido recebido");
    expect(atual().textContent).toContain("19:42");
    expect(container.querySelectorAll(".cx-feito").length).toBe(0);
  });

  it("em preparo com dois setores: mostra a situação de cada um", () => {
    montar({ status: "preparing", setoresPedido: ["Cozinha", "Bar"], setorStatus: { Bar: "ready" } });
    expect(atual().textContent).toContain("Em preparação");
    expect(atual().textContent).toContain("Cozinha: em preparo");
    expect(atual().textContent).toContain("Bar: pronto");
    expect(container.querySelectorAll(".cx-feito").length).toBe(1);
  });

  it("pronto, na retirada: rótulos próprios de retirada", () => {
    montar({ status: "ready", modo: "retirada" });
    expect(atual().textContent).toContain("Pronto para retirada");
    expect(container.textContent).toContain("Retirado");
  });

  it("entregue na mesa: todas as etapas feitas, nenhuma pendente", () => {
    montar({ status: "delivered" });
    expect(container.textContent).toContain("Entregue na mesa");
    expect(container.querySelectorAll(".cx-feito").length).toBe(4);
    expect(atual()).toBeNull();
  });

  it("entrega: tem a etapa \"Saiu para entrega\"; em rota ela é a atual, depois vira feita", () => {
    montar({ status: "ready", modo: "entrega" });
    expect([...container.querySelectorAll(".cx-lt-nome")].map((e) => e.textContent)).toEqual(["Pedido recebido", "Em preparação", "Pronto para entrega", "Saiu para entrega", "Entregue"]);
    expect(atual().textContent).toContain("Pronto para entrega");
    act(() => root.unmount()); container.remove();
    montar({ status: "delivered", modo: "entrega", emRota: true });
    expect(atual().textContent).toContain("Saiu para entrega");
    expect(atual().textContent).toContain("Seu pedido está a caminho.");
    expect(container.querySelectorAll(".cx-feito").length).toBe(3);
    act(() => root.unmount()); container.remove();
    montar({ status: "delivered", modo: "entrega", emRota: false });
    expect(atual()).toBeNull();
    expect(container.querySelectorAll(".cx-feito").length).toBe(5);
  });

  it("entrega pronta e despachada: \"Saiu para entrega\" é a atual, com a hora de saída", () => {
    montar({ status: "ready", modo: "entrega", emRota: true, horas: { rota: "20:08" } });
    expect(atual().textContent).toContain("Saiu para entrega");
    expect(atual().textContent).toContain("20:08");
    expect(container.querySelectorAll(".cx-feito").length).toBe(3);
  });

  it("retirada e mesa não ganham a etapa de entrega", () => {
    montar({ status: "ready", modo: "retirada" });
    expect(container.textContent).not.toContain("Saiu para entrega");
    expect(container.querySelectorAll("li").length).toBe(4);
  });

  it("horário que o pedido não tem não aparece", () => {
    montar({ status: "preparing", horas: { recebido: "19:42", preparo: "", pronto: "20:02" } });
    expect(container.querySelectorAll(".cx-lt-hora").length).toBe(1); // "pronto" ainda não aconteceu
  });
});

// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ModalJuntarMesas } from "./PdvModais.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root, el;
afterEach(() => { if (root) act(() => root.unmount()); el?.remove(); root = el = null; });

const CANDIDATAS = [
  { key: "Mesa 02", mesa: "Mesa 02", total: 48, comandas: ["C2"], bloqueio: null },
  { key: "Mesa 05", mesa: "Mesa 05", total: 72.5, comandas: ["C5"], bloqueio: null },
  { key: "Mesa 07", mesa: "Mesa 07", total: 31, comandas: ["C7"], bloqueio: "já tem pagamento; termine de receber ou estorne antes" },
];

async function montar(props = {}) {
  el = document.createElement("div"); document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<ModalJuntarMesas mesaAtual="Mesa 04" comandasAtuais={["C4"]} totalAtual={100} candidatas={CANDIDATAS} onConfirmar={() => {}} onFechar={() => {}} {...props} />));
}
const q = (id) => document.querySelector(`[data-testid="${id}"]`);
const botao = (inicio) => [...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") || "").startsWith(inicio));

describe("ModalJuntarMesas", () => {
  it("só habilita o botão com mesa marcada e soma o resumo", async () => {
    await montar();
    expect(q("juntar-continuar").disabled).toBe(true);
    await act(async () => botao("Mesa 02").click());
    await act(async () => botao("Mesa 05").click());
    expect(q("juntar-resumo").textContent).toContain("2 mesas");
    expect(q("juntar-resumo").textContent.replace(/\s/g, " ")).toMatch(/220,50/);
    expect(q("juntar-continuar").textContent).toContain("Juntar 2 mesas");
  });

  it("mesa com pagamento parcial fica apagada e não é marcada; o motivo aparece", async () => {
    await montar();
    const bloqueada = botao("Mesa 07");
    expect(bloqueada.disabled).toBe(true);
    await act(async () => bloqueada.click());
    expect(q("juntar-continuar").disabled).toBe(true);
    expect(document.body.textContent).toContain("já tem pagamento");
  });

  it("confirma em dois passos e entrega as chaves marcadas", async () => {
    const onConfirmar = vi.fn();
    await montar({ onConfirmar });
    await act(async () => botao("Mesa 05").click());
    await act(async () => q("juntar-continuar").click());
    expect(document.body.textContent).toContain("As contas viram uma só");
    await act(async () => q("juntar-confirmar").click());
    expect(onConfirmar).toHaveBeenCalledWith(["Mesa 05"]);
  });

  it("sem outras mesas ocupadas mostra o aviso", async () => {
    await montar({ candidatas: [] });
    expect(document.body.textContent).toContain("Não há outras mesas ocupadas.");
    expect(q("juntar-continuar").disabled).toBe(true);
  });
});

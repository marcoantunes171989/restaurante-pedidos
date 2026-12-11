// @vitest-environment jsdom
// Coluna direita "resumo e pagamento" (mockup enviado pelo usuário, 04/12/2026):
// Restante/Receber pagamento (migrado de PdvMesaDetail.test.jsx), toggle de
// taxa de serviço e campo de CPF/CNPJ na nota.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import PdvVendaResumo from "./PdvVendaResumo";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el;
const montar = async (props) => { el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el); await act(async () => root.render(<PdvVendaResumo {...props} />)); };
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; });
const q = (id) => el.querySelector(`[data-testid="${id}"]`);
const texto = () => el.textContent.split(String.fromCharCode(160)).join(" ");

describe("PdvVendaResumo — taxa de entrega (migration 291)", () => {
  it("mostra a linha só quando o pedido tem taxa de entrega", async () => {
    await montar({ subtotal: 30, taxaEntrega: 5.99, total: 35.99 });
    expect(texto()).toContain("Taxa de entrega");
    expect(texto()).toContain("+ R$ 5,99");
    act(() => root.unmount()); el.remove();
    await montar({ subtotal: 30, total: 30 });
    expect(texto()).not.toContain("Taxa de entrega");
  });
});

describe("PdvVendaResumo — Restante e Receber pagamento (seção 4.2 do mockup)", () => {
  it("sem restante/onFinalizar, não mostra o botão de receber", async () => {
    await montar({});
    expect(q("btn-finalizar-f12")).toBeNull();
  });

  it("com restante e onFinalizar, mostra o total e o botão", async () => {
    await montar({ total: 55, restante: 55, onFinalizar: vi.fn() });
    expect(texto()).toContain("R$ 55,00");
    expect(q("btn-finalizar-f12")).not.toBeNull();
  });

  it("clicar em Receber pagamento chama onFinalizar", async () => {
    const onFinalizar = vi.fn();
    await montar({ restante: 30, onFinalizar });
    await act(async () => q("btn-finalizar-f12").click());
    expect(onFinalizar).toHaveBeenCalled();
  });

  it("finalizarDesabilitado desabilita o botão", async () => {
    await montar({ restante: 30, onFinalizar: vi.fn(), finalizarDesabilitado: true });
    expect(q("btn-finalizar-f12").disabled).toBe(true);
  });

  it("restante 0 (conta quitada) ainda mostra o botão", async () => {
    await montar({ restante: 0, onFinalizar: vi.fn() });
    expect(q("btn-finalizar-f12")).not.toBeNull();
  });
});

describe("PdvVendaResumo — toggle de taxa de serviço", () => {
  it("sem taxaPct, não mostra o toggle", async () => {
    await montar({});
    expect(q("toggle-taxa-servico")).toBeNull();
  });

  it("com taxaPct, mostra o toggle ligado por padrão (taxaRemovida=false)", async () => {
    await montar({ taxaPct: 10, taxaServico: 9.71, onAlternarTaxa: vi.fn() });
    const toggle = q("toggle-taxa-servico");
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    expect(texto()).toContain("R$ 9,71");
  });

  it("clicar no toggle chama onAlternarTaxa", async () => {
    const onAlternarTaxa = vi.fn();
    await montar({ taxaPct: 10, onAlternarTaxa });
    await act(async () => q("toggle-taxa-servico").click());
    expect(onAlternarTaxa).toHaveBeenCalled();
  });
});

describe("PdvVendaResumo — cupom aplicado e CPF/CNPJ na nota", () => {
  it("mostra o código do cupom como tag quando aplicado", async () => {
    await montar({ cupomCodigo: "PRIME10", descontoCupom: 21.9 });
    expect(texto()).toContain("Cupom PRIME10");
    expect(texto()).toContain("21,90");
  });

  it("campo de CPF só aparece quando a loja emite nota, e grava via onCpfChange", async () => {
    const onCpfChange = vi.fn();
    await montar({ emiteNota: true, cpfNota: "", onCpfChange });
    const campo = q("campo-cpf-nota");
    expect(campo).not.toBeNull();
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      setter.call(campo, "12345678909");
      campo.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(onCpfChange).toHaveBeenCalledWith("12345678909");
  });

  it("sem emissão de nota, não mostra o campo de CPF", async () => {
    await montar({ emiteNota: false });
    expect(q("campo-cpf-nota")).toBeNull();
  });
});

describe("PdvVendaResumo — sem linhas repetidas", () => {
  it("sem ajustes: não repete Subtotal/Desconto/Acréscimo; contagem de itens vai no Total", async () => {
    await montar({ itensCount: 2, subtotal: 65.8, total: 65.8 });
    expect(texto()).not.toContain("Subtotal");
    expect(texto()).not.toContain("Acréscimo");
    expect(texto()).toContain("2 itens");
  });
  it("com desconto: mostra Subtotal e Desconto", async () => {
    await montar({ itensCount: 1, subtotal: 50, descontoManual: 5, total: 45 });
    expect(texto()).toContain("Subtotal");
    expect(texto()).toContain("− R$ 5,00");
  });
});

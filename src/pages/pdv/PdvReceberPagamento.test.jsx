// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import PdvReceberPagamento from "./PdvReceberPagamento";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el;
const montar = async (props) => {
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(<PdvReceberPagamento totalCobrar={50} onVoltar={() => {}} {...props} />));
};
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; });

describe("PdvReceberPagamento", () => {
  it("Esc chama onVoltar (mesmo botão/atalho do \"← Voltar\")", async () => {
    const onVoltar = vi.fn();
    await montar({ onVoltar });
    await act(async () => {
      el.querySelector('[data-testid="receber-pagamento-valor"]')
        .dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(onVoltar).toHaveBeenCalledTimes(1);
  });

  it("outras teclas não chamam onVoltar", async () => {
    const onVoltar = vi.fn();
    await montar({ onVoltar });
    await act(async () => {
      el.querySelector('[data-testid="receber-pagamento-valor"]')
        .dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(onVoltar).not.toHaveBeenCalled();
  });

  it("o botão \"← Voltar\" também chama onVoltar", async () => {
    const onVoltar = vi.fn();
    await montar({ onVoltar });
    await act(async () => { el.querySelector('[data-testid="receber-pagamento-voltar"]').click(); });
    expect(onVoltar).toHaveBeenCalledTimes(1);
  });

  it("não foca o campo de valor sozinho ao abrir — senão 1–9 (escolher forma pela posição, seção 4.2) " +
     "cairia digitando no valor em vez de selecionar a forma", async () => {
    await montar({});
    expect(document.activeElement).not.toBe(el.querySelector('[data-testid="receber-pagamento-valor"]'));
  });

  it("o resumo mostra o que falta, o total e o já pago; quitada, troca o rótulo", async () => {
    await montar({ totalCobrar: 50, recebido: 20, restante: 30 });
    const resumo = el.querySelector('[aria-label="Resumo da conta"]').textContent;
    expect(resumo).toContain("Falta pagar");
    expect(resumo).toContain("Total da conta");
    expect(resumo).toContain("Já pago");
    act(() => root.unmount()); el.remove();
    await montar({ totalCobrar: 50, recebido: 50, restante: 0 });
    expect(el.querySelector('[aria-label="Resumo da conta"]').textContent).toContain("Conta quitada");
  });

  it("cada ação chama a propriedade correspondente", async () => {
    const acoes = Object.fromEntries(["onSelecionarForma", "onDefinirValor", "onValorTotal", "onConfirmar", "onRemoverPagamento",
      "onDividir", "onFinalizar", "onDeixarEmAberto", "onImprimirPreConta", "onIdentificarCliente"].map((nome) => [nome, vi.fn()]));
    const formas = [{ id: 1, nome: "Dinheiro" }, { id: 2, nome: "PIX" }];
    await montar({ restante: 30, formasPagamento: formas, pagamentos: [{ id: "a", forma: "PIX", valor: 20 }], ...acoes });
    const clicar = async (texto) => act(async () => {
      [...el.querySelectorAll("button")].find((b) => b.textContent.includes(texto)).click();
    });
    await clicar("PIX");
    expect(acoes.onSelecionarForma).toHaveBeenCalledWith(formas[1]);
    await clicar("R$ 100");
    expect(acoes.onDefinirValor).toHaveBeenCalledWith("10000");
    for (const [texto, nome] of [["Valor que falta", "onValorTotal"], ["Lançar", "onConfirmar"], ["Dividir conta", "onDividir"],
      ["Finalizar", "onFinalizar"], ["Guardar pagamento", "onDeixarEmAberto"], ["Imprimir pré-conta", "onImprimirPreConta"],
      ["Identificar cliente", "onIdentificarCliente"]]) {
      await clicar(texto);
      expect(acoes[nome], texto).toHaveBeenCalledTimes(1);
    }
    await clicar("estornar");
    expect(acoes.onRemoverPagamento).toHaveBeenCalledWith("a");
  });
});

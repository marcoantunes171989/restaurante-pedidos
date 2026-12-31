// @vitest-environment jsdom
// Sangria de caixa (F11, mockup 05/12/2026): valor não pode passar do dinheiro na
// gaveta, motivo é obrigatório, "Deixar só o fundo" calcula a retirada certa.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import PdvSangria from "./PdvSangria";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el;
const montar = async (props) => {
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(
    <PdvSangria administrador caixaNumero="01" operadorNome="Ana Souza" dinheiroNaGaveta={1045.5} fundoCaixa={500} sangriasHojeQtd={1} sangriasHojeTotal={300} sangriasHojeUltimaHora="15:10" onFechar={() => {}} {...props} />
  ));
};
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; });
const q = (id) => el.querySelector(`[data-testid="${id}"]`);
const digitarValor = async (valor) => {
  const input = q("sangria-valor");
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, valor);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

describe("PdvSangria (F11)", () => {
  it("o aviso só fala em senha do supervisor quando a loja exige o PIN (parâmetro 357)", async () => {
    await montar();
    expect(el.textContent).toContain("senha do supervisor");
    act(() => root.unmount()); el.remove();
    await montar({ exigePin: false });
    expect(el.textContent).not.toContain("senha do supervisor");
    expect(el.textContent).toContain("comprovante em 2 vias");
  });
  it("quem não é administrador não vê quanto há na gaveta em nenhum lugar, e o limite fica com o servidor", async () => {
    const onConfirmar = vi.fn();
    await montar({ administrador: false, onConfirmar });
    const semValores = () => expect(el.textContent.replace(/\s/g, " ")).not.toMatch(/1\.045|545,50|445,50|Dinheiro na gaveta agora|Fica na gaveta/);
    semValores();
    expect(q("sangria-so-fundo")).toBeNull();
    await digitarValor("600");
    semValores();
    expect(q("sangria-valor-final").textContent).toMatch(/600,00/);
    await digitarValor("9999,99");
    semValores();
    await act(async () => q("sangria-confirmar").click()); // recusar aqui revelaria a gaveta por tentativa
    expect([el.querySelector('[role="alert"]'), onConfirmar.mock.calls[0][0]]).toEqual([null, 9999.99]);
    semValores();
    await digitarValor("600");
    await act(async () => q("sangria-confirmar").click());
    expect(onConfirmar).toHaveBeenLastCalledWith(600, "Recolhimento para o cofre", "", "sangria");
  });
  it("mostra o dinheiro na gaveta e as sangrias de hoje", async () => {
    await montar();
    expect(el.textContent).toMatch(/R\$\s*1\.045,50/);
    expect(el.textContent).toMatch(/1 · R\$\s*300,00/);
    expect(el.textContent).toContain("última às 15:10");
  });

  it("motivo padrão já vem selecionado; confirma com valor e motivo válidos", async () => {
    const onConfirmar = vi.fn();
    await montar({ onConfirmar });
    await digitarValor("600"); // em reais: R$ 600,00
    await act(async () => q("sangria-confirmar").click());
    expect(onConfirmar).toHaveBeenCalledWith(600, "Recolhimento para o cofre", "", "sangria");
  });

  it("suprimento: não é limitado ao dinheiro da gaveta, soma no que fica e confirma como suprimento", async () => {
    const onConfirmar = vi.fn();
    await montar({ onConfirmar, suprimentosHojeQtd: 2, suprimentosHojeTotal: 80 });
    await act(async () => q("movimento-suprimento").click());
    expect(el.textContent).toContain("Suprimento de caixa");
    expect(el.textContent).toMatch(/2 · R\$\s*80,00/);
    expect(q("sangria-so-fundo")).toBeNull();
    await digitarValor("2000"); // R$ 2.000,00, acima dos 1.045,50 da gaveta
    expect(q("sangria-confirmar").disabled).toBe(false);
    expect(el.textContent).toMatch(/R\$\s*3\.045,50/);
    await act(async () => q("sangria-confirmar").click());
    expect(onConfirmar).toHaveBeenCalledWith(2000, "Reforço de troco", "", "suprimento");
  });

  it("Pagamento a fornecedor avisa que a despesa não é lançada, e confirma com os mesmos dados", async () => {
    const onConfirmar = vi.fn();
    await montar({ onConfirmar });
    expect(q("sangria-fornecedor")).toBeNull();
    const motivo = (nome) => [...el.querySelectorAll("button")].find((b) => b.textContent === nome);
    await act(async () => motivo("Pagamento a fornecedor").click());
    expect(q("sangria-fornecedor").textContent).toBe("Esta sangria não lança a despesa. Avise a gestão para registrar o pagamento em Contas a Pagar.");
    await digitarValor("120");
    await act(async () => q("sangria-confirmar").click());
    expect(onConfirmar.mock.calls).toEqual([[120, "Pagamento a fornecedor", "", "sangria"]]);
    await act(async () => motivo("Depósito bancário").click());
    expect(q("sangria-fornecedor")).toBeNull();
    await act(async () => q("movimento-suprimento").click());
    expect(q("sangria-fornecedor")).toBeNull();
  });

  it.each([["157", "157,00", 157], ["157,5", "157,50", 157.5], ["157.55", "157,55", 157.55], [",5", "0,50", 0.5]])("digita em reais: %s vira %s ao sair do campo", async (digitado, exibido, valor) => {
    const onConfirmar = vi.fn();
    await montar({ onConfirmar });
    await digitarValor(digitado);
    await act(async () => q("sangria-valor").dispatchEvent(new FocusEvent("focusout", { bubbles: true })));
    expect(q("sangria-valor").value).toBe(exibido);
    await act(async () => q("sangria-confirmar").click());
    expect(onConfirmar.mock.calls[0][0]).toBe(valor);
  });

  it("trocar entre sangria e suprimento zera o valor digitado", async () => {
    await montar();
    await digitarValor("50");
    await act(async () => q("movimento-suprimento").click());
    expect(q("sangria-valor").value).toBe("");
    expect(q("sangria-confirmar").disabled).toBe(true);
  });

  it("não deixa confirmar valor maior que o dinheiro na gaveta", async () => {
    const onConfirmar = vi.fn();
    await montar({ onConfirmar });
    await digitarValor("9999,99"); // R$ 9.999,99
    expect(q("sangria-confirmar").disabled).toBe(true);
    await act(async () => q("sangria-confirmar").click());
    expect(onConfirmar).not.toHaveBeenCalled();
  });

  it('"Deixar só o fundo" retira tudo acima do fundo de caixa', async () => {
    await montar();
    await act(async () => q("sangria-so-fundo").click());
    // dinheiroNaGaveta 1045,50 − fundoCaixa 500 = 545,50
    expect(q("sangria-valor").value).toBe("545,50");
  });
});

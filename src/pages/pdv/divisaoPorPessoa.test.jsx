// @vitest-environment jsdom
// Divisão da conta por pessoa: a mesma cota na pré-conta impressa, e no fechamento.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import CheckoutSplit from "../../components/orders/checkout/CheckoutSplit";
import { htmlPreConta } from "./pdvCuponsTermicos";
import { cotaPorPessoa } from "./pdvHelpers";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el;
const montar = async (tela) => { el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el); await act(async () => root.render(tela)); };
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; });
const texto = (s) => String(s).replace(/\u00a0/g, " ");

describe("cota por pessoa", () => {
  it("divisão exata não ganha 1 centavo", () => {
    expect([cotaPorPessoa(0.14, 2), cotaPorPessoa(1.16, 4), cotaPorPessoa(120, 4)]).toEqual([0.07, 0.29, 30]);
  });
  it("divisão com sobra arredonda para cima, e a soma cobre a conta com menos de 1 centavo por pessoa", () => {
    expect(cotaPorPessoa(100, 3)).toBe(33.34);
    const erradas = [];
    for (let centavos = 1; centavos <= 20000; centavos += 1) {
      for (let n = 1; n <= 12; n += 1) {
        const sobra = Math.round(cotaPorPessoa(centavos / 100, n) * 100) * n - centavos;
        if (sobra < 0 || sobra >= n) erradas.push([centavos, n, sobra]);
      }
    }
    expect(erradas).toEqual([]);
  });
  it("sem valor ou sem pessoas, vale zero", () => {
    expect([cotaPorPessoa(0, 3), cotaPorPessoa(10, 0), cotaPorPessoa(null, null)]).toEqual([0, 0, 0]);
  });
});

describe("pré-conta impressa", () => {
  const preConta = (total, pessoas) => texto(htmlPreConta({ mesa: "Mesa 1", total, subtotal: total, pessoas, itens: [] }));
  it("divisão exata: valor certo e sem nota de ajuste", () => {
    const html = preConta(0.14, 2);
    expect(html).toContain("2 x R$ 0,07");
    expect(html).not.toContain("a última parte paga");
  });
  it("com sobra: mostra a cota e a nota de quanto a última parte paga", () => {
    const html = preConta(100, 3);
    expect(html).toContain("3 x R$ 33,34");
    expect(html).toMatch(/a última parte paga R\$ 33,32/);
  });
});

describe("telas de divisão", () => {
  it("divisão do fechamento mostra a mesma cota", async () => {
    await montar(<CheckoutSplit total={100} pessoas={3} onPessoas={() => {}} />);
    expect(texto(document.body.textContent)).toContain("R$ 33,34");
  });
});

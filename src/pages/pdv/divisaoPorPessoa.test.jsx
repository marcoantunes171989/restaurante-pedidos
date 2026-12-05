// @vitest-environment jsdom
// Divisão da conta por pessoa: a mesma cota na pré-conta impressa, em "Dividir a conta" e no fechamento.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import CheckoutSplit from "../../components/orders/checkout/CheckoutSplit";
import ModalDividirConta from "./PdvDividirConta";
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
    expect(html).toMatch(/a última parte paga R\$ 33,36/);
  });
});

describe("telas de divisão", () => {
  const abrir = async (total, restante) => {
    const onAplicar = vi.fn();
    await montar(<ModalDividirConta total={total} restante={restante} onAplicar={onAplicar} onFechar={() => {}} />);
    return onAplicar;
  };
  const aumentar = (indice) => act(async () => el.querySelectorAll('button[aria-label="Aumentar"]')[indice].click());
  const usar = () => act(async () => [...el.querySelectorAll("button")].find((b) => b.textContent.trim() === "Usar este valor").click());

  it("uma cota de três: a mesma da pré-conta", async () => {
    const onAplicar = await abrir(100, 100);
    await aumentar(0);
    expect(texto(document.body.textContent)).toContain("R$ 33,34 por pessoa");
    await usar();
    expect(onAplicar).toHaveBeenCalledWith(33.34, { pessoas: 3, cotas: 1 });
  });
  it("todas as cotas somam exatamente a conta, sem aviso de excesso", async () => {
    const onAplicar = await abrir(100, 100);
    await aumentar(0);
    await aumentar(1);
    await aumentar(1);
    expect(texto(document.body.textContent)).not.toContain("passa do que falta");
    await usar();
    expect(onAplicar).toHaveBeenCalledWith(100, { pessoas: 3, cotas: 3 });
  });
  it("a última pessoa recebe só o que falta (não sobra centavo em aberto)", async () => {
    const onAplicar = await abrir(100, 33.32);
    await aumentar(0);
    await usar();
    expect(onAplicar).toHaveBeenCalledWith(33.32, { pessoas: 3, cotas: 1 });
  });
  it("divisão do fechamento mostra a mesma cota", async () => {
    await montar(<CheckoutSplit total={100} pessoas={3} onPessoas={() => {}} />);
    expect(texto(document.body.textContent)).toContain("R$ 33,34");
  });

  it("modo pessoas: aplicar devolve {pessoas, cotas} pro chamador acompanhar o progresso", async () => {
    const onAplicar = await abrir(100, 100);
    await aumentar(0); // pessoas 2 → 3
    await aumentar(1); // cotas 1 → 2
    await usar();
    expect(onAplicar).toHaveBeenCalledWith(66.68, { pessoas: 3, cotas: 2 });
  });

  it("reabrindo com progresso (2 de 4 já pagas): parte de 4 pessoas, mostra o que já foi recebido", async () => {
    const onAplicar = vi.fn();
    await montar(<ModalDividirConta total={100} restante={50} progresso={{ pessoas: 4, cotasPagas: 2 }} onAplicar={onAplicar} onFechar={() => {}} />);
    expect(texto(document.body.textContent)).toContain("Já recebidas 2 de 4 cotas nesta conta — faltam 2.");
    await usar();
    expect(onAplicar).toHaveBeenCalledWith(25, { pessoas: 4, cotas: 1 }); // 100/4, só a próxima cota (1) por padrão
  });
});

describe("Dividir a conta — modo percentual", () => {
  const clicarPercentual = (label) => act(async () => [...el.querySelectorAll("button")].find((b) => b.textContent.trim() === label).click());
  const usar = () => act(async () => [...el.querySelectorAll("button")].find((b) => b.textContent.trim() === "Usar este valor").click());

  it("escolher um percentual pronto calcula o valor certo (padrão é 50%)", async () => {
    const onAplicar = vi.fn();
    await montar(<ModalDividirConta total={200} restante={200} onAplicar={onAplicar} onFechar={() => {}} />);
    await act(async () => [...el.querySelectorAll("button")].find((b) => b.textContent.trim() === "Percentual").click());
    expect(texto(document.body.textContent)).toContain("R$ 100,00");
    await clicarPercentual("25%");
    expect(texto(document.body.textContent)).toContain("R$ 50,00");
    await usar();
    expect(onAplicar).toHaveBeenCalledWith(50, null); // percentual não acompanha progresso de pessoas
  });

  it("o valor nunca passa do que falta receber (avisa e usa só o restante)", async () => {
    const onAplicar = vi.fn();
    await montar(<ModalDividirConta total={200} restante={30} onAplicar={onAplicar} onFechar={() => {}} />);
    await act(async () => [...el.querySelectorAll("button")].find((b) => b.textContent.trim() === "Percentual").click());
    expect(texto(document.body.textContent)).toContain("passa do que falta receber");
    await usar();
    expect(onAplicar).toHaveBeenCalledWith(30, null);
  });
});

describe("Dividir a conta — modo por produto", () => {
  const ITENS = [
    { key: "a", name: "Água 1L", quantity: 1, total: 12 },
    { key: "b", name: "Rodízio", quantity: 1, total: 90 },
  ];
  const abrirProdutos = async () => {
    const onAplicar = vi.fn();
    await montar(<ModalDividirConta total={102} restante={102} itens={ITENS} onAplicar={onAplicar} onFechar={() => {}} />);
    await act(async () => [...el.querySelectorAll("button")].find((b) => b.textContent.trim() === "Por produto").click());
    return onAplicar;
  };
  const usar = () => act(async () => [...el.querySelectorAll("button")].find((b) => b.textContent.trim() === "Usar este valor").click());

  it("marcar um produto inteiro (\"Todo\") soma o valor dele", async () => {
    const onAplicar = await abrirProdutos();
    const botoes = [...el.querySelectorAll("button")].filter((b) => b.textContent.trim() === "Todo");
    await act(async () => botoes[0].click()); // Água 1L inteira
    expect(texto(document.body.textContent)).toContain("R$ 12,00");
    await usar();
    expect(onAplicar).toHaveBeenCalledWith(12, null);
  });

  it("dividir um produto por um preset (3 pessoas) cobra a fração certa", async () => {
    const onAplicar = await abrirProdutos();
    const botoes3 = [...el.querySelectorAll("button")].filter((b) => b.textContent.trim() === "3");
    await act(async () => botoes3[1].click()); // Rodízio (2º item) entre 3
    expect(texto(document.body.textContent)).toContain("R$ 30,00");
    await usar();
    expect(onAplicar).toHaveBeenCalledWith(30, null);
  });

  it("divisor customizado (\"Outro\"): digitar 8 divide o produto entre 8 pessoas", async () => {
    const onAplicar = await abrirProdutos();
    const botoesOutro = [...el.querySelectorAll('[data-testid^="dividir-outro-"]')].filter((b) => !b.matches("input"));
    await act(async () => botoesOutro[1].click()); // "Outro" do Rodízio (2º item)
    const input = el.querySelector('[data-testid="dividir-outro-input-b"]');
    expect(input).not.toBeNull();
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, "8");
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(texto(document.body.textContent)).toContain("R$ 11,25"); // 90 / 8
    await usar();
    expect(onAplicar).toHaveBeenCalledWith(11.25, null);
  });
});

describe("Dividir a conta — modo 4: valor informado (seção 4.1 da V3)", () => {
  const clicarAba = async (label) => act(async () => [...el.querySelectorAll("button")].find((b) => b.textContent.trim() === label).click());
  const usar = () => act(async () => [...el.querySelectorAll("button")].find((b) => b.textContent.trim() === "Usar este valor").click());
  const digitarValor = async (v) => act(async () => {
    const input = el.querySelector('input[aria-label="Valor que a 1ª pessoa vai pagar"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, v);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const aumentar = (indice) => act(async () => el.querySelectorAll('button[aria-label="Aumentar"]')[indice].click());

  it("1ª pessoa declara um valor; o saldo é rateado entre as demais (padrão 2 pessoas)", async () => {
    const onAplicar = vi.fn();
    await montar(<ModalDividirConta total={100} restante={100} onAplicar={onAplicar} onFechar={() => {}} />);
    await clicarAba("Valor informado");
    await digitarValor("6000"); // R$ 60,00
    expect(texto(document.body.textContent)).toContain("As outras 1 pessoa paga R$ 40,00 cada.");
    await usar();
    expect(onAplicar).toHaveBeenCalledWith(60, null); // por padrão, recebe da 1ª pessoa (o valor declarado)
  });

  it("alternar pra \"receber de um dos demais\" cobra a cota do restante", async () => {
    const onAplicar = vi.fn();
    await montar(<ModalDividirConta total={100} restante={100} onAplicar={onAplicar} onFechar={() => {}} />);
    await clicarAba("Valor informado");
    await aumentar(0); // 2 → 3 pessoas
    await digitarValor("4000"); // R$ 40,00 declarados; saldo 60 entre 2 demais = 30 cada
    await clicarAba("Receber de um dos demais");
    expect(texto(document.body.textContent)).toContain("R$ 30,00");
    await usar();
    expect(onAplicar).toHaveBeenCalledWith(30, null);
  });

  it("valor declarado nunca passa do total da conta", async () => {
    await montar(<ModalDividirConta total={50} restante={50} onAplicar={vi.fn()} onFechar={() => {}} />);
    await clicarAba("Valor informado");
    await digitarValor("9999900"); // R$ 99.999,00 — bem acima do total
    expect(texto(document.body.textContent)).toContain("R$ 50,00");
  });
});

describe("Dividir a conta — modo 7: por comanda (seção 4.1 da V3)", () => {
  const COMANDAS = [
    { comanda: "C-001", total: 40 },
    { comanda: "C-002", total: 60 },
  ];
  const abrirComanda = async () => {
    const onAplicar = vi.fn();
    await montar(<ModalDividirConta total={100} restante={100} comandas={COMANDAS} onAplicar={onAplicar} onFechar={() => {}} />);
    await act(async () => [...el.querySelectorAll("button")].find((b) => b.textContent.trim() === "Por comanda").click());
    return onAplicar;
  };
  const usar = () => act(async () => [...el.querySelectorAll("button")].find((b) => b.textContent.trim() === "Usar este valor").click());

  it("a aba \"Por comanda\" só aparece com mais de uma comanda na conta", async () => {
    await montar(<ModalDividirConta total={40} restante={40} comandas={[{ comanda: "C-001", total: 40 }]} onAplicar={vi.fn()} onFechar={() => {}} />);
    expect([...el.querySelectorAll("button")].some((b) => b.textContent.trim() === "Por comanda")).toBe(false);
  });

  it("marcar uma comanda cobra só o total dela", async () => {
    const onAplicar = await abrirComanda();
    await act(async () => [...el.querySelectorAll("button")].find((b) => b.textContent.includes("C-001")).click());
    expect(texto(document.body.textContent)).toContain("R$ 40,00");
    await usar();
    expect(onAplicar).toHaveBeenCalledWith(40, null);
  });

  it("marcar as duas comandas soma os dois totais", async () => {
    const onAplicar = await abrirComanda();
    await act(async () => [...el.querySelectorAll("button")].find((b) => b.textContent.includes("C-001")).click());
    await act(async () => [...el.querySelectorAll("button")].find((b) => b.textContent.includes("C-002")).click());
    await usar();
    expect(onAplicar).toHaveBeenCalledWith(100, null);
  });
});

describe("Dividir a conta — modo 4: valor informado (seção 4.1 da V3)", () => {
  const clicarAba = async (label) => act(async () => [...el.querySelectorAll("button")].find((b) => b.textContent.trim() === label).click());
  const usar = () => act(async () => [...el.querySelectorAll("button")].find((b) => b.textContent.trim() === "Usar este valor").click());
  const digitarValor = async (v) => act(async () => {
    const input = el.querySelector('input[aria-label="Valor que a 1ª pessoa vai pagar"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, v);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const aumentar = (indice) => act(async () => el.querySelectorAll('button[aria-label="Aumentar"]')[indice].click());

  it("1ª pessoa declara um valor; o saldo é rateado entre as demais (padrão 2 pessoas)", async () => {
    const onAplicar = vi.fn();
    await montar(<ModalDividirConta total={100} restante={100} onAplicar={onAplicar} onFechar={() => {}} />);
    await clicarAba("Valor informado");
    await digitarValor("6000"); // R$ 60,00
    expect(texto(document.body.textContent)).toContain("As outras 1 pessoa paga R$ 40,00 cada.");
    await usar();
    expect(onAplicar).toHaveBeenCalledWith(60, null); // por padrão, recebe da 1ª pessoa (o valor declarado)
  });

  it("alternar pra \"receber de um dos demais\" cobra a cota do restante", async () => {
    const onAplicar = vi.fn();
    await montar(<ModalDividirConta total={100} restante={100} onAplicar={onAplicar} onFechar={() => {}} />);
    await clicarAba("Valor informado");
    await aumentar(0); // 2 → 3 pessoas
    await digitarValor("4000"); // R$ 40,00 declarados; saldo 60 entre 2 demais = 30 cada
    await clicarAba("Receber de um dos demais");
    expect(texto(document.body.textContent)).toContain("R$ 30,00");
    await usar();
    expect(onAplicar).toHaveBeenCalledWith(30, null);
  });

  it("valor declarado nunca passa do total da conta", async () => {
    await montar(<ModalDividirConta total={50} restante={50} onAplicar={vi.fn()} onFechar={() => {}} />);
    await clicarAba("Valor informado");
    await digitarValor("9999900"); // R$ 99.999,00 — bem acima do total
    expect(texto(document.body.textContent)).toContain("R$ 50,00");
  });
});

describe("Dividir a conta — modo 7: por comanda (seção 4.1 da V3)", () => {
  const COMANDAS = [
    { comanda: "C-001", total: 40 },
    { comanda: "C-002", total: 60 },
  ];
  const abrirComanda = async () => {
    const onAplicar = vi.fn();
    await montar(<ModalDividirConta total={100} restante={100} comandas={COMANDAS} onAplicar={onAplicar} onFechar={() => {}} />);
    await act(async () => [...el.querySelectorAll("button")].find((b) => b.textContent.trim() === "Por comanda").click());
    return onAplicar;
  };
  const usar = () => act(async () => [...el.querySelectorAll("button")].find((b) => b.textContent.trim() === "Usar este valor").click());

  it("a aba \"Por comanda\" só aparece com mais de uma comanda na conta", async () => {
    await montar(<ModalDividirConta total={40} restante={40} comandas={[{ comanda: "C-001", total: 40 }]} onAplicar={vi.fn()} onFechar={() => {}} />);
    expect([...el.querySelectorAll("button")].some((b) => b.textContent.trim() === "Por comanda")).toBe(false);
  });

  it("marcar uma comanda cobra só o total dela", async () => {
    const onAplicar = await abrirComanda();
    await act(async () => [...el.querySelectorAll("button")].find((b) => b.textContent.includes("C-001")).click());
    expect(texto(document.body.textContent)).toContain("R$ 40,00");
    await usar();
    expect(onAplicar).toHaveBeenCalledWith(40, null);
  });

  it("marcar as duas comandas soma os dois totais", async () => {
    const onAplicar = await abrirComanda();
    await act(async () => [...el.querySelectorAll("button")].find((b) => b.textContent.includes("C-001")).click());
    await act(async () => [...el.querySelectorAll("button")].find((b) => b.textContent.includes("C-002")).click());
    await usar();
    expect(onAplicar).toHaveBeenCalledWith(100, null);
  });
});

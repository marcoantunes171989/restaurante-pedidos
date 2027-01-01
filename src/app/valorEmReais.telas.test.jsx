// @vitest-environment jsdom
// Digitação em reais nas telas de dinheiro: "157" é R$ 157,00, nunca R$ 1,57. Confere o número que sai de cada tela.
import { botao, cleanup, clicar, digitar, escolher, porId, porRotulo, render, sair } from "../lib/testing/telaDeTeste.jsx";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import PdvDesconto from "../pages/pdv/PdvDesconto.jsx";
import PdvAcrescimo from "../pages/pdv/PdvAcrescimo.jsx";
import PdvFechamentoCaixa from "../pages/pdv/PdvFechamentoCaixa.jsx";
import PdvReceberDividido from "../pages/pdv/PdvReceberDividido.jsx";
import { PagamentoNoCard } from "../components/orders/conta/PagamentoNoCard.jsx";
import { usePagamentoConta } from "../components/orders/checkout/usePagamentoConta.js";
import Cupons from "../pages/admin/gestao/Cupons.jsx";
import { moedaDoNumero, moedaParaNum, normalizaMoedaReais, numeroDaMoeda } from "./moedaDigitada.js";

afterEach(cleanup);

describe.each([["desconto", PdvDesconto, () => escolher(porId("desconto-motivo"), "Erro no pedido")], ["acrescimo", PdvAcrescimo, () => clicar(porId("acrescimo-motivo-Embalagem"))]])("%s", (nome, Tela, motivar) => {
  const abrir = (extra) => { const onAplicar = vi.fn(); render(<Tela subtotal={200} totalAntes={200} onAplicar={onAplicar} {...extra} />); return onAplicar; };
  it("em R$: 12,5 aplica 12,50", () => {
    const onAplicar = abrir(); motivar();
    digitar(porId(`${nome}-valor`), "12,5"); clicar(porId(`${nome}-confirmar`));
    expect(onAplicar.mock.calls[0][0]).toBe(12.5);
  });
  it("em %: 10 é dez por cento, e trocar de tipo limpa o campo", () => {
    const onAplicar = abrir(); motivar();
    digitar(porId(`${nome}-valor`), "50"); clicar(botao("%"));
    expect(porId(`${nome}-valor`).value).toBe("");
    digitar(porId(`${nome}-valor`), "10"); sair(porId(`${nome}-valor`)); expect(porId(`${nome}-valor`).value).toBe("10");
    clicar(porId(`${nome}-confirmar`)); expect(onAplicar.mock.calls[0][0]).toBe(20);
  });
  it("abre com o valor já aplicado", () => { abrir({ [`${nome}Atual`]: 7.5 }); expect(porId(`${nome}-valor`).value).toBe("7,50"); });
});

it("fechamento: moedas aceitam 1.50 como R$ 1,50 e somam no total", () => {
  render(<PdvFechamentoCaixa formasPagamento={[{ nome: "Dinheiro" }]} />);
  digitar(porId("fechamento-cedula-50"), "2"); digitar(porId("fechamento-moedas"), "1.50");
  expect(porId("fechamento-valor").value).toBe("101,50");
  sair(porId("fechamento-moedas")); expect(porId("fechamento-moedas").value).toBe("1,50");
});

it("dividir por valor: 30 cobra R$ 30,00 da pessoa", () => {
  render(<PdvReceberDividido total={100} recebido={0} formasPagamento={[{ id: 1, nome: "Dinheiro" }]} />);
  clicar(botao("Por valor"));
  digitar(porRotulo("Quanto esta pessoa vai pagar"), "30");
  expect(porId("dividir-valor-parte").textContent).toBe("30,00");
});

it("Central do Caixa, cartão da conta: duas formas somam o total, digitando em reais", () => {
  function Cartao() { const pagamento = usePagamentoConta(100); return <><PagamentoNoCard opcoes={["PIX", "Dinheiro"]} pagamento={pagamento} total={100} /><output>{JSON.stringify(pagamento.linhas)}</output></>; }
  render(<Cartao />);
  clicar(botao("PIX"));
  expect(porRotulo("Valor pago em PIX").value).toBe("100,00");
  digitar(porRotulo("Valor pago em PIX"), "57,5"); clicar(botao("Dinheiro"));
  expect(JSON.parse(document.querySelector("output").textContent)).toEqual([{ forma: "PIX", valor: 57.5 }, { forma: "Dinheiro", valor: 42.5 }]);
  expect(botao("Finalizar pagamento").disabled).toBe(false);
});
it("Pontos seguem limitados ao saldo", () => {
  function Cartao() { return <PagamentoNoCard opcoes={["Pontos"]} pagamento={usePagamentoConta(100, { maxReais: 20 })} total={100} />; }
  render(<Cartao />); clicar(botao("Pontos")); digitar(porRotulo("Valor pago em Pontos"), "35");
  expect(porRotulo("Valor pago em Pontos").value).toBe("20,00");
});

it.each([[null, ""], [0, "R$ 0,00"], [157, "R$ 157,00"], [1234.56, "R$ 1234,56"], [0.29, "R$ 0,29"]])("formulários do painel: %j guarda %j e volta igual", (numero, texto) => {
  expect(moedaDoNumero(numero)).toBe(texto); expect(numeroDaMoeda(texto)).toBe(numero); expect(moedaParaNum(texto)).toBe(numero ?? 0);
});
it("cardápio externo guarda 1500 com milhar e relê o mesmo valor", () => expect(normalizaMoedaReais(1500)).toBe("1.500,00"));

// Antes, a tela lia "12.5" como 125% e não deixava salvar de novo um cupom de 12,5%.
it("cupom de 12.5% reabre e salva", async () => {
  const editarCupom = vi.fn(async () => ({ ok: true }));
  render(<Cupons cupons={[{ id: 3, codigo: "LIVRE", tipo: "percentual", valor: 12.5, ativo: true }]} editarCupom={editarCupom} />);
  clicar(botao("Editar")); await act(async () => botao("Salvar cupom").click());
  expect(editarCupom).toHaveBeenCalledWith(3, expect.objectContaining({ valor: "12.5" }));
});
it("fechamento: escolher a forma leva o cursor ao valor", () => {
  render(<PdvFechamentoCaixa formasPagamento={[{ nome: "Pix" }, { nome: "Dinheiro" }]} />);
  porId("fechamento-finalizadora-Dinheiro").focus(); clicar(porId("fechamento-finalizadora-Dinheiro"));
  expect(document.activeElement).toBe(porId("fechamento-valor"));
});

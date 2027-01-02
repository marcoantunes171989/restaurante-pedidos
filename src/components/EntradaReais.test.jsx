// @vitest-environment jsdom
import { act, useState } from "react";
import { botao, cleanup, clicar, digitar, render, sair } from "../lib/testing/telaDeTeste.jsx";
import { afterEach, expect, it, vi } from "vitest";
import EntradaReais from "./EntradaReais.jsx";

afterEach(cleanup);
const campo = () => document.querySelector("input");
const escrever = (texto, inputType) => act(() => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(campo(), texto);
  campo().dispatchEvent(new InputEvent("input", { bubbles: true, inputType }));
});
const teclar = (teclas) => [...teclas].forEach((t) => escrever(campo().value + t, "insertText"));
const apagar = () => escrever(campo().value.slice(0, -1), "deleteContentBackward");
const colar = (texto) => act(() => { const e = new Event("paste", { bubbles: true, cancelable: true }); e.clipboardData = { getData: () => texto }; campo().dispatchEvent(e); });

function Tela({ inicial = null, teto = Infinity, espia, ...props }) {
  const [v, setV] = useState(inicial);
  return <><EntradaReais aria-label="Valor" valor={v} aoMudar={(n) => { espia?.(n); setV(n == null ? null : Math.min(n, teto)); }} {...props} /><button onClick={() => setV(100)}>cem</button><button onClick={() => setV(null)}>limpar</button></>;
}

it("preenche dos centavos para os reais, tecla a tecla, e envia o número", () => {
  const espia = vi.fn(); render(<Tela espia={espia} />);
  const passos = [["1", "0,01", 0.01], ["2", "0,12", 0.12], ["3", "1,23", 1.23], ["4", "12,34", 12.34], ["5", "123,45", 123.45], ["6", "1.234,56", 1234.56], ["7", "12.345,67", 12345.67]];
  for (const [tecla, exibido, numero] of passos) { teclar(tecla); expect(campo().value).toBe(exibido); expect(espia).toHaveBeenLastCalledWith(numero); }
  sair(campo()); expect(campo().value).toBe("12.345,67");
});
it("apagar volta casa por casa até esvaziar", () => {
  const espia = vi.fn(); render(<Tela inicial={1.23} espia={espia} />);
  apagar(); expect(campo().value).toBe("0,12"); apagar(); expect(campo().value).toBe("0,01");
  apagar(); expect(campo().value).toBe(""); expect(espia).toHaveBeenLastCalledWith(null);
});
it("zero digitado vale zero; digitar a vírgula não atrapalha", () => {
  const espia = vi.fn(); render(<Tela espia={espia} />);
  teclar("0"); expect(campo().value).toBe("0,00"); expect(espia).toHaveBeenLastCalledWith(0);
  clicar(botao("limpar")); teclar("157,50"); expect(campo().value).toBe("157,50"); expect(espia).toHaveBeenLastCalledWith(157.5);
});
it.each([["157", "157,00", 157], ["1.500", "1.500,00", 1500], ["R$ 1.234,56", "1.234,56", 1234.56], ["157.5", "157,50", 157.5]])("colar %s vale o que está escrito", (texto, exibido, numero) => {
  const espia = vi.fn(); render(<Tela inicial={9} espia={espia} />);
  colar(texto); expect(campo().value).toBe(exibido); expect(espia).toHaveBeenLastCalledWith(numero);
  colar("abc"); expect(campo().value).toBe(exibido);
});
it("campo só de leitura não aceita colar", () => { render(<Tela inicial={9} readOnly />); colar("157"); expect(campo().value).toBe("9,00"); });
it("ao entrar no campo o texto fica selecionado, também com o mouse", () => {
  render(<Tela inicial={100} />);
  campo().focus(); expect([campo().selectionStart, campo().selectionEnd]).toEqual([0, 6]);
  campo().setSelectionRange(6, 6); clicar(campo()); // o clique que deu o foco desmarca
  expect([campo().selectionStart, campo().selectionEnd]).toEqual([0, 6]);
  campo().setSelectionRange(2, 2); clicar(campo()); // o segundo clique posiciona o cursor
  expect(campo().selectionStart).toBe(2);
});
it("o texto acompanha o valor da tela: atalho, limpeza e teto", () => {
  render(<Tela teto={250} />);
  teclar("3"); clicar(botao("cem")); expect(campo().value).toBe("100,00");
  clicar(botao("limpar")); expect(campo().value).toBe("");
  digitar(campo(), "90000"); expect(campo().value).toBe("250,00");
  teclar("0"); expect(campo().value).toBe("250,00"); // já no teto
});
it("acima do máximo a tecla é ignorada", () => {
  render(<Tela maximo={999.99} />); teclar("99999"); teclar("9"); expect(campo().value).toBe("999,99");
});
it("com prefixo mostra R$; em percentual o número vale como digitado", () => {
  render(<Tela prefixo />); teclar("1000"); expect(campo().value).toBe("R$ 10,00"); apagar(); expect(campo().value).toBe("R$ 1,00");
  cleanup();
  render(<Tela percentual />); digitar(campo(), "12,5"); sair(campo()); expect(campo().value).toBe("12,5");
  clicar(botao("cem")); expect(campo().value).toBe("100");
});
it("com negativo aceita o sinal antes do número; sem ele, ignora", () => {
  const espia = vi.fn(); render(<Tela negativo espia={espia} />);
  teclar("-"); expect(campo().value).toBe("-"); teclar("200"); expect(campo().value).toBe("-2,00"); expect(espia).toHaveBeenLastCalledWith(-2);
  cleanup(); render(<Tela />); teclar("-200"); expect(campo().value).toBe("2,00");
});
it.each([[-5], [1.115], [1.005], [Infinity], [1e21], [NaN], [undefined], ["12"]])("valor fora do padrão (%j) não derruba a tela", (v) => {
  render(<EntradaReais valor={v} aoMudar={() => {}} />); expect(campo()).toBeTruthy();
  render(<EntradaReais percentual valor={v} aoMudar={() => {}} />); expect(campo()).toBeTruthy();
});
it("trocar de janela no meio da digitação não seleciona o texto", () => {
  render(<Tela />); campo().focus(); teclar("10150"); campo().setSelectionRange(6, 6);
  sair(campo()); // a janela saiu, mas o campo segue ativo
  act(() => campo().dispatchEvent(new FocusEvent("focusin", { bubbles: true })));
  expect([campo().selectionStart, campo().selectionEnd]).toEqual([6, 6]);
});

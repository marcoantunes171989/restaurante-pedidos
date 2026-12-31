// @vitest-environment jsdom
import { act, useState } from "react";
import { botao, cleanup, clicar, digitar, render, sair } from "../lib/testing/telaDeTeste.jsx";
import { afterEach, expect, it, vi } from "vitest";
import EntradaReais from "./EntradaReais.jsx";

afterEach(cleanup);
const campo = () => document.querySelector("input");

function Tela({ inicial = null, teto = Infinity, espia, ...props }) {
  const [v, setV] = useState(inicial);
  return <><EntradaReais aria-label="Valor" valor={v} aoMudar={(n) => { espia?.(n); setV(n == null ? null : Math.min(n, teto)); }} {...props} /><button onClick={() => setV(100)}>cem</button><button onClick={() => setV(null)}>limpar</button></>;
}

it("digita em reais, envia o número a cada tecla e completa os centavos ao sair", () => {
  const espia = vi.fn();
  render(<Tela espia={espia} />);
  digitar(campo(), "157"); expect(campo().value).toBe("157"); expect(espia).toHaveBeenLastCalledWith(157);
  digitar(campo(), "157,5"); expect(espia).toHaveBeenLastCalledWith(157.5);
  sair(campo()); expect(campo().value).toBe("157,50");
  digitar(campo(), ""); expect(espia).toHaveBeenLastCalledWith(null); expect(campo().value).toBe("");
});
it("colar valor com ponto de milhar não divide por mil", () => {
  const espia = vi.fn();
  render(<Tela espia={espia} />);
  digitar(campo(), "1.234,56"); expect(espia).toHaveBeenLastCalledWith(1234.56);
  digitar(campo(), "1.500"); expect(espia).toHaveBeenLastCalledWith(1500);
  sair(campo()); expect(campo().value).toBe("1500,00");
});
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
  digitar(campo(), "3"); clicar(botao("cem")); expect(campo().value).toBe("100,00");
  clicar(botao("limpar")); expect(campo().value).toBe("");
  digitar(campo(), "900"); expect(campo().value).toBe("250,00");
  digitar(campo(), "9000"); expect(campo().value).toBe("250,00"); // já no teto
});
it("só a vírgula não apaga o que vem depois; acima do máximo a tecla é ignorada", () => {
  render(<Tela inicial={5} maximo={999.99} />);
  digitar(campo(), ","); expect(campo().value).toBe(","); digitar(campo(), ",5"); sair(campo()); expect(campo().value).toBe("0,50");
  digitar(campo(), "999"); digitar(campo(), "9999"); expect(campo().value).toBe("999");
});
it("com prefixo mostra R$; em percentual não completa as casas", () => {
  render(<Tela prefixo />); digitar(campo(), "R$ 10"); expect(campo().value).toBe("R$ 10"); sair(campo()); expect(campo().value).toBe("R$ 10,00");
  cleanup();
  render(<Tela percentual />); digitar(campo(), "10"); sair(campo()); expect(campo().value).toBe("10");
  clicar(botao("cem")); expect(campo().value).toBe("100");
});
it.each([[-5], [1.115], [1.005], [Infinity], [1e21], [NaN], [undefined], ["12"]])("valor fora do padrão (%j) não derruba a tela", (v) => {
  render(<EntradaReais valor={v} aoMudar={() => {}} />); expect(campo()).toBeTruthy();
});
it("limpar o formulário também apaga um zero digitado", () => {
  render(<Tela />); digitar(campo(), "0"); expect(campo().value).toBe("0"); clicar(botao("limpar")); clicar(botao("cem")); clicar(botao("limpar")); expect(campo().value).toBe("");
  render(<Tela inicial={0} />); clicar(botao("limpar")); expect(campo().value).toBe("");
});
it("clicar no meio do que já foi digitado não seleciona tudo", () => {
  render(<Tela />); campo().focus(); digitar(campo(), "1570"); campo().setSelectionRange(2, 2); clicar(campo()); expect(campo().selectionEnd).toBe(2);
});
it("trocar de janela no meio da digitação não seleciona nem completa o texto", () => {
  render(<Tela />); campo().focus(); digitar(campo(), "101,5"); campo().setSelectionRange(5, 5);
  sair(campo()); expect(campo().value).toBe("101,5"); // a janela saiu, mas o campo segue ativo
  act(() => campo().dispatchEvent(new FocusEvent("focusin", { bubbles: true })));
  expect([campo().selectionStart, campo().selectionEnd]).toEqual([5, 5]);
  act(() => campo().blur()); expect(campo().value).toBe("101,50");
});

// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import ConfirmacaoGlobal from "./ConfirmacaoGlobal.jsx";
import { confirmar } from "../lib/confirmar.js";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let raiz, alvo;
afterEach(() => {
  act(() => raiz.unmount());
  alvo.remove();
});

// A Promise volta embrulhada para o await não esperar a resposta antes do clique.
async function pedir(opcoes) {
  alvo = document.body.appendChild(document.createElement("div"));
  raiz = createRoot(alvo);
  await act(async () => raiz.render(<ConfirmacaoGlobal />));
  const caixa = {};
  await act(async () => { caixa.resposta = confirmar({ titulo: "Excluir", mensagem: "Excluir este lançamento?", confirmar: "Sim, excluir", ...opcoes }); });
  return caixa;
}
const botao = (texto) => [...document.querySelectorAll("button")].find((b) => b.textContent === texto);
const clicar = (texto) => act(async () => botao(texto).click());
const tecla = (key) => act(async () => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })); });

describe("confirmar()", () => {
  it("devolve texto vazio ao confirmar e fecha a janela", async () => {
    const { resposta } = await pedir();
    await clicar("Sim, excluir");
    await expect(resposta).resolves.toBe("");
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("devolve null ao cancelar", async () => {
    const { resposta } = await pedir();
    await clicar("Cancelar");
    await expect(resposta).resolves.toBeNull();
  });

  it("Esc desiste, e atalhos não chegam à tela por trás", async () => {
    let atalhos = 0;
    const ouvir = () => { atalhos++; };
    window.addEventListener("keydown", ouvir);
    const { resposta } = await pedir();
    await tecla("F12");
    await tecla("Escape");
    await expect(resposta).resolves.toBeNull();
    expect(atalhos).toBe(0);
    window.removeEventListener("keydown", ouvir);
  });

  it("com escolha, devolve o texto e a opção; começa na primeira", async () => {
    const escolha = { rotulo: "O que cancelar", opcoes: [["uma", "Só esta"], ["proximas", "Esta e as próximas"]] };
    const primeira = await pedir({ escolha });
    await clicar("Sim, excluir");
    await expect(primeira.resposta).resolves.toEqual({ texto: "", escolha: "uma" });
    act(() => raiz.unmount()); alvo.remove();
    const segunda = await pedir({ escolha });
    await act(async () => document.querySelector('input[value="proximas"]').click());
    await clicar("Sim, excluir");
    await expect(segunda.resposta).resolves.toEqual({ texto: "", escolha: "proximas" });
  });

  it("campo obrigatório: só libera preenchido e o envio do formulário devolve o texto", async () => {
    const { resposta } = await pedir({ campo: { rotulo: "Telefone", obrigatorio: true } });
    expect(botao("Sim, excluir").disabled).toBe(true);
    const campo = document.querySelector('input[name="motivo"]');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(campo, " 11999998888 ");
      campo.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => { campo.closest("form").requestSubmit(); });
    await expect(resposta).resolves.toBe("11999998888");
  });
});

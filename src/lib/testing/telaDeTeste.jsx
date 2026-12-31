// Apoio dos testes de tela: monta o componente e simula digitação, clique e saída do campo.
import { act } from "react";
import { createRoot } from "react-dom/client";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let raiz, caixa;
export function cleanup() { if (raiz) act(() => raiz.unmount()); caixa?.remove(); raiz = caixa = null; }
export function render(elemento) { cleanup(); caixa = document.createElement("div"); document.body.appendChild(caixa); raiz = createRoot(caixa); act(() => raiz.render(elemento)); }
export const digitar = (campo, texto) => act(() => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(campo, texto);
  campo.dispatchEvent(new Event("input", { bubbles: true }));
});
export const escolher = (campo, valor) => act(() => { campo.value = valor; campo.dispatchEvent(new Event("change", { bubbles: true })); });
export const clicar = (alvo) => act(() => { alvo.click(); });
export const sair = (campo) => act(() => { campo.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); });
export const porId = (id) => document.querySelector(`[data-testid="${id}"]`);
export const botao = (texto) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === texto || b.textContent.trim().startsWith(texto));
export const porRotulo = (texto) => document.querySelector(`[aria-label="${texto}"]`) || [...document.querySelectorAll("label")].find((l) => l.textContent.includes(texto))?.querySelector("input");

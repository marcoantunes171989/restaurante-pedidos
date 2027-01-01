// @vitest-environment jsdom
// Fidelidade no padrão clean: salvar a regra e trocar a situação chamam a mesma função de antes.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { FidelidadeAdmin } from "../App.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el;
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; });
async function abrir(tela) {
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(tela));
}
const botao = (inicio) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(inicio));
const clicar = (alvo) => act(async () => alvo.click());

it("Fidelidade: salva a regra e troca a situação da recompensa", async () => {
  const api = { salvarRegra: vi.fn(), editarRecompensa: vi.fn() };
  await abrir(<FidelidadeAdmin api={api} regra={{ id: 1, valorPorPonto: 2, pontosPorReal: 100, ativo: true, temValidade: true, validadeDias: 180 }}
    recompensas={[{ id: 5, nome: "Sobremesa", pontosNecessarios: 100, ativo: true }]} />);
  await clicar(botao("Salvar regra"));
  expect(api.salvarRegra).toHaveBeenCalledWith({ valorPorPonto: 2, pontosPorReal: 100, ativo: true, validadeDias: "180" });
  await clicar(botao("Inativar"));
  expect(api.editarRecompensa).toHaveBeenCalledWith(5, { ativo: false });
});

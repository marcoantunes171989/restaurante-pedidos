// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import PdvReceberDividido from "./PdvReceberDividido";
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root;
afterEach(() => { act(() => root?.unmount()); document.body.innerHTML = ""; });
const montar = async (props) => {
  const el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  const onLancarPagamento = vi.fn();
  await act(async () => root.render(<PdvReceberDividido aberto mesa="Mesa 1" total={100} recebido={0} formasPagamento={[{ id: 9, nome: "Convênio", tipo: "convenio" }]} onLancarPagamento={onLancarPagamento} {...props} />));
  const botao = document.querySelector('[data-testid="dividir-lancar"]');
  await act(async () => botao.dispatchEvent(new MouseEvent("click", { bubbles: true })));
  return { botao, onLancarPagamento };
};

it("parte recusada no convênio mostra o motivo e não é lançada", async () => {
  const recusarPagamento = vi.fn(() => "Identifique o cliente desta conta para usar Convênio.");
  const { botao, onLancarPagamento } = await montar({ recusarPagamento });
  expect(recusarPagamento).toHaveBeenCalledWith(expect.objectContaining({ tipo: "convenio" }), 25);
  expect(document.querySelector('[data-testid="dividir-recusa"]').textContent).toContain("Identifique o cliente");
  expect(botao.disabled).toBe(true);
  expect(onLancarPagamento).not.toHaveBeenCalled();
});

it("sem recusa, a parte no convênio é lançada", async () => {
  const { onLancarPagamento } = await montar({ recusarPagamento: () => null });
  expect(onLancarPagamento).toHaveBeenCalledWith(expect.objectContaining({ forma: "Convênio", valor: 25 }));
});

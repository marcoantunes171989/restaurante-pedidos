// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import PdvReceberDividido from "./PdvReceberDividido";
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root;
afterEach(() => { act(() => root?.unmount()); document.body.innerHTML = ""; });
const montar = async (pagamentos) => {
  const el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  const onLancarPagamento = vi.fn();
  const recebido = pagamentos.reduce((s, p) => s + p.valor, 0);
  await act(async () => root.render(<PdvReceberDividido aberto mesa="Mesa 1" total={100} recebido={recebido} pagamentos={pagamentos} formasPagamento={[{ id: 1, nome: "Pix" }]} onLancarPagamento={onLancarPagamento} />));
  const botao = [...document.querySelectorAll("button")].find((b) => b.textContent.includes("Lançar pagamento"));
  await act(async () => botao.dispatchEvent(new MouseEvent("click", { bubbles: true })));
  return { botao, onLancarPagamento };
};
const parte = (n) => ({ id: n, parte: n, valor: 25, forma: "Pix" });

it("conta dividida e toda recebida não aceita outro lançamento", async () => {
  const { botao, onLancarPagamento } = await montar([1, 2, 3, 4].map(parte));
  expect(botao.disabled).toBe(true);
  expect(onLancarPagamento).not.toHaveBeenCalled();
});

it("parte já paga não é cobrada de novo; parte em aberto segue lançando", async () => {
  const paga = await montar([parte(1)]);
  expect(paga.onLancarPagamento).not.toHaveBeenCalled();
  act(() => root.unmount()); document.body.innerHTML = "";
  const aberta = await montar([parte(2)]);
  expect(aberta.onLancarPagamento).toHaveBeenCalledWith(expect.objectContaining({ valor: 25, parte: 1 }));
});

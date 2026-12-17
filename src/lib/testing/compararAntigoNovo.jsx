// Auxiliar dos testes de comparação antigo × novo: monta as duas versões lado a lado, repete o mesmo roteiro
// de cliques/digitação nas duas e compara o HTML (e as chamadas registradas) a cada passo.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect } from "vitest";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const montados = [];
export function limpar() {
  montados.splice(0).forEach(({ root, el }) => { act(() => root.unmount()); el.remove(); });
}

// Monta o componente antigo e o novo lado a lado, cada um com props "frescas" (fabrica(lado)).
export async function montarPar(Antigo, Novo, fabrica) {
  const lados = [];
  for (const [nome, Comp] of [["antigo", Antigo], ["novo", Novo]]) {
    const el = document.createElement("div");
    document.body.appendChild(el);
    const root = createRoot(el);
    const ctx = fabrica(nome);
    await act(async () => { root.render(<Comp {...ctx.props} />); });
    await act(async () => {});
    montados.push({ root, el });
    lados.push({ el, ctx, root, Comp });
  }
  const [a, b] = lados;
  const iguais = (rotulo = "") => {
    expect(b.el.innerHTML, `HTML diferente ${rotulo}`).toBe(a.el.innerHTML);
    if (a.ctx.log) expect(b.ctx.log(), `chamadas diferentes ${rotulo}`).toEqual(a.ctx.log());
  };
  // Executa o mesmo roteiro nos dois lados e compara o HTML (e as chamadas registradas).
  const passo = async (rotulo, fn) => {
    for (const lado of lados) { await act(async () => { await fn(lado.el, lado.ctx); }); await act(async () => {}); }
    iguais(rotulo);
  };
  const rerender = async (rotulo, mudar) => {
    for (const lado of lados) { await act(async () => { lado.root.render(<lado.Comp {...mudar(lado.ctx.props)} />); }); }
    iguais(rotulo);
  };
  iguais("(inicial)");
  return { a, b, passo, rerender, iguais };
}

export const achar = (el, sel, texto) => [...el.querySelectorAll(sel)].find((n) => !texto || n.textContent.includes(texto));
export const clicar = (n) => { if (!n) throw new Error("elemento nao encontrado"); n.click(); };
export function digitar(n, valor) {
  if (!n) throw new Error("campo nao encontrado");
  const proto = n.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : n.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value").set.call(n, valor);
  n.dispatchEvent(new Event(n.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
}
export function tecla(n, key) { n.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })); }

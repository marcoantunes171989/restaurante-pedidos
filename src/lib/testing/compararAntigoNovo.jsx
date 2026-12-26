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

// A versão nova liga cada campo ao rótulo (id, for, aria-label), o que a antiga não fazia. Só esses atributos,
// e só em campos e rótulos, ficam fora da comparação.
export const semNomeDoCampo = (html) => html.replace(/<(?:label|input|select|textarea)\b[^>]*>/g, (tag) => tag.replace(/ (?:id|for|aria-label)="[^"]*"/g, ""));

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
    expect(semNomeDoCampo(b.el.innerHTML), `HTML diferente ${rotulo}`).toBe(semNomeDoCampo(a.el.innerHTML));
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

const semEspaco = (t) => String(t || "").replace(/\s+/g, "");
const rotuloDoBotao = (b) => b.getAttribute("aria-label") || semEspaco(b.textContent);
/** Para telas redesenhadas: tudo o que a versão antiga mostrava (textos, botões, marcas e rótulos) continua na nova. */
export function faltandoNaNova(htmlAntigo, htmlNovo) {
  const montar = (html) => { const d = document.createElement("div"); d.innerHTML = html; return d; };
  const antigo = montar(htmlAntigo);
  const novo = montar(htmlNovo);
  const faltas = [];
  const texto = semEspaco(novo.textContent);
  const andar = document.createTreeWalker(antigo, NodeFilter.SHOW_TEXT);
  for (let n = andar.nextNode(); n; n = andar.nextNode()) if (semEspaco(n.textContent) && !texto.includes(semEspaco(n.textContent))) faltas.push(`texto: ${n.textContent}`);
  const contar = (raiz, seletor, chave) => [...raiz.querySelectorAll(seletor)].reduce((m, e) => m.set(chave(e), (m.get(chave(e)) || 0) + 1), new Map());
  for (const [nome, seletor, chave] of [
    ["botão", "button", rotuloDoBotao],
    ["data-testid", "[data-testid]", (e) => e.getAttribute("data-testid")],
    ["aria-label", "[aria-label]", (e) => e.getAttribute("aria-label")],
    ["papel", "[role]", (e) => e.getAttribute("role")],
    ["título", "h1,h2,h3", (e) => semEspaco(e.textContent)],
  ]) {
    const depois = contar(novo, seletor, chave);
    for (const [valor, qtd] of contar(antigo, seletor, chave)) if ((depois.get(valor) || 0) < qtd) faltas.push(`${nome}: ${valor}`);
  }
  return faltas;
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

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

// Ajustes da padronização visual que a versão antiga não tem e que ficam fora da comparação:
// nome dos campos (id, for, aria-label, só em campos e rótulos), sombra, raio e cor da borda dos cartões.
const CINZAS_ANTIGOS = /-\[#(?:E5E7EB|DDE4E8|D0D5DD|E2E8F0|E1E7EB|EAECF0|D1D5DB|EEF1F4|F2F4F7|DDE2E8|E4E7EC)\]$/;
const classeAtual = (c) => (/(?:^|:)(?:border|divide)/.test(c) ? c.replace(CINZAS_ANTIGOS, "-[var(--pp-border)]") : c.replace(/rounded-(?:2xl|3xl|\[(?:2|1\.75|1\.5)rem\])$/, "rounded-xl"));
export const semAjusteVisual = (html) => html
  .replace(/<(?:label|input|select|textarea)\b[^>]*>/g, (tag) => tag.replace(/ (?:id|for|aria-label)="[^"]*"/g, ""))
  .replace(/class="([^"]*)"/g, (_, classes) => `class="${classes.split(/\s+/).filter((c) => c && !/(?:^|:)shadow-/.test(c)).map(classeAtual).join(" ")}"`);

const SIMBOLOS = /\s|✕|✓|○|●|＋|\+|→|[\u{1F300}-\u{1FAFF}]|\uFE0F/gu;
/**
 * Para telas que passaram ao Design System (outros botões, ícones e janelas): compara o que a pessoa vê e usa, e não as
 * classes: textos na mesma ordem, campos (tipo, valor, opções, bloqueio) e botões (nome e bloqueio). Ícones e o X da janela ficam fora.
 */
export function telaParaAPessoa(html) {
  const d = document.createElement("div");
  d.innerHTML = html;
  const limpo = (t) => String(t || "").replace(SIMBOLOS, "");
  const nome = (b) => limpo(b.getAttribute("aria-label") || b.textContent);
  return {
    texto: limpo(d.textContent),
    campos: [...d.querySelectorAll("input,select,textarea")].map((c) => [c.tagName, c.type, c.value, c.disabled, c.placeholder || "", [...(c.options || [])].map((o) => `${o.value}:${o.textContent}:${o.selected}`)]),
    botoes: [...d.querySelectorAll("button")].map((b) => [nome(b), b.disabled]).filter(([n]) => !/^Fechar/.test(n)),
  };
}

// Monta o componente antigo e o novo lado a lado, cada um com props "frescas" (fabrica(lado)).
export async function montarPar(Antigo, Novo, fabrica, retrato = semAjusteVisual) {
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
    expect(retrato(b.el.innerHTML), `tela diferente ${rotulo}`).toEqual(retrato(a.el.innerHTML));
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

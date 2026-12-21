// @vitest-environment jsdom
// Documentação de melhorias: lista por módulo, item de menu só para administrador e rota conhecida.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cwd } from "node:process";
import { afterEach, describe, expect, it } from "vitest";
import DocumentacaoMelhoriasAdmin from "./DocumentacaoMelhoriasAdmin.jsx";
import { montarMenuDoAdmin } from "../../app/menuDoAdmin.jsx";
import { SECOES_ADMIN_RECONHECIDAS } from "../../lib/historicoNavegacao.js";
import { MODULOS_DOCUMENTACAO } from "../../dados/documentacaoMelhorias";
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root, el;
const montar = async () => {
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(<DocumentacaoMelhoriasAdmin />));
};
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; });

const cartoes = () => [...document.querySelectorAll('[data-testid="melhoria"]')];
const chip = (nome) => [...document.querySelectorAll('[data-testid="modulos-documentacao"] button')].find((b) => b.textContent.startsWith(nome));

describe("tela Documentação de melhorias", () => {
  it("abre em Recentes, com o módulo e a data de liberação em produção de cada melhoria", async () => {
    await montar();
    expect(document.querySelector("h1").textContent).toBe("Documentação de melhorias");
    expect(chip("Recentes").getAttribute("aria-pressed")).toBe("true");
    expect(cartoes().length).toBeGreaterThanOrEqual(4);
    const primeiro = cartoes()[0];
    expect(primeiro.querySelector('[data-testid="melhoria-modulo"]').textContent).toBeTruthy();
    expect(primeiro.querySelector('[data-testid="melhoria-liberacao"]').textContent).toMatch(/Liberado em produção em 20\/12\/2026 20:30 · versão 3086d60a/);
    expect(document.body.textContent).toContain("Controle de Acessos volta a registrar as sessões em produção");
    expect(document.body.textContent).not.toContain("Tela Entregadores");
  });

  it("Caixa / PDV mostra pedido, implementado, data e status", async () => {
    await montar();
    await act(async () => chip("Caixa / PDV").dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(cartoes()).toHaveLength(4);
    const t = cartoes()[0].textContent;
    expect(t).toContain("O que foi pedido");
    expect(t).toContain("O que foi implementado");
    expect(cartoes()[0].querySelector('[data-testid="melhoria-status"]').textContent).toBe("Em produção");
    expect(document.body.textContent).toContain("PIN de supervisor opcional por empresa");
    expect(document.querySelector('[data-testid="melhoria-modulo"]')).toBeNull();
    // prints: PIN (3) e fechamento (3); cada um abre a imagem inteira
    const imgs = [...document.querySelectorAll('[data-testid="melhoria-prints"] a[href] img')];
    expect(imgs.length).toBeGreaterThanOrEqual(6);
    expect(imgs.every((i) => i.getAttribute("alt") && i.parentElement.getAttribute("target") === "_blank")).toBe(true);
  });

  it("tem um filtro por módulo e cada módulo mostra só as suas melhorias", async () => {
    await montar();
    for (const m of MODULOS_DOCUMENTACAO) expect(chip(m.nome)).toBeTruthy();
    await act(async () => chip("Financeiro").dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(cartoes()).toHaveLength(2);
    expect(cartoes()[0].textContent).toContain("Convênio protegido por loja");
    expect(cartoes()[0].querySelector('[data-testid="melhoria-liberacao"]').textContent).toContain("Liberado em produção em 16/12/2026");
    await act(async () => chip("Caixa / PDV").dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(cartoes()).toHaveLength(4);
  });

  it("melhoria ainda não liberada em produção mostra o status e avisa", async () => {
    await montar();
    await act(async () => chip("Cadastros").dispatchEvent(new MouseEvent("click", { bubbles: true })));
    const ifood = cartoes().find((x) => x.textContent.includes("iFood: pedidos pela API"));
    expect(ifood.querySelector('[data-testid="melhoria-status"]').textContent).toBe("Em homologação");
    expect(ifood.querySelector('[data-testid="melhoria-liberacao"]').textContent).toContain("Ainda não liberado em produção");
  });
});

describe("item de menu e rota da documentação", () => {
  const itens = (currentUser, isSuperAdmin = false) => montarMenuDoAdmin({ isSuperAdmin, currentUser }).flatMap((g) => g.itens).map((i) => i.id);

  it("aparece para o administrador e para o super admin, não para os demais perfis", () => {
    expect(itens({ accessIds: ["admin"] })).toContain("documentacao-melhorias");
    expect(itens({ superAdmin: true }, true)).toContain("documentacao-melhorias");
    expect(itens({ accessIds: ["cashier"] })).not.toContain("documentacao-melhorias");
    expect(itens(null)).not.toContain("documentacao-melhorias");
  });

  it("tem endereço conhecido e é desenhada pelo App", () => {
    expect(SECOES_ADMIN_RECONHECIDAS).toContain("documentacao-melhorias");
    expect(readFileSync(resolve(cwd(), "src/App.jsx"), "utf8")).toContain('ativo === "documentacao-melhorias"');
  });
});

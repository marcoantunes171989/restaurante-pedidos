// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import PdvAjuda from "./PdvAjuda";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el;
const montar = async (props = {}) => { el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el); await act(async () => root.render(<PdvAjuda contexto={{ nomeLoja: "Loja Teste", taxaServico: 10 }} onFechar={() => {}} {...props} />)); };
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; });

describe("PdvAjuda — Central de Ajuda do PDV", () => {
  it("abre na visão geral do PDV compacto, com o índice completo e a versão", async () => {
    await montar();
    expect(el.textContent).toContain("Central de ajuda do PDV");
    expect(el.textContent).toContain("v2026.12.16");
    expect(el.querySelector("nav").textContent).toContain("Localizar pedidos");
    expect(el.querySelector("article").textContent).toContain("Visão geral da tela");
    expect(el.querySelector("article").textContent).toContain("Rodapé de atalhos");
  });

  it("a busca filtra o índice pelo conteúdo (comanda, mesa e inexistente)", async () => {
    await montar();
    const busca = el.querySelector('[aria-label="Buscar na ajuda"]');
    const digitar = async (v) => act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(busca, v);
      busca.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await digitar("1 a 9999");
    expect(el.querySelector("nav").textContent).toContain("Comanda: só o número vale");
    await digitar("juntar mesas");
    expect(el.querySelector("nav").textContent).toContain("Transferir, separar e juntar mesas");
    await digitar("zzzzz-nada");
    expect(el.textContent).toContain("Nada encontrado");
  });

  it("Esc fecha a ajuda", async () => {
    const onFechar = vi.fn();
    await montar({ onFechar });
    await act(async () => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(onFechar).toHaveBeenCalled();
  });
});

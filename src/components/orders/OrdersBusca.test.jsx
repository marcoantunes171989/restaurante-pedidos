// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import OrdersBusca, { alternarChip, chipAtivo } from "./OrdersBusca";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, container;
afterEach(() => { if (root) act(() => root.unmount()); container?.remove(); root = container = null; });

describe("atalhos (chips) da busca de pedidos", () => {
  it("liga, desliga e combina palavras", () => {
    expect(alternarChip("", "externo")).toBe("externo");
    expect(alternarChip("externo", "pix")).toBe("externo pix");
    expect(alternarChip("externo pix", "externo")).toBe("pix");
    expect(alternarChip("pix", "pix")).toBe("");
    expect(alternarChip("em aberto", "em aberto")).toBe("");
    expect(alternarChip("externo", "em aberto")).toBe("externo em aberto");
  });
  it("número de pedido na busca é substituído pelo chip", () => {
    expect(alternarChip("#4", "pix")).toBe("pix");
    expect(alternarChip("Pedido Nº 4", "externo")).toBe("externo");
  });
  it("reconhece chip ativo só por palavra inteira, sem acento", () => {
    expect(chipAtivo("externo pix", "pix")).toBe(true);
    expect(chipAtivo("pixel", "pix")).toBe(false);
    expect(chipAtivo("Cartão", "cartao")).toBe(true);
  });
});

describe("componente OrdersBusca", () => {
  function montar(valorInicial = "") {
    const onChange = vi.fn();
    container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
    act(() => root.render(<OrdersBusca valor={valorInicial} onChange={onChange} />));
    return onChange;
  }
  const chip = (nome) => [...container.querySelectorAll('button[aria-pressed]')].find((b) => b.textContent === nome);
  it("mostra os chips e clicar chama onChange com a palavra", () => {
    const onChange = montar("");
    expect(container.querySelectorAll('button[aria-pressed]').length).toBe(8);
    act(() => chip("WhatsApp").dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(onChange).toHaveBeenCalledWith("whatsapp");
  });
  it("chip ativo fica pressionado e clicar de novo tira a palavra", () => {
    const onChange = montar("externo pix");
    expect(chip("Externo").getAttribute("aria-pressed")).toBe("true");
    expect(chip("Pix").getAttribute("aria-pressed")).toBe("true");
    expect(chip("Interno").getAttribute("aria-pressed")).toBe("false");
    act(() => chip("Pix").dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(onChange).toHaveBeenCalledWith("externo");
  });
  it("botão limpar zera a busca", () => {
    const onChange = montar("pix");
    act(() => container.querySelector('button[aria-label="Limpar busca"]').dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(onChange).toHaveBeenCalledWith("");
  });
});

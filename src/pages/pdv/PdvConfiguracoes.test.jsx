// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import PdvConfiguracoes from "./PdvConfiguracoes";
import { CONFIG_PDV_PADRAO } from "./pdvConfigEstabelecimento";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el;
const montar = async (props) => { el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el); await act(async () => root.render(<PdvConfiguracoes config={CONFIG_PDV_PADRAO} onFechar={() => {}} {...props} />)); };
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; });
const q = (id) => el.querySelector(`[data-testid="${id}"]`);

describe("PdvConfiguracoes", () => {
  it("mostra a aba inicial atual selecionada", async () => {
    await montar({ config: { abaInicial: "comanda", modoBalcao: false } });
    expect(el.querySelector('select[aria-label="Aba inicial da central de atendimento"]').value).toBe("comanda");
  });

  it("trocar a aba inicial chama onSalvar com o novo valor", async () => {
    const onSalvar = vi.fn();
    await montar({ onSalvar });
    const select = el.querySelector('select[aria-label="Aba inicial da central de atendimento"]');
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, "value").set.call(select, "delivery");
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(onSalvar).toHaveBeenCalledWith({ abaInicial: "delivery" });
  });

  it("alternar modo balcão chama onSalvar com o valor invertido", async () => {
    const onSalvar = vi.fn();
    await montar({ config: { abaInicial: "mesa", modoBalcao: false }, onSalvar });
    expect(q("config-modo-balcao").getAttribute("aria-pressed")).toBe("false");
    await act(async () => q("config-modo-balcao").click());
    expect(onSalvar).toHaveBeenCalledWith({ modoBalcao: true });
  });

  it("botão de fechar chama onFechar", async () => {
    const onFechar = vi.fn();
    await montar({ onFechar });
    await act(async () => el.querySelector('button[aria-label="Fechar"]').click());
    expect(onFechar).toHaveBeenCalled();
  });
});

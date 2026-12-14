// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CrmFormularioPublico from "./CrmFormularioPublico";
import { codigoDoCaminho } from "../lib/crmFormularioPublico";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let host; let root;
beforeEach(() => { host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

const apiFake = (extra = {}) => ({ ler: vi.fn(async () => ({ loja: "Burger Station", titulo: "Orce sua festa", texto: "" })), enviar: vi.fn(async () => {}), ...extra });
const montar = async (api, codigo = "abc") => { await act(async () => { root.render(<CrmFormularioPublico codigo={codigo} api={api} />); }); };
const digitar = async (el, valor) => {
  const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value").set.call(el, valor); el.dispatchEvent(new Event("input", { bubbles: true })); });
};
const preencher = async () => {
  const [nome, telefone] = host.querySelectorAll("input");
  await digitar(nome, "João");
  await digitar(telefone, "(18) 99999-0001");
  await act(async () => { host.querySelector('input[type="checkbox"]').click(); });
};
const enviar = async () => { await act(async () => { host.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); }); };

describe("CrmFormularioPublico", () => {
  it("só lê o código de um endereço no formato certo", () => {
    expect(codigoDoCaminho(`/contato/${"a1".repeat(16)}`)).toBe("a1".repeat(16));
    expect(codigoDoCaminho("/contato/1")).toBe("");
    expect(codigoDoCaminho("/login")).toBe("");
  });

  it("só envia com nome, telefone e aceite", async () => {
    const api = apiFake();
    await montar(api);
    await enviar();
    expect(api.enviar).not.toHaveBeenCalled();
    await preencher();
    await enviar();
    expect(api.enviar).toHaveBeenCalledWith("abc", expect.objectContaining({ nome: "João", aceite: true, site: "" }));
    expect(host.textContent).toContain("Recebemos");
  });

  it("mostra o erro do servidor e mantém o que foi digitado", async () => {
    await montar(apiFake({ enviar: async () => { throw new Error("Muitos envios. Tente de novo mais tarde."); } }));
    await preencher();
    await enviar();
    expect(host.textContent).toContain("Muitos envios");
    expect(host.querySelector("input").value).toBe("João");
  });

  it("formulário desligado não mostra campos", async () => {
    await montar(apiFake({ ler: async () => null }));
    expect(host.textContent).toContain("não está disponível");
    expect(host.querySelector("form")).toBeNull();
  });
});

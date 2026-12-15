// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import AvisoSefazWhatsapp from "./AvisoSefazWhatsapp.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, container;
afterEach(() => { if (root) act(() => root.unmount()); container?.remove(); root = container = null; });
const q = (id) => container.querySelector(`[data-testid="${id}"]`);
const esperar = () => act(async () => { await new Promise((r) => setTimeout(r, 10)); });
const botao = (texto) => [...container.querySelectorAll("button")].find((b) => b.textContent.trim() === texto);
const digitar = (el, v) => act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); });

const situacao = (extra = {}) => ({ ok: true, uf: "SP", whatsapp_conectado: true, avisos: [], config: { ativo: false, telefones: [], documentos: ["nfce", "nfe"], avisar_instavel: false, minutos_instavel: 15, avisar_volta: true }, ...extra });

async function montar(api) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root.render(<AvisoSefazWhatsapp lojaId={7} api={api} />));
  await esperar();
}

describe("Aviso de SEFAZ por WhatsApp (tela)", () => {
  it("começa desligado e só deixa ligar com um número válido", async () => {
    const api = { situacao: vi.fn(async () => situacao()), salvar: vi.fn(async (_l, c) => ({ ok: true, config: { ...c, telefones: ["11999998888"] } })), testar: vi.fn() };
    await montar(api);
    expect(q("aviso-estado").textContent).toBe("Desligado");
    expect(botao("Ligar aviso").disabled).toBe(true);
    await digitar(q("aviso-numero"), "123");
    expect(q("aviso-numero-invalido")).not.toBeNull();
    await digitar(q("aviso-numero"), "(11) 99999-8888");
    expect(q("aviso-numero-invalido")).toBeNull();
    await act(async () => { botao("Ligar aviso").click(); });
    await esperar();
    expect(api.salvar).toHaveBeenCalledWith(7, expect.objectContaining({ ativo: true, telefones: ["(11) 99999-8888"], documentos: ["nfce", "nfe"] }));
    expect(q("aviso-retorno").textContent).toContain("Aviso ligado");
  });

  it("WhatsApp desconectado: avisa e bloqueia o teste", async () => {
    const api = { situacao: async () => situacao({ whatsapp_conectado: false, config: { ...situacao().config, ativo: true, telefones: ["11999998888"] } }), salvar: vi.fn(), testar: vi.fn() };
    await montar(api);
    expect(q("aviso-sem-whatsapp")).not.toBeNull();
    expect(botao("Enviar mensagem de teste").disabled).toBe(true);
    expect(q("aviso-estado").textContent).toBe("Ligado");
  });

  it("teste envia só quando há número salvo e WhatsApp conectado", async () => {
    const api = { situacao: async () => situacao({ config: { ...situacao().config, ativo: true, telefones: ["11999998888"] } }), salvar: vi.fn(), testar: vi.fn(async () => ({ ok: true, enviados: 1 })) };
    await montar(api);
    await act(async () => { botao("Enviar mensagem de teste").click(); });
    await esperar();
    expect(api.testar).toHaveBeenCalledWith(7);
    expect(q("aviso-retorno").textContent).toContain("1 número");
  });

  it("mostra os últimos avisos", async () => {
    const api = { situacao: async () => situacao({ avisos: [{ id: 1, tipo: "caiu", documento: "nfce", status: "enviado", enviados: 2, criado_em: "2026-12-15T17:32:00Z" }] }), salvar: vi.fn(), testar: vi.fn() };
    await montar(api);
    expect(q("aviso-historico").textContent).toContain("NFC-e · Fora do ar");
    expect(q("aviso-historico").textContent).toContain("enviado (2)");
  });

  it("função ainda não atualizada ou sem permissão: mostra o motivo, sem quebrar a tela", async () => {
    await montar({ situacao: async () => { throw new Error("Sem permissão para configurar o WhatsApp desta loja."); } });
    expect(q("aviso-sefaz-erro").textContent).toContain("Sem permissão");
  });
});

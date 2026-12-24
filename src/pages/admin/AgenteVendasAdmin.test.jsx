// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../lib/supabase", () => ({ supabase: {} }));
import AgenteVendasAdmin from "./AgenteVendasAdmin";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root; let container;
afterEach(() => { act(() => root?.unmount()); container?.remove(); root = null; });

const apiFalsa = () => ({
  painel: vi.fn().mockResolvedValue({ config: {}, whatsapp: null, leads: [], agenda: [] }),
  configSalvar: vi.fn().mockResolvedValue(null),
  leadAdicionar: vi.fn().mockResolvedValue(1),
});
async function montar(api) {
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
  await act(async () => { root.render(<AgenteVendasAdmin lojaId={1} api={api} />); });
}
const botao = (txt) => [...container.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(txt));
const clicar = (el) => act(async () => { el.click(); });
const digitar = (rotulo, valor) => act(async () => {
  const el = container.querySelector(`[aria-label="${rotulo}"]`);
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, valor);
  el.dispatchEvent(new Event("input", { bubbles: true }));
});

describe("tela do agente de vendas", () => {
  it("avisa que o WhatsApp não está conectado e liga o agente", async () => {
    const api = apiFalsa();
    await montar(api);
    expect(container.textContent).toContain("não está conectado");
    await clicar(botao("Ligar agente"));
    expect(api.configSalvar).not.toHaveBeenCalled(); // antes, confirma que o número é só de vendas
    expect(container.textContent).toContain("para de receber pedidos");
    await clicar(botao("Sim, é só de vendas"));
    expect(api.configSalvar).toHaveBeenCalledWith(1, expect.objectContaining({ ativo: true }));
  });

  it("só adiciona possível cliente com o consentimento marcado", async () => {
    const api = apiFalsa();
    await montar(api);
    await clicar(botao("Clientes"));
    await digitar("WhatsApp com DDD", "18 99999-0000");
    await digitar("Como autorizou o contato", "pediu na feira");
    expect(botao("Adicionar").disabled).toBe(true);
    await clicar(container.querySelector("input[type=checkbox]"));
    await clicar(botao("Adicionar"));
    expect(api.leadAdicionar).toHaveBeenCalledWith(1, expect.objectContaining({ telefone: "18 99999-0000" }));
  });

  it("mostra como o cliente vai receber a apresentação", async () => {
    await montar(apiFalsa());
    await clicar(botao("Ajustes"));
    expect(container.querySelector('[data-testid="previa-apresentacao"]').textContent).toContain("Pedido Prime");
  });

  it("sincroniza a captação sem ligar o envio", async () => {
    const api = apiFalsa();
    api.captacaoDisponiveis = vi.fn(async () => ({ segmentos: [{ segmento: "pizzaria", total: 12 }], na_fila: 0 }));
    api.captacaoSincronizar = vi.fn(async () => 12);
    await montar(api);
    await clicar(botao("Ajustes"));
    await clicar(botao("Sincronizar captação"));
    const enviar = [...document.body.querySelectorAll("button")].find((b) => b.textContent.trim() === "Sincronizar 12");
    await clicar(enviar);
    expect(api.captacaoSincronizar).toHaveBeenCalledWith(1, [], 12);
    expect(api.configSalvar).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("12 contato(s) no funil");
  });

  it("o passo a passo mostra o que falta e some quando tudo está pronto", async () => {
    const api = apiFalsa();
    await montar(api);
    expect(container.textContent).toContain("0 de 5 passos prontos");
    act(() => root.unmount()); container.remove();
    api.painel.mockResolvedValue({ config: { ativo: true, local: "https://meet.exemplo/sala", sobre_produto: "x".repeat(60) }, whatsapp: { status: "conectado", robo_ativo: true, numero: "5518999990000" }, leads: [], agenda: [] });
    await montar(api);
    expect(container.querySelector('[aria-label="Primeiros passos"]')).toBeNull();
    expect(container.textContent).toContain("Agente ligado e atendendo");
  });

  it("mostra quem está esperando uma pessoa e devolve ao agente", async () => {
    const api = apiFalsa();
    api.leadAcao = vi.fn().mockResolvedValue(null);
    api.painel.mockResolvedValue({ config: {}, whatsapp: null, agenda: [], leads: [{ id: 7, estado: "humano", estabelecimento: "Pizzaria Bella", telefone: "18999990003", motivo_equipe: "Pediu preço" }] });
    await montar(api);
    expect(container.querySelector('[aria-label="Precisa de você"]').textContent).toContain("Pediu preço");
    await clicar(botao("Devolver ao agente"));
    expect(api.leadAcao).toHaveBeenCalledWith(1, 7, "devolver");
  });

  it("escolhe os horários por botões e salva", async () => {
    const api = apiFalsa();
    await montar(api);
    await clicar(botao("Ajustes"));
    await clicar(botao("09:00"));
    await clicar(botao("16:00"));
    await clicar(botao("Salvar ajustes"));
    expect(api.configSalvar).toHaveBeenLastCalledWith(1, expect.objectContaining({ horarios: ["09:00", "10:00", "14:00"] }));
  });

  it("depois de salvar, os ajustes continuam na tela", async () => {
    const api = apiFalsa();
    let salvo = {};
    api.configSalvar = vi.fn(async (_l, c) => { salvo = c; });
    api.painel = vi.fn(async () => ({ config: salvo, whatsapp: null, leads: [], agenda: [] }));
    await montar(api);
    await clicar(botao("Ajustes"));
    await clicar(botao("09:00"));
    await clicar(botao("Salvar ajustes"));
    expect(botao("09:00").getAttribute("aria-pressed") ?? botao("09:00").getAttribute("aria-selected")).toBe("true");
  });

  it("o simulador conduz a conversa sem gravar nada", async () => {
    const api = apiFalsa();
    await montar(api);
    await clicar(botao("Testar"));
    for (const t of ["oi", "sim"]) {
      await digitar("Mensagem do cliente", t);
      await clicar(botao("Enviar"));
    }
    expect(container.textContent).toContain("nome do seu estabelecimento");
    expect(api.configSalvar).not.toHaveBeenCalled();
  });
});

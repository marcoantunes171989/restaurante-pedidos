// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
const invoke = vi.fn();
vi.mock("../../lib/supabase", () => ({ supabase: { rpc: (...a) => rpc(...a), functions: { invoke: (...a) => invoke(...a) } } }));
const { LeadForm } = await import("./LeadForm.jsx");

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root;
let container;

beforeEach(async () => {
  window.scrollTo = vi.fn();
  rpc.mockReset().mockResolvedValue({ error: null });
  invoke.mockReset().mockResolvedValue({});
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root.render(<LeadForm />));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const campo = (id) => document.getElementById(id);
function digitar(id, valor) {
  const el = campo(id);
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, valor);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function enviar() {
  digitar("lead-nome", "Ana Souza");
  digitar("lead-estabelecimento", "Cantina da Nona");
  digitar("lead-whatsapp", "18999990001");
  await act(async () => { document.querySelector("form").requestSubmit(); });
}
const chamadas = () => rpc.mock.calls.map(([nome]) => nome);

describe("LeadForm: aceite de contato no WhatsApp", () => {
  it("vem desmarcado e sem ele o envio é o de sempre", async () => {
    expect(campo("lead-aceite").checked).toBe(false);
    await enviar();
    expect(chamadas()).toEqual(["pub_criar_lead"]);
    expect(rpc.mock.calls[0][1]).not.toHaveProperty("aceite");
  });

  it("marcado, envia pela função que guarda o aceite", async () => {
    await act(async () => { campo("lead-aceite").click(); });
    await enviar();
    expect(chamadas()).toEqual(["pub_criar_lead_com_aceite"]);
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_nome: "Ana Souza", p_whatsapp: "18999990001" });
  });

  it("sem a migration 335 no banco, o formulário continua funcionando", async () => {
    rpc.mockResolvedValueOnce({ error: { code: "PGRST202" } });
    await act(async () => { campo("lead-aceite").click(); });
    await enviar();
    expect(chamadas()).toEqual(["pub_criar_lead_com_aceite", "pub_criar_lead"]);
    expect(document.querySelector('[role="status"]')).not.toBeNull();
  });

  it("com e-mail pede a confirmação; sem e-mail não", async () => {
    await enviar();
    expect(invoke).not.toHaveBeenCalled();
    await act(async () => root.render(<LeadForm key="outro" />));
    digitar("lead-email", "ana@exemplo.com");
    await enviar();
    expect(invoke).toHaveBeenCalledWith("email-lead", { body: { whatsapp: "18999990001" } });
  });

  it("outra falha com aceite mostra erro e não regrava sem ele", async () => {
    rpc.mockResolvedValueOnce({ error: { code: "PT429" } });
    await act(async () => { campo("lead-aceite").click(); });
    await enviar();
    expect(chamadas()).toEqual(["pub_criar_lead_com_aceite"]);
    expect(document.querySelector('[role="status"]')).toBeNull();
    expect(document.querySelector('[role="alert"]')).not.toBeNull();
  });

  it("campo obrigatório vazio mostra o erro, leva o cursor até ele e não envia", async () => {
    await act(async () => { document.querySelector("form").requestSubmit(); });
    expect(rpc).not.toHaveBeenCalled();
    expect(document.querySelectorAll('[role="alert"]')).toHaveLength(3);
    expect(document.activeElement).toBe(campo("lead-nome"));
  });
});

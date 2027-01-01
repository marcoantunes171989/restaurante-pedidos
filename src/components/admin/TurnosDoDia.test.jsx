// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import TurnosDoDia from "./TurnosDoDia";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el;
async function montar(rpc, props = {}) {
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => { root.render(<TurnosDoDia supabase={{ rpc }} lojaId={7} podeEditar {...props} />); });
}
afterEach(() => { act(() => root?.unmount()); el?.remove(); });
const campo = (id) => el.querySelector(`[data-testid="turno-${id}"]`);
const botao = (texto) => [...el.querySelectorAll("button")].find((b) => b.textContent === texto);
const digitar = (input, valor) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, valor);
  input.dispatchEvent(new Event("input", { bubbles: true }));
});
const banco = () => vi.fn(async (_, a) => ({ data: { turnos: a.p_turnos ?? null }, error: null }));

describe("TurnosDoDia", () => {
  it("abre no padrão, salva o novo horário e volta ao padrão", async () => {
    const rpc = banco();
    await montar(rpc);
    expect([campo("almoco-inicio").value, campo("noite-fim").value]).toEqual(["11:00", "23:00"]);
    expect(botao("Salvar turnos").disabled).toBe(true);
    await digitar(campo("noite-fim"), "02:00");
    await act(async () => botao("Salvar turnos").click());
    expect(rpc.mock.lastCall[1].p_turnos[2]).toEqual({ id: "noite", inicio: "18:00", fim: "02:00" });
    expect(el.textContent).toContain("Turnos salvos");
    await act(async () => botao("Usar horários padrão").click());
    await act(async () => botao("Salvar turnos").click());
    expect(rpc.mock.lastCall[1].p_turnos).toBeNull();
  });

  it("horário cruzado avisa e não grava", async () => {
    const rpc = banco();
    await montar(rpc);
    await digitar(campo("almoco-fim"), "16:00");
    await act(async () => botao("Salvar turnos").click());
    expect(el.querySelector('[role="alert"]').textContent).toContain("Almoço e Tarde");
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("banco sem a migration não mostra nada; quem não é administrador só vê", async () => {
    await montar(vi.fn(async () => ({ data: null, error: { code: "PGRST202" } })));
    expect(el.textContent).toBe("");
    act(() => root.unmount()); el.remove();
    await montar(banco(), { podeEditar: false });
    expect(el.querySelector("fieldset").disabled).toBe(true);
    expect(botao("Salvar turnos")).toBeUndefined();
  });
});

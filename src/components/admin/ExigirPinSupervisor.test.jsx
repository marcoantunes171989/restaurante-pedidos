// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import ExigirPinSupervisor from "./ExigirPinSupervisor";
import { buscarConfigPinSupervisor } from "../../lib/pinSupervisorParametro";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el;
const montar = async (supabase) => {
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(<ExigirPinSupervisor supabase={supabase} lojaId={9} />));
  await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
};
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; });
const caixa = () => el.querySelector('[data-testid="param-exigir-pin"]');
const clicar = async () => act(async () => { caixa().click(); await new Promise((r) => setTimeout(r, 10)); });

describe("Configurações › PIN de supervisor", () => {
  it("nasce desmarcado e marcar grava no servidor", async () => {
    const rpc = vi.fn(async (nome) => (nome === "app_pin_supervisor_config"
      ? { data: { exigir: false, temSupervisor: true }, error: null }
      : { data: { exigir: true }, error: null }));
    await montar({ rpc });
    expect(caixa().checked).toBe(false);
    await clicar();
    expect(rpc).toHaveBeenCalledWith("app_pin_supervisor_definir", { p_loja_id: 9, p_exigir: true });
    expect(caixa().checked).toBe(true);
  });

  it("sem supervisor cadastrado o servidor recusa e a caixa continua desmarcada", async () => {
    const rpc = vi.fn(async (nome) => (nome === "app_pin_supervisor_config"
      ? { data: { exigir: false, temSupervisor: false }, error: null }
      : { data: null, error: { message: "sem_supervisor_cadastrado" } }));
    await montar({ rpc });
    await clicar();
    expect(caixa().checked).toBe(false);
    expect(el.textContent).toContain("Cadastre antes um supervisor");
  });

  it("banco sem a migration 357: card some e o PDV continua exigindo PIN", async () => {
    const rpc = vi.fn(async () => ({ data: null, error: { message: "function does not exist" } }));
    await montar({ rpc });
    expect(caixa()).toBeNull();
    expect(await buscarConfigPinSupervisor({ rpc }, 9)).toBeNull();
  });
});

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
const sim = () => el.querySelector('[data-testid="param-pin-sim"]');
const nao = () => el.querySelector('[data-testid="param-pin-nao"]');
const caixa = sim;
const clicar = async (alvo = sim) => act(async () => { alvo().click(); await new Promise((r) => setTimeout(r, 10)); });

describe("Configurações › PIN de supervisor", () => {
  it("escolher Sim grava no servidor e só uma opção fica marcada", async () => {
    const rpc = vi.fn(async (nome) => (nome === "app_pin_supervisor_config"
      ? { data: { exigir: false, temSupervisor: true }, error: null }
      : { data: { exigir: true }, error: null }));
    await montar({ rpc });
    expect(sim().checked).toBe(false);
    expect(nao().checked).toBe(true);
    await clicar();
    expect(rpc).toHaveBeenCalledWith("app_pin_supervisor_definir", { p_loja_id: 9, p_exigir: true });
    expect(sim().checked).toBe(true);
    expect(nao().checked).toBe(false);
  });

  it("sem supervisor cadastrado o servidor recusa Sim e avisa", async () => {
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

describe("Configurações › PIN obrigatório = Sim sem supervisor", () => {
  it("avisa que ninguém consegue liberar e permite voltar para Não", async () => {
    const rpc = vi.fn(async (nome) => (nome === "app_pin_supervisor_config"
      ? { data: { exigir: true, temSupervisor: false }, error: null }
      : { data: { exigir: false }, error: null }));
    await montar({ rpc });
    expect(sim().checked).toBe(true);
    expect(el.querySelector('[data-testid="aviso-sem-supervisor"]').textContent).toContain("ninguém consegue liberar");
    await clicar(nao);
    expect(rpc).toHaveBeenCalledWith("app_pin_supervisor_definir", { p_loja_id: 9, p_exigir: false });
    expect(nao().checked).toBe(true);
  });
});

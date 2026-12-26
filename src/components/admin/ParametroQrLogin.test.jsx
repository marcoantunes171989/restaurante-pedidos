// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import ParametroQrLogin from "./ParametroQrLogin";

let root, el;
async function montar(rpc, props = {}) {
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => { root.render(<ParametroQrLogin supabase={{ rpc }} lojaId={7} podeEditar {...props} />); });
}
afterEach(() => { if (root) act(() => root.unmount()); el?.remove(); root = el = null; });

const radio = (s) => el.querySelector(`[data-testid="login-qr-${s}"]`);

describe("ParametroQrLogin", () => {
  it("começa em Não e salva Sim no servidor", async () => {
    const rpc = vi.fn(async (nome) => ({ data: nome === "app_salvar_login_qr_code", error: null }));
    await montar(rpc);
    expect(radio("nao").checked).toBe(true);
    await act(async () => { radio("sim").click(); });
    expect(rpc).toHaveBeenLastCalledWith("app_salvar_login_qr_code", { p_loja_id: 7, p_ativo: true });
    expect(radio("sim").checked).toBe(true);
  });

  it("banco sem a função: não mostra nada", async () => {
    await montar(vi.fn(async () => ({ data: null, error: { code: "PGRST202", message: "not found" } })));
    expect(el.textContent).toBe("");
  });

  it("falha na leitura: avisa e lê de novo ao tentar novamente", async () => {
    const rpc = vi.fn()
      .mockResolvedValueOnce({ data: null, error: { message: "Failed to fetch" } })
      .mockResolvedValue({ data: true, error: null });
    await montar(rpc);
    expect(el.textContent).toContain("Não foi possível ler");
    await act(async () => { el.querySelector("button").click(); });
    expect(radio("sim").checked).toBe(true);
  });

  it("quem não é administrador não altera", async () => {
    await montar(vi.fn(async () => ({ data: false, error: null })), { podeEditar: false });
    expect(radio("sim").disabled).toBe(true);
  });
});

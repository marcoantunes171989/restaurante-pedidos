import { describe, expect, it, vi } from "vitest";
import { pinValido, verificarPinSupervisor } from "./supervisorPdv";

describe("pinValido", () => {
  it("aceita só dígitos, 4 a 8 caracteres", () => {
    expect(pinValido("1234")).toBe(true);
    expect(pinValido("12345678")).toBe(true);
    expect(pinValido("123")).toBe(false);
    expect(pinValido("123456789")).toBe(false);
    expect(pinValido("12a4")).toBe(false);
    expect(pinValido("")).toBe(false);
    expect(pinValido(undefined)).toBe(false);
  });
});

describe("verificarPinSupervisor", () => {
  it("sem supabase/lojaId/pin inválido, não chama a rede", async () => {
    const rpc = vi.fn();
    expect(await verificarPinSupervisor(null, { lojaId: 1, pin: "1234" })).toMatchObject({ ok: false });
    expect(await verificarPinSupervisor({ rpc }, { lojaId: null, pin: "1234" })).toMatchObject({ ok: false });
    expect(await verificarPinSupervisor({ rpc }, { lojaId: 1, pin: "12" })).toMatchObject({ ok: false });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("PIN correto: devolve ok e o supervisor, sem nunca ver o hash", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { ok: true, usuario: { id: 7, nome: "Marcos Supervisor" } }, error: null });
    const r = await verificarPinSupervisor({ rpc }, { lojaId: 9, pin: "4321" });
    expect(rpc).toHaveBeenCalledWith("app_pdv_verificar_pin_supervisor", { p_loja_id: 9, p_pin: "4321" });
    expect(r).toEqual({ ok: true, usuario: { id: 7, nome: "Marcos Supervisor" } });
  });

  it("PIN incorreto: ok false com motivo claro", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { ok: false, code: "INVALID_PIN" }, error: null });
    const r = await verificarPinSupervisor({ rpc }, { lojaId: 9, pin: "0000" });
    expect(r.ok).toBe(false);
    expect(r.motivo).toContain("incorreto");
  });

  it("erro de rede/RPC não derruba a chamada: ok false", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: "timeout" } });
    expect(await verificarPinSupervisor({ rpc }, { lojaId: 9, pin: "1234" })).toMatchObject({ ok: false });
    const rpcLanca = vi.fn().mockRejectedValue(new Error("rede"));
    expect(await verificarPinSupervisor({ rpc: rpcLanca }, { lojaId: 9, pin: "1234" })).toMatchObject({ ok: false });
  });
});

// Nova etapa do login (06/12/2026): identificar a empresa por CNPJ/CPF ANTES
// de pedir e-mail/senha (migration 279: pub_identificar_empresa_login).
import { beforeEach, describe, expect, it, vi } from "vitest";

const rpcMock = vi.fn();
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    rpc: rpcMock,
    from: () => ({}),
    storage: { from: () => ({}) },
    channel: () => ({ on: () => ({ subscribe: () => {} }) }),
    removeChannel: () => {},
  }),
}));
const { identificarEmpresaLogin } = await import("./supabase.js");

beforeEach(() => { rpcMock.mockReset(); });

describe("identificarEmpresaLogin", () => {
  it("normaliza o documento (tira máscara, maiúsculo) antes de chamar a RPC", async () => {
    rpcMock.mockResolvedValue({ data: [{ id: 9, nome: "Burger Station", prefixo: "HAM", logo_url: null, ativo: true, licenca_bloqueada: false }], error: null });
    await identificarEmpresaLogin("11.222.333/0001-81");
    expect(rpcMock).toHaveBeenCalledWith("pub_identificar_empresa_login", { p_documento: "11222333000181" });
  });

  it("documento curto demais (menos de 11 caracteres) nem chama a RPC", async () => {
    const r = await identificarEmpresaLogin("123");
    expect(rpcMock).not.toHaveBeenCalled();
    expect(r).toEqual({ ok: false, error: "DOCUMENTO_INVALIDO" });
  });

  it("empresa encontrada: devolve os campos mapeados (sem dado sensível)", async () => {
    rpcMock.mockResolvedValue({ data: [{ id: 9, nome: "Burger Station", prefixo: "HAM", logo_url: "https://x/logo.png", ativo: true, licenca_bloqueada: false }], error: null });
    const r = await identificarEmpresaLogin("11222333000181");
    expect(r).toEqual({ ok: true, empresa: { id: 9, nome: "Burger Station", prefixo: "HAM", logoUrl: "https://x/logo.png", ativo: true, licencaBloqueada: false } });
  });

  it("nenhuma linha devolvida: NAO_ENCONTRADA", async () => {
    rpcMock.mockResolvedValue({ data: [], error: null });
    const r = await identificarEmpresaLogin("11222333000181");
    expect(r).toEqual({ ok: false, error: "NAO_ENCONTRADA" });
  });

  it("empresa inativa: ainda devolve ok, com ativo=false (tela decide a mensagem)", async () => {
    rpcMock.mockResolvedValue({ data: [{ id: 2, nome: "Sushi House", prefixo: "SUS", logo_url: null, ativo: false, licenca_bloqueada: false }], error: null });
    const r = await identificarEmpresaLogin("46790979000140");
    expect(r.ok).toBe(true);
    expect(r.empresa.ativo).toBe(false);
  });

  it("erro da RPC: devolve ok=false com a mensagem", async () => {
    rpcMock.mockResolvedValue({ data: null, error: { message: "function not found" } });
    const r = await identificarEmpresaLogin("11222333000181");
    expect(r).toEqual({ ok: false, error: "function not found" });
  });

  it("aceita CPF (11 dígitos) também", async () => {
    rpcMock.mockResolvedValue({ data: [{ id: 5, nome: "Forno & Lenha", prefixo: "PIZ", logo_url: null, ativo: true, licenca_bloqueada: false }], error: null });
    await identificarEmpresaLogin("335.178.760-03");
    expect(rpcMock).toHaveBeenCalledWith("pub_identificar_empresa_login", { p_documento: "33517876003" });
  });
});

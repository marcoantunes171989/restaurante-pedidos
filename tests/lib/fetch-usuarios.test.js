import { beforeEach, describe, expect, it, vi } from "vitest";

// ════════════════════════════════════════════════════════════
// Microgate 10C — Gap B: fetchUsuarios usa SOMENTE a RPC
// app_listar_usuarios. Nenhum cenário pode cair em SELECT direto
// em tab_usuarios (fail-closed, RPC-only).
// Testes com mock do client: não provam a segurança do PostgreSQL.
// ════════════════════════════════════════════════════════════

const mock = vi.hoisted(() => ({ rpc: null, from: null }));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    rpc: (...args) => mock.rpc(...args),
    from: (...args) => mock.from(...args),
    auth: { getSession: async () => ({ data: { session: null } }) },
    channel: () => ({ on() { return this; }, subscribe() { return this; } }),
    removeChannel: () => {},
  }),
}));

const { fetchUsuarios } = await import("../../src/lib/supabase.js");

const LINHA_A = {
  id: 7,
  nome: "Usuario A",
  email: "usuario.a@example.test",
  perfil: "admin",
  ativo: true,
  ids_acesso: ["pedidos"],
  loja_id: 3,
  cargo_id: null,
  super_admin: false,
  permissoes_acoes: {},
};

const LINHA_B = {
  id: 8,
  nome: "Usuario B",
  email: "usuario.b@example.test",
  perfil: "atendente",
  ativo: true,
  ids_acesso: [],
  loja_id: 3,
  cargo_id: 2,
  super_admin: false,
  permissoes_acoes: {},
};

beforeEach(() => {
  mock.rpc = vi.fn();
  mock.from = vi.fn(() => {
    throw new Error("SELECT direto proibido");
  });
});

function rpcUnicaSemArgumentos() {
  expect(mock.rpc).toHaveBeenCalledTimes(1);
  expect(mock.rpc).toHaveBeenCalledWith("app_listar_usuarios");
  expect(mock.from).not.toHaveBeenCalled();
}

describe("fetchUsuarios — somente app_listar_usuarios", () => {
  it("RPC retorna array válido: mapeia cada linha do jsonb para o formato do app", async () => {
    mock.rpc.mockResolvedValue({ data: [LINHA_A, LINHA_B], error: null });
    const lista = await fetchUsuarios();
    rpcUnicaSemArgumentos();
    expect(lista).toHaveLength(2);
    expect(lista[0]).toMatchObject({ id: 7, email: "usuario.a@example.test", lojaId: 3, active: true });
    expect(lista[1]).toMatchObject({ id: 8, email: "usuario.b@example.test", cargoId: 2 });
    expect(lista[0]).not.toHaveProperty("password");
  });

  it("RPC retorna array vazio: retorna lista vazia, sem SELECT alternativo", async () => {
    mock.rpc.mockResolvedValue({ data: [], error: null });
    await expect(fetchUsuarios()).resolves.toEqual([]);
    rpcUnicaSemArgumentos();
  });

  it("RPC retorna erro operacional (PostgREST): relança o erro original, sem fallback", async () => {
    const erro = { code: "PGRST202", message: "Could not find the function" };
    mock.rpc.mockResolvedValue({ data: null, error: erro });
    await expect(fetchUsuarios()).rejects.toBe(erro);
    rpcUnicaSemArgumentos();
  });

  it("sem JWT (anon sem EXECUTE, 42501): relança o erro original, sem mascarar e sem SELECT", async () => {
    const erro = { code: "42501", message: "permission denied for function app_listar_usuarios" };
    mock.rpc.mockResolvedValue({ data: null, error: erro });
    await expect(fetchUsuarios()).rejects.toBe(erro);
    rpcUnicaSemArgumentos();
  });

  it("resposta incompatível (objeto, não array): rejeita com contrato de resposta inválida, sem SELECT", async () => {
    mock.rpc.mockResolvedValueOnce({ data: { inesperado: true }, error: null });
    await expect(fetchUsuarios()).rejects.toThrow("Resposta invalida");
    expect(mock.from).not.toHaveBeenCalled();
  });

  it("resposta incompatível (escalar/null sem erro): rejeita com contrato de resposta inválida, sem SELECT", async () => {
    mock.rpc.mockResolvedValueOnce({ data: "x", error: null });
    await expect(fetchUsuarios()).rejects.toThrow("Resposta invalida");
    mock.rpc.mockResolvedValueOnce({ data: null, error: null });
    await expect(fetchUsuarios()).rejects.toThrow("Resposta invalida");
    expect(mock.from).not.toHaveBeenCalled();
  });

  it("falha de rede (exceção no client): propaga, sem SELECT alternativo", async () => {
    mock.rpc.mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(fetchUsuarios()).rejects.toThrow("Failed to fetch");
    expect(mock.from).not.toHaveBeenCalled();
  });
});

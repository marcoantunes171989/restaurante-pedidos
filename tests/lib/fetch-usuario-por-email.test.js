import { beforeEach, describe, expect, it, vi } from "vitest";

// ════════════════════════════════════════════════════════════
// R23-B6M1M — fetchUsuarioPorEmail usa SOMENTE a RPC app_usuario_sessao
// (migration 111: jsonb, igualdade exata de e-mail, NULL ao negar).
// Nenhum cenário pode cair em SELECT direto em tab_usuarios.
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

const { fetchUsuarioPorEmail } = await import("../../src/lib/supabase.js");

const LINHA = {
  id: 7,
  nome: "Usuario Teste",
  email: "usuario.teste@example.test",
  perfil: "admin",
  ativo: true,
  ids_acesso: ["pedidos"],
  loja_id: 3,
  cargo_id: null,
  super_admin: false,
  permissoes_acoes: {},
};

beforeEach(() => {
  mock.rpc = vi.fn();
  mock.from = vi.fn(() => {
    throw new Error("SELECT direto proibido");
  });
});

function rpcUnicaComEmail(email) {
  expect(mock.rpc).toHaveBeenCalledTimes(1);
  expect(mock.rpc).toHaveBeenCalledWith("app_usuario_sessao", { p_email: email });
  expect(mock.from).not.toHaveBeenCalled();
}

describe("fetchUsuarioPorEmail — somente app_usuario_sessao", () => {
  it("usuário autorizado: mapeia o jsonb da RPC para o formato do app", async () => {
    mock.rpc.mockResolvedValue({ data: LINHA, error: null });
    const u = await fetchUsuarioPorEmail("  Usuario.Teste@Example.test ");
    rpcUnicaComEmail("usuario.teste@example.test");
    expect(u).toMatchObject({ id: 7, email: "usuario.teste@example.test", lojaId: 3, active: true });
    expect(u).not.toHaveProperty("password");
  });

  it("RPC retorna NULL (negado/inexistente): null, sem SELECT alternativo", async () => {
    mock.rpc.mockResolvedValue({ data: null, error: null });
    await expect(fetchUsuarioPorEmail("usuario.teste@example.test")).resolves.toBeNull();
    rpcUnicaComEmail("usuario.teste@example.test");
  });

  it("sem JWT (anon sem EXECUTE, 42501): lança erro de autorização distinto", async () => {
    mock.rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "permission denied for function app_usuario_sessao" } });
    await expect(fetchUsuarioPorEmail("usuario.teste@example.test"))
      .rejects.toMatchObject({ code: "USUARIO_SESSAO_NAO_AUTORIZADO" });
    rpcUnicaComEmail("usuario.teste@example.test");
  });

  it("JWT inválido/expirado (PGRST301): lança erro de autorização distinto", async () => {
    mock.rpc.mockResolvedValue({ data: null, error: { code: "PGRST301", message: "JWT expired" } });
    await expect(fetchUsuarioPorEmail("usuario.teste@example.test"))
      .rejects.toMatchObject({ code: "USUARIO_SESSAO_NAO_AUTORIZADO" });
    expect(mock.from).not.toHaveBeenCalled();
  });

  it("falha operacional (erro PostgREST): relança o erro original", async () => {
    const erro = { code: "PGRST202", message: "Could not find the function" };
    mock.rpc.mockResolvedValue({ data: null, error: erro });
    await expect(fetchUsuarioPorEmail("usuario.teste@example.test")).rejects.toBe(erro);
    rpcUnicaComEmail("usuario.teste@example.test");
  });

  it("falha de rede (exceção no client): propaga, sem SELECT alternativo", async () => {
    mock.rpc.mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(fetchUsuarioPorEmail("usuario.teste@example.test")).rejects.toThrow("Failed to fetch");
    expect(mock.from).not.toHaveBeenCalled();
  });

  it("e-mail vazio: null sem nenhuma chamada", async () => {
    await expect(fetchUsuarioPorEmail("   ")).resolves.toBeNull();
    await expect(fetchUsuarioPorEmail(null)).resolves.toBeNull();
    expect(mock.rpc).not.toHaveBeenCalled();
    expect(mock.from).not.toHaveBeenCalled();
  });

  it("consulta de outro usuário negada pela RPC (NULL): null, sem SELECT", async () => {
    mock.rpc.mockResolvedValue({ data: null, error: null });
    await expect(fetchUsuarioPorEmail("outro.usuario@example.test")).resolves.toBeNull();
    rpcUnicaComEmail("outro.usuario@example.test");
  });

  it("RPC devolve usuário de outro e-mail: rejeita a resposta", async () => {
    mock.rpc.mockResolvedValue({ data: { ...LINHA, email: "outro.usuario@example.test" }, error: null });
    await expect(fetchUsuarioPorEmail("usuario.teste@example.test")).rejects.toThrow("Resposta invalida");
    expect(mock.from).not.toHaveBeenCalled();
  });

  it("resposta em formato inesperado (array/escalar): rejeita", async () => {
    mock.rpc.mockResolvedValueOnce({ data: [LINHA], error: null });
    await expect(fetchUsuarioPorEmail(LINHA.email)).rejects.toThrow("Resposta invalida");
    mock.rpc.mockResolvedValueOnce({ data: "x", error: null });
    await expect(fetchUsuarioPorEmail(LINHA.email)).rejects.toThrow("Resposta invalida");
    expect(mock.from).not.toHaveBeenCalled();
  });

  it.each(["%", "_", "%@%", "%admin%", "a_b@example.test"])(
    "curinga %s é enviado literalmente à RPC (igualdade), sem ilike/SELECT",
    async (entrada) => {
      mock.rpc.mockResolvedValue({ data: null, error: null });
      await expect(fetchUsuarioPorEmail(entrada)).resolves.toBeNull();
      rpcUnicaComEmail(entrada);
    },
  );

  it("e-mail legítimo com _ é resolvido quando a RPC confirma a identidade", async () => {
    const linha = { ...LINHA, email: "a_b@example.test" };
    mock.rpc.mockResolvedValue({ data: linha, error: null });
    await expect(fetchUsuarioPorEmail("a_b@example.test")).resolves.toMatchObject({ email: "a_b@example.test" });
    expect(mock.from).not.toHaveBeenCalled();
  });
});

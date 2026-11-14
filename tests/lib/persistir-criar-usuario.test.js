import { beforeEach, describe, expect, it, vi } from "vitest";

// ════════════════════════════════════════════════════════════
// R23-B6M1N-M1 — persistirUsuarioCampos e criarUsuarioNoBanco não têm mais
// fallback de UPDATE/INSERT direto em tab_usuarios. Se nenhuma operação
// autorizada no servidor (RPC admin, API, RPC JWT) confirmar a gravação, a
// chamada falha (fail-closed) com code 'SAVE_FAILED' em vez de escrever
// diretamente na tabela. Testes com mock do client: não provam a segurança
// do PostgreSQL (RLS/GRANT continuam sendo responsabilidade do banco).
// ════════════════════════════════════════════════════════════

const mock = vi.hoisted(() => ({ rpc: null, from: null, invoke: null, getSession: null }));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    rpc: (...args) => mock.rpc(...args),
    from: (...args) => mock.from(...args),
    auth: { getSession: (...args) => mock.getSession(...args) },
    functions: { invoke: (...args) => mock.invoke(...args) },
    channel: () => ({ on() { return this; }, subscribe() { return this; } }),
    removeChannel: () => {},
  }),
}));

const { persistirUsuarioCampos, criarUsuarioNoBanco } = await import("../../src/lib/supabase.js");

const USUARIO_DB = {
  id: 42,
  nome: "Usuario Teste",
  email: "usuario.teste@example.test",
  perfil: "Operador",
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
    throw new Error("INSERT/UPDATE direto proibido");
  });
  mock.invoke = vi.fn();
  // Sem sessão Auth: a chamada à API (passo 2) recebe "Sessão inválida" e o
  // catch de persistirUsuarioCampos deixa o fluxo cair para a RPC com JWT,
  // sem exercitar fetch/Edge Function nestes testes.
  mock.getSession = vi.fn(async () => ({ data: { session: null } }));
});

describe("persistirUsuarioCampos — sem fallback UPDATE direto", () => {
  it("sucesso via RPC admin (migration 090): retorna o usuário mapeado", async () => {
    mock.rpc.mockImplementation(async (nome) => {
      if (nome === "app_admin_salvar_usuario") return { data: { ok: true, usuario: USUARIO_DB }, error: null };
      throw new Error(`RPC inesperada: ${nome}`);
    });
    const u = await persistirUsuarioCampos(42, { name: "X" }, { email: "admin@x.test", password: "segredo" });
    expect(u).toMatchObject({ id: 42, email: USUARIO_DB.email, lojaId: 3 });
    expect(mock.rpc).toHaveBeenCalledWith(
      "app_admin_salvar_usuario",
      expect.objectContaining({ p_admin_email: "admin@x.test", p_admin_senha: "segredo", p_usuario_id: 42 }),
    );
    expect(mock.from).not.toHaveBeenCalled();
  });

  it("sucesso via RPC com JWT (migration 089) quando não há adminCreds", async () => {
    mock.rpc.mockImplementation(async (nome) => {
      if (nome === "app_salvar_usuario") return { data: { ok: true, usuario: USUARIO_DB }, error: null };
      throw new Error(`RPC inesperada: ${nome}`);
    });
    const u = await persistirUsuarioCampos(42, { name: "X" });
    expect(u).toMatchObject({ id: 42, email: USUARIO_DB.email });
    expect(mock.from).not.toHaveBeenCalled();
  });

  it("RPC admin retorna ok:false com code FORBIDDEN: propaga o erro com o code", async () => {
    mock.rpc.mockImplementation(async (nome) => {
      if (nome === "app_admin_salvar_usuario") {
        return { data: { ok: false, error: "Sem permissão administrativa.", code: "FORBIDDEN" }, error: null };
      }
      throw new Error(`RPC inesperada: ${nome}`);
    });
    await expect(
      persistirUsuarioCampos(42, {}, { email: "admin@x.test", password: "segredo" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(mock.from).not.toHaveBeenCalled();
  });

  it("RPC com JWT retorna erro AUTH_REQUIRED (postgrest): propaga code e status", async () => {
    mock.rpc.mockImplementation(async (nome) => {
      if (nome === "app_salvar_usuario") {
        return { data: null, error: { code: "AUTH_REQUIRED", message: "Faça login novamente.", status: 401 } };
      }
      throw new Error(`RPC inesperada: ${nome}`);
    });
    await expect(persistirUsuarioCampos(42, {})).rejects.toMatchObject({ code: "AUTH_REQUIRED", status: 401 });
  });

  it("RPC admin nega com HTTP 403: propaga status 403 sem cair para as próximas etapas", async () => {
    mock.rpc.mockImplementation(async (nome) => {
      if (nome === "app_admin_salvar_usuario") {
        return { data: null, error: { code: "42501", message: "permission denied", status: 403 } };
      }
      throw new Error(`RPC inesperada: ${nome}`);
    });
    await expect(
      persistirUsuarioCampos(42, {}, { email: "admin@x.test", password: "segredo" }),
    ).rejects.toMatchObject({ status: 403 });
    expect(mock.rpc).toHaveBeenCalledTimes(1);
  });

  it("RPC admin ausente (PGRST202): cai para a RPC com JWT em vez de gravar direto", async () => {
    mock.rpc.mockImplementation(async (nome) => {
      if (nome === "app_admin_salvar_usuario") {
        return { data: null, error: { code: "PGRST202", message: "Could not find the function app_admin_salvar_usuario" } };
      }
      if (nome === "app_salvar_usuario") return { data: { ok: true, usuario: USUARIO_DB }, error: null };
      throw new Error(`RPC inesperada: ${nome}`);
    });
    const u = await persistirUsuarioCampos(42, {}, { email: "admin@x.test", password: "segredo" });
    expect(u).toMatchObject({ id: 42 });
    expect(mock.rpc).toHaveBeenCalledTimes(2);
    expect(mock.from).not.toHaveBeenCalled();
  });

  it("falha de rede (exceção no client): propaga o erro original, sem gravar direto", async () => {
    mock.rpc.mockImplementation(async () => {
      throw new TypeError("Failed to fetch");
    });
    await expect(persistirUsuarioCampos(42, {})).rejects.toThrow("Failed to fetch");
    expect(mock.from).not.toHaveBeenCalled();
  });

  it("nenhuma operação autorizada disponível (todas as RPCs ausentes): falha fail-closed com SAVE_FAILED", async () => {
    mock.rpc.mockImplementation(async (nome) => ({
      data: null,
      error: { code: "PGRST202", message: `Could not find the function ${nome}` },
    }));
    await expect(persistirUsuarioCampos(42, {}, { email: "admin@x.test", password: "segredo" }))
      .rejects.toMatchObject({ code: "SAVE_FAILED" });
    expect(mock.from).not.toHaveBeenCalled();
  });

  it("ID de usuário inválido: rejeita antes de qualquer chamada ao servidor", async () => {
    await expect(persistirUsuarioCampos(null, {})).rejects.toThrow("ID do usuário inválido");
    expect(mock.rpc).not.toHaveBeenCalled();
    expect(mock.from).not.toHaveBeenCalled();
  });
});

describe("criarUsuarioNoBanco — sem fallback INSERT direto", () => {
  const NOVO = { name: "Novo Usuario", email: "novo@example.test", password: "segredo1" };

  it("sucesso via RPC admin (migration 090): retorna o usuário mapeado", async () => {
    mock.rpc.mockImplementation(async (nome) => {
      if (nome === "app_admin_criar_usuario") return { data: { ok: true, usuario: USUARIO_DB }, error: null };
      throw new Error(`RPC inesperada: ${nome}`);
    });
    const u = await criarUsuarioNoBanco(NOVO, { email: "admin@x.test", password: "segredo" });
    expect(u).toMatchObject({ id: 42 });
    expect(mock.from).not.toHaveBeenCalled();
  });

  it("sucesso via RPC pública (sem adminCreds)", async () => {
    mock.rpc.mockImplementation(async (nome) => {
      if (nome === "app_criar_usuario") return { data: { ok: true, usuario: USUARIO_DB }, error: null };
      throw new Error(`RPC inesperada: ${nome}`);
    });
    const u = await criarUsuarioNoBanco(NOVO);
    expect(u).toMatchObject({ id: 42 });
    expect(mock.from).not.toHaveBeenCalled();
  });

  it("RPC admin retorna ok:false com code DUPLICATE: propaga o erro", async () => {
    mock.rpc.mockImplementation(async (nome) => {
      if (nome === "app_admin_criar_usuario") {
        return { data: { ok: false, error: "E-mail já cadastrado.", code: "DUPLICATE" }, error: null };
      }
      throw new Error(`RPC inesperada: ${nome}`);
    });
    await expect(
      criarUsuarioNoBanco(NOVO, { email: "admin@x.test", password: "segredo" }),
    ).rejects.toMatchObject({ code: "DUPLICATE" });
  });

  it("RPC pública nega com HTTP 401: propaga status 401", async () => {
    mock.rpc.mockImplementation(async (nome) => {
      if (nome === "app_criar_usuario") {
        return { data: null, error: { code: "PGRST301", message: "JWT expired", status: 401 } };
      }
      throw new Error(`RPC inesperada: ${nome}`);
    });
    await expect(criarUsuarioNoBanco(NOVO)).rejects.toMatchObject({ status: 401 });
  });

  it("nenhuma RPC disponível (PGRST202 nas duas): falha fail-closed com SAVE_FAILED", async () => {
    mock.rpc.mockImplementation(async (nome) => ({
      data: null,
      error: { code: "PGRST202", message: `Could not find the function ${nome}` },
    }));
    await expect(criarUsuarioNoBanco(NOVO, { email: "admin@x.test", password: "segredo" }))
      .rejects.toMatchObject({ code: "SAVE_FAILED" });
    expect(mock.rpc).toHaveBeenCalledTimes(2);
    expect(mock.from).not.toHaveBeenCalled();
  });

  it("falha de rede na RPC pública: propaga o erro original", async () => {
    mock.rpc.mockImplementation(async () => {
      throw new TypeError("Failed to fetch");
    });
    await expect(criarUsuarioNoBanco(NOVO)).rejects.toThrow("Failed to fetch");
    expect(mock.from).not.toHaveBeenCalled();
  });

  it("senha curta: rejeita por validação de entrada, sem chamar o servidor", async () => {
    await expect(criarUsuarioNoBanco({ ...NOVO, password: "123" })).rejects.toMatchObject({ code: "INVALID_INPUT" });
    expect(mock.rpc).not.toHaveBeenCalled();
    expect(mock.from).not.toHaveBeenCalled();
  });
});

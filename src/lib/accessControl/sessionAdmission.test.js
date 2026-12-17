// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();

vi.mock("../supabase.js", () => ({
  supabase: {
    rpc: (...args) => rpc(...args),
  },
}));

const {
  admitirSessaoCanonica,
  ehBloqueioManutencao,
  encerrarSessaoAcesso,
  encerrarSessaoCanonica,
  heartbeatSessaoAcesso,
  iniciarSessaoAcesso,
} = await import("./api.js");

const TOKEN_DA_SESSAO = "11111111-1111-4111-8111-111111111111";

/** Resposta de RPC bem-sucedida do Supabase. */
const respostaOk = (data) => ({ data, error: null });
/** Resposta canônica do banco com `ok` e `code`. */
const canonica = (ok, code, extra = {}) => respostaOk({ ok, code, ...extra });
/** Nomes das RPCs chamadas, na ordem. */
const rpcsChamadas = () => rpc.mock.calls.map(([nome]) => nome);

beforeEach(() => {
  rpc.mockReset();
  sessionStorage.clear();
});

function abrirSessaoNoNavegador() {
  sessionStorage.setItem("pp_access_session_token", TOKEN_DA_SESSAO);
}

describe("admissão canônica — porta de entrada (login gate)", () => {
  it("com credenciais válidas e porta aberta, admite a sessão", async () => {
    rpc.mockResolvedValueOnce(canonica(true, "SESSION_ADMISSION_ALLOWED", { session_id: "s1" }));

    const resultado = await admitirSessaoCanonica({ surface: "ADMIN" });

    expect(resultado.ok).toBe(true);
    expect(resultado.code).toBe("SESSION_ADMISSION_ALLOWED");
    expect(rpc).toHaveBeenCalledWith(
      "app_canonical_session_start",
      expect.objectContaining({ p_surface: "ADMIN" }),
    );
  });

  it("com a porta fechada, recusa por manutenção e não toca na sessão legada", async () => {
    rpc.mockResolvedValueOnce(canonica(false, "MAINTENANCE_LOGIN_LOCKED"));

    await expect(iniciarSessaoAcesso()).rejects.toMatchObject({ code: "MAINTENANCE_LOGIN_LOCKED" });

    expect(rpcsChamadas()).toEqual(["app_canonical_session_start"]);
  });

  it("distingue bloqueio de manutenção de senha inválida", () => {
    expect(ehBloqueioManutencao("MAINTENANCE_LOGIN_LOCKED")).toBe(true);
    expect(ehBloqueioManutencao("INVALID_CREDENTIALS")).toBe(false);
    expect(ehBloqueioManutencao({ code: "SESSION_ADMISSION_ALLOWED" })).toBe(false);
  });
});

describe("heartbeat canônico — reaproveita o ciclo de vida existente", () => {
  it("bate o heartbeat canônico antes do legado, sem criar um segundo timer", async () => {
    abrirSessaoNoNavegador();
    rpc
      .mockResolvedValueOnce(canonica(true, "SESSION_ADMISSION_ALLOWED"))
      .mockResolvedValueOnce(respostaOk("active"));

    const resultado = await heartbeatSessaoAcesso();

    expect(resultado.alive).toBe(true);
    expect(rpcsChamadas()).toEqual(["app_canonical_session_heartbeat", "app_sessao_heartbeat"]);
  });

  it("com a porta fechada o heartbeat não conta como vivo e para na RPC canônica", async () => {
    abrirSessaoNoNavegador();
    rpc.mockResolvedValueOnce(canonica(false, "MAINTENANCE_LOGIN_LOCKED"));

    const resultado = await heartbeatSessaoAcesso();

    expect(resultado).toMatchObject({ status: "maintenance", alive: false, code: "MAINTENANCE_LOGIN_LOCKED" });
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});

describe("encerramento canônico no logout", () => {
  it("fecha primeiro a sessão canônica e depois a legada", async () => {
    abrirSessaoNoNavegador();
    rpc
      .mockResolvedValueOnce(canonica(true, "SESSION_CLOSED"))
      .mockResolvedValueOnce(respostaOk(true));

    await encerrarSessaoAcesso();

    expect(rpcsChamadas()).toEqual(["app_canonical_session_close", "app_sessao_encerrar"]);
  });

  it("se o fechamento canônico falhar, o logout legado ainda acontece", async () => {
    abrirSessaoNoNavegador();
    rpc.mockRejectedValueOnce(new Error("network")).mockResolvedValueOnce(respostaOk(true));

    expect(await encerrarSessaoAcesso()).toBe(true);
  });

  it("o fechamento envia só o id da instância, sem senha nem tokens JWT", async () => {
    abrirSessaoNoNavegador();
    rpc.mockResolvedValue(canonica(true, "SESSION_CLOSED"));

    await encerrarSessaoCanonica();

    const payload = rpc.mock.calls[0][1];
    expect(payload).toEqual({ p_client_instance_id: TOKEN_DA_SESSAO });
    expect(JSON.stringify(payload)).not.toMatch(/password|access_token|refresh_token|Authorization/i);
  });
});

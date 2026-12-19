// @vitest-environment jsdom
import { beforeEach as antesDeCada, describe as grupo, expect as esperar, it as caso, vi } from "vitest";

const rpcSimulada = vi.fn();

vi.mock("../supabase.js", () => ({
  supabase: {
    rpc: (...argumentos) => rpcSimulada(...argumentos),
  },
}));

const {
  admitirSessaoCanonica: admitirSessao,
  ehBloqueioManutencao: ehManutencao,
  encerrarSessaoAcesso: encerrarAcesso,
  encerrarSessaoCanonica: encerrarCanonica,
  heartbeatSessaoAcesso: pulsoDaSessao,
  iniciarSessaoAcesso: iniciarAcesso,
} = await import("./api.js");

const ID_DA_INSTANCIA = "11111111-1111-4111-8111-111111111111";

/** Retorno de RPC do Supabase sem erro. */
const retornoSemErro = (dados) => ({ data: dados, error: null });
/** Retorno canônico do banco: `ok` + `code` (+ extras). */
const retornoCanonico = (ok, code, extras = {}) => retornoSemErro({ ok, code, ...extras });
/** Nomes das RPCs invocadas, na ordem das chamadas. */
const nomesDasRpcs = () => rpcSimulada.mock.calls.map(([nome]) => nome);

antesDeCada(() => {
  rpcSimulada.mockReset();
  sessionStorage.clear();
});

function simularSessaoAberta() {
  sessionStorage.setItem("pp_access_session_token", ID_DA_INSTANCIA);
}

grupo("admissão canônica da sessão (porta de login)", () => {
  caso("credenciais válidas com a porta aberta resultam em sessão admitida", async () => {
    rpcSimulada.mockResolvedValueOnce(retornoCanonico(true, "SESSION_ADMISSION_ALLOWED", { session_id: "s1" }));

    const retorno = await admitirSessao({ surface: "ADMIN" });

    esperar(retorno.ok).toBe(true);
    esperar(retorno.code).toBe("SESSION_ADMISSION_ALLOWED");
    esperar(rpcSimulada).toHaveBeenCalledWith(
      "app_canonical_session_start",
      esperar.objectContaining({ p_surface: "ADMIN" }),
    );
  });

  caso("porta fechada: recusa por manutenção sem tocar na sessão legada", async () => {
    rpcSimulada.mockResolvedValueOnce(retornoCanonico(false, "MAINTENANCE_LOGIN_LOCKED"));

    await esperar(iniciarAcesso()).rejects.toMatchObject({ code: "MAINTENANCE_LOGIN_LOCKED" });

    esperar(nomesDasRpcs()).toEqual(["app_canonical_session_start"]);
  });

  caso("separa o bloqueio por manutenção de uma senha inválida", () => {
    esperar(ehManutencao("MAINTENANCE_LOGIN_LOCKED")).toBe(true);
    esperar(ehManutencao("INVALID_CREDENTIALS")).toBe(false);
    esperar(ehManutencao({ code: "SESSION_ADMISSION_ALLOWED" })).toBe(false);
  });
});

grupo("pulso canônico da sessão (reaproveita o ciclo já existente)", () => {
  caso("o pulso canônico vem antes do legado e não cria outro timer", async () => {
    simularSessaoAberta();
    rpcSimulada
      .mockResolvedValueOnce(retornoCanonico(true, "SESSION_ADMISSION_ALLOWED"))
      .mockResolvedValueOnce(retornoSemErro("active"));

    const retorno = await pulsoDaSessao();

    esperar(retorno.alive).toBe(true);
    esperar(nomesDasRpcs()).toEqual(["app_canonical_session_heartbeat", "app_sessao_heartbeat"]);
  });

  caso("porta fechada: o pulso não conta como vivo e termina na RPC canônica", async () => {
    simularSessaoAberta();
    rpcSimulada.mockResolvedValueOnce(retornoCanonico(false, "MAINTENANCE_LOGIN_LOCKED"));

    const retorno = await pulsoDaSessao();

    esperar(retorno).toMatchObject({ status: "maintenance", alive: false, code: "MAINTENANCE_LOGIN_LOCKED" });
    esperar(rpcSimulada).toHaveBeenCalledTimes(1);
  });
});

grupo("encerramento canônico ao sair", () => {
  caso("a sessão canônica fecha antes da legada", async () => {
    simularSessaoAberta();
    rpcSimulada
      .mockResolvedValueOnce(retornoCanonico(true, "SESSION_CLOSED"))
      .mockResolvedValueOnce(retornoSemErro(true));

    await encerrarAcesso();

    esperar(nomesDasRpcs()).toEqual(["app_canonical_session_close", "app_sessao_encerrar"]);
  });

  caso("mesmo que o fechamento canônico falhe, o logout legado acontece", async () => {
    simularSessaoAberta();
    rpcSimulada.mockRejectedValueOnce(new Error("network")).mockResolvedValueOnce(retornoSemErro(true));

    esperar(await encerrarAcesso()).toBe(true);
  });

  caso("o fechamento manda apenas o id da instância, sem senha nem tokens JWT", async () => {
    simularSessaoAberta();
    rpcSimulada.mockResolvedValue(retornoCanonico(true, "SESSION_CLOSED"));

    await encerrarCanonica();

    const parametros = rpcSimulada.mock.calls[0][1];
    esperar(parametros).toEqual({ p_client_instance_id: ID_DA_INSTANCIA });
    esperar(JSON.stringify(parametros)).not.toMatch(/password|access_token|refresh_token|Authorization/i);
  });
});

import { describe, expect, it, vi } from "vitest";

import handler from "../../api/maintenance.js";
import { ALWAYS_REQUIRED_READINESS_GATES, REQUIRED_READINESS_GATES } from "../../server/db-release-contract.js";
import * as maintenanceStore from "../../server/maintenance-store.js";
import {
  CHAVE_SERVICE_ROLE,
  LINHA_SUPER_ADMIN,
  LINHA_USUARIO_COMUM,
  cabecalhoBearer,
  chamadasCom,
  instalarFetch,
  invocar,
  prepararAmbienteSupabase,
  requisicao,
  respostaHttp,
  rotaPara,
  rotasOperador,
} from "./helpers/operacaoApi.js";

// GET /api/maintenance?scope=db-readiness: prontidão do banco para uma release.
// Somente leitura: nenhuma mutação de manutenção pode acontecer neste escopo.

const TOKEN_OPERADOR = "token-operador-teste";
const SHA_RELEASE = "c".repeat(40);

prepararAmbienteSupabase({ GITHUB_READ_TOKEN: undefined, GITHUB_RELEASE_TOKEN: undefined });

const ESTADO_NORMAL = {
  phase: "NORMAL",
  version: 3,
  epoch: 0,
  release_id: null,
  target_sha: null,
  login_gate: "OPEN",
  plan_kind: null,
  db_plan_id: null,
  fence_effective_at: null,
  quiet_since: null,
  quiescent_at: null,
  updated_at: "2026-09-18T19:00:00.000Z",
};

const PROVA_ZERO_LIMPA = {
  alive_session_count: 0,
  stale_session_count: 0,
  heartbeat_after_gate_close_count: 0,
  evaluated_at: "2026-09-18T19:00:00.000Z",
  maintenance_generation: 3,
};

// Em um GET de prontidão só leituras são aceitas; qualquer RPC de escrita derruba o teste.
function instalarMundo({
  sessaoValida = true,
  linhasUsuario = [LINHA_SUPER_ADMIN],
  estado = ESTADO_NORMAL,
  estadoOk = true,
  provaZero,
  statusSemProvaZero = 404,
  operacoes = [],
  operacoesOk = true,
} = {}) {
  const exigirLeitura = (opcoes) => expect(String(opcoes.method || "GET").toUpperCase()).toBe("GET");
  const proibirMutacao = (nome) => rotaPara(`/rest/v1/rpc/app_maintenance_orchestration_${nome}`, () => {
    throw new Error(`mutation ${nome} inesperada no GET db-readiness`);
  });
  return instalarFetch([
    ...rotasOperador({ sessaoValida, linhasUsuario }),
    rotaPara("/rest/v1/app_maintenance_state", (alvo, opcoes = {}) => {
      if (!estadoOk) return respostaHttp(500, { message: "segredo interno" });
      exigirLeitura(opcoes);
      return respostaHttp(200, [estado]);
    }),
    rotaPara("/rest/v1/rpc/app_canonical_session_zero_proof", () => (
      provaZero
        ? respostaHttp(200, provaZero)
        : respostaHttp(statusSemProvaZero, { code: "PGRST202", message: "function not found" })
    )),
    rotaPara("/rest/v1/app_maintenance_operations", (alvo, opcoes = {}) => {
      if (!operacoesOk) return respostaHttp(500, { message: "ops fail" });
      exigirLeitura(opcoes);
      return respostaHttp(200, operacoes);
    }),
    proibirMutacao("start"),
    proibirMutacao("notice"),
  ]);
}

const CABECALHOS_OPERADOR = cabecalhoBearer(TOKEN_OPERADOR);
const consultar = (opcoes = {}) => invocar(handler, requisicao({
  metodo: "GET",
  query: { scope: "db-readiness" },
  ...opcoes,
}));

describe("GET /api/maintenance?scope=db-readiness — HTTP", () => {
  it.each([
    { caso: "não autenticado", mundo: {}, cabecalhos: {}, status: 401 },
    { caso: "não Super Admin", mundo: { linhasUsuario: [LINHA_USUARIO_COMUM] }, cabecalhos: CABECALHOS_OPERADOR, status: 403 },
  ])("$caso → $status", async ({ mundo, cabecalhos, status }) => {
    instalarMundo(mundo);
    const res = await consultar({ cabecalhos });
    expect(res.statusCode).toBe(status);
  });

  it("Super Admin recebe o snapshot sanitizado e not-ready", async () => {
    instalarMundo({ provaZero: PROVA_ZERO_LIMPA });
    const res = await consultar({
      cabecalhos: CABECALHOS_OPERADOR,
      query: { scope: "db-readiness", releaseSha: SHA_RELEASE },
    });
    expect(res.statusCode).toBe(200);
    const corpo = res.json();
    expect(corpo).toMatchObject({ ok: true, action: "db-readiness", readiness: { ready: false } });

    const portoes = corpo.readiness.gates;
    expect(portoes).toHaveLength(REQUIRED_READINESS_GATES.length);
    expect(portoes.map((portao) => portao.key)).toEqual([...REQUIRED_READINESS_GATES]);
    for (const chave of ALWAYS_REQUIRED_READINESS_GATES) {
      expect(portoes.find((portao) => portao.key === chave)?.applicable).toBe(true);
    }

    for (const proibido of [CHAVE_SERVICE_ROLE, TOKEN_OPERADOR, "GITHUB_READ_TOKEN", "stack"]) {
      expect(res.corpo).not.toContain(proibido);
    }
    expect(res.corpo).not.toMatch(/Bearer /);
  });

  it("somente GET: PUT é 405 e POST não avalia a prontidão", async () => {
    instalarMundo();
    const put = await consultar({ metodo: "PUT", cabecalhos: CABECALHOS_OPERADOR });
    expect(put.statusCode).toBe(405);

    const post = await consultar({
      metodo: "POST",
      cabecalhos: CABECALHOS_OPERADOR,
      corpo: { action: "execute" },
    });
    expect(post.statusCode).toBe(400);
    expect(post.json().error).toBe("action_invalida");
    expect(post.corpo).not.toContain("readiness");
  });

  it("o GET não aciona nenhuma mutação de manutenção", async () => {
    const iniciar = vi.spyOn(maintenanceStore, "startMaintenanceOrchestration");
    const avisar = vi.spyOn(maintenanceStore, "noticeMaintenanceOrchestration");
    const falso = instalarMundo();
    await consultar({ cabecalhos: CABECALHOS_OPERADOR });
    expect(iniciar).not.toHaveBeenCalled();
    expect(avisar).not.toHaveBeenCalled();

    for (const metodo of ["PATCH", "PUT", "DELETE"]) {
      expect(chamadasCom(falso.mock.calls, "", metodo)).toHaveLength(0);
    }
    // O único POST permitido é a RPC de prova de sessão zero (somente leitura).
    for (const [url] of chamadasCom(falso.mock.calls, "", "POST")) {
      expect(String(url)).toContain("app_canonical_session_zero_proof");
    }
  });

  it("falha dos provedores ainda devolve uma resposta not-ready e segura", async () => {
    instalarMundo({ estadoOk: false, operacoesOk: false, statusSemProvaZero: 500 });
    const res = await consultar({ cabecalhos: CABECALHOS_OPERADOR });
    expect(res.statusCode).toBe(200);
    const corpo = res.json();
    expect(corpo.ok).toBe(true);
    expect(corpo.readiness.ready).toBe(false);
    expect(corpo.readiness.overallStatus).not.toBe("READY");
    expect(res.corpo).not.toContain("segredo interno");
    expect(res.corpo).not.toContain(CHAVE_SERVICE_ROLE);
  });
});

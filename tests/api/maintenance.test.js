import { describe, expect, it, vi } from "vitest";

import handler from "../../api/maintenance.js";
import {
  CHAVE_SERVICE_ROLE,
  ID_OPERADOR,
  LINHA_SUPER_ADMIN,
  LINHA_USUARIO_COMUM,
  SHA,
  URL_SUPABASE_HML,
  cabecalhoBearer,
  chamadasCom,
  criarRegistroRelease,
  instalarFetch,
  invocar,
  prepararAmbienteSupabase,
  requisicao,
  respostaHttp,
  respostaVazia,
  rotaPara,
  rotasOperador,
} from "./helpers/operacaoApi.js";

// /api/maintenance: leitura pública (vw_app_maintenance_public) e, autenticada,
// leitura administrativa + POST start/notice. Nenhum teste chama o Supabase real:
// o fetch é sempre falso e o GET nunca muta estado.

prepararAmbienteSupabase();

const ID_RELEASE = "11111111-1111-4111-8111-111111111111";
const SHA_ALVO = "b".repeat(40);
const ERRO_INDISPONIVEL = { ok: false, error: "MAINTENANCE_STATE_UNAVAILABLE" };
const ERRO_INTEGRIDADE = { ok: false, error: "MAINTENANCE_STATE_INTEGRITY_ERROR" };

// Linha da view pública (as 7 colunas que o handler pode expor).
const LINHA_PUBLICA = {
  phase: "NORMAL",
  epoch: 0,
  fence_effective_at: null,
  notice_started_at: null,
  scheduled_for: null,
  message_public: null,
  updated_at: "2026-09-11T10:00:00.000Z",
};

// Linha da tabela administrativa (app_maintenance_state).
const LINHA_ADMIN = {
  ...Object.fromEntries([
    "release_id", "target_sha", "reason", "notice_started_at", "scheduled_for", "fence_effective_at",
    "drain_started_at", "quiet_since", "quiescent_at", "release_started_at", "smoke_started_at",
    "recovering_at", "completed_at", "aborted_at", "timeout_at", "result_code", "message_public",
    "updated_by_email",
  ].map((coluna) => [coluna, null])),
  phase: "NORMAL",
  version: 3,
  epoch: 0,
  updated_at: "2026-09-11T10:00:00.000Z",
  created_at: "2026-09-01T10:00:00.000Z",
};

const leituraPublica = (opcoes = {}) => invocar(handler, requisicao({ metodo: "GET", ...opcoes }));

// Fetch que devolve sempre a mesma resposta, qualquer que seja a URL.
const instalarRespostaUnica = (responde) => instalarFetch([{ quando: () => true, responde }]);
const instalarLinhasPublicas = (linhas) => instalarRespostaUnica(() => respostaHttp(200, linhas));

describe("GET /api/maintenance — contrato de sucesso", () => {
  it("NORMAL com uma linha válida → 200, sem cache", async () => {
    instalarLinhasPublicas([LINHA_PUBLICA]);
    const res = await leituraPublica();
    expect(res.statusCode).toBe(200);
    const corpo = res.json();
    expect(corpo.ok).toBe(true);
    expect(corpo.state).toMatchObject({ phase: "NORMAL", epoch: 0 });
    expect(typeof corpo.generatedAt).toBe("string");
    expect(res.cabecalhos["Cache-Control"]).toBe("no-store");
  });

  it("funciona sem cabeçalho Authorization", async () => {
    instalarLinhasPublicas([LINHA_PUBLICA]);
    const res = await leituraPublica({ cabecalhos: {} });
    expect(res.statusCode).toBe(200);
    expect(res.json().ok).toBe(true);
  });

  it("o payload tem somente os campos públicos esperados", async () => {
    instalarLinhasPublicas([LINHA_PUBLICA]);
    const corpo = (await leituraPublica()).json();
    expect(Object.keys(corpo).sort()).toEqual(["generatedAt", "ok", "state"]);
    expect(Object.keys(corpo.state).sort()).toEqual([
      "epoch", "fenceEffectiveAt", "messagePublic", "noticeStartedAt", "phase", "scheduledFor", "updatedAt",
    ]);
  });

  it("campos sensíveis extras vindos do backend NÃO aparecem na resposta", async () => {
    instalarLinhasPublicas([{
      ...LINHA_PUBLICA,
      reason: "manutenção planejada",
      release_id: ID_RELEASE,
      target_sha: SHA.main,
      message_operator: "segredo interno",
      created_by_email: "admin@restaurante.com",
      version: 3,
    }]);
    const serializado = JSON.stringify((await leituraPublica()).json());
    for (const proibido of ["reason", "release_id", "target_sha", "message_operator", "created_by_email", "version"]) {
      expect(serializado).not.toContain(proibido);
    }
  });

  it("faz uma única consulta GET, só à view pública e só com as 7 colunas públicas", async () => {
    const falso = instalarLinhasPublicas([LINHA_PUBLICA]);
    await leituraPublica();
    expect(falso).toHaveBeenCalledTimes(1);
    const [url, opcoes] = falso.mock.calls[0];
    expect(String(url)).toContain("/rest/v1/vw_app_maintenance_public");
    expect(String(url)).not.toContain("app_maintenance_state");
    expect(new URL(String(url)).searchParams.get("select").split(",").sort()).toEqual([
      "epoch", "fence_effective_at", "message_public", "notice_started_at", "phase", "scheduled_for", "updated_at",
    ]);
    expect(opcoes.method).toBe("GET");
  });
});

describe("OPTIONS e métodos não permitidos", () => {
  it.each([
    { caso: "OPTIONS", metodo: "OPTIONS", status: 204, permite: true },
    { caso: "POST sem Authorization (fail-closed sem token)", metodo: "POST", corpo: { action: "start" }, status: 401 },
    { caso: "DELETE", metodo: "DELETE", status: 405, permite: true },
  ])("$caso → $status, sem nenhum fetch", async ({ metodo, corpo, status, permite }) => {
    const falso = instalarLinhasPublicas([LINHA_PUBLICA]);
    const res = await invocar(handler, requisicao({ metodo, corpo }));
    expect(res.statusCode).toBe(status);
    if (permite) expect(res.cabecalhos.Allow).toBe("GET, POST, OPTIONS");
    expect(falso).not.toHaveBeenCalled();
  });
});

describe("Falhas de configuração e comunicação → 503 sanitizado", () => {
  it("configuração do Supabase ausente → 503 sem fetch", async () => {
    delete process.env.SUPABASE_URL;
    const falso = instalarLinhasPublicas([LINHA_PUBLICA]);
    const res = await leituraPublica();
    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual(ERRO_INDISPONIVEL);
    expect(falso).not.toHaveBeenCalled();
  });

  it.each([
    {
      caso: "falha HTTP do backend",
      responde: () => respostaHttp(500, { message: "internal error", hint: "x", details: "y" }),
    },
    {
      caso: "falha de rede",
      responde: () => {
        throw new Error("ECONNRESET algum detalhe de rede sensível");
      },
    },
  ])("$caso → 503 sanitizado", async ({ responde }) => {
    instalarRespostaUnica(responde);
    const res = await leituraPublica();
    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual(ERRO_INDISPONIVEL);
  });
});

// Cada linha vira um caso: a view devolve algo fora do contrato e o handler recusa.
const SEM_UPDATED_AT = (() => {
  const { updated_at: _removida, ...resto } = LINHA_PUBLICA;
  return resto;
})();
const CASOS_INTEGRIDADE = [
  { caso: "nenhuma linha", linhas: [] },
  { caso: "mais de uma linha", linhas: [LINHA_PUBLICA, { ...LINHA_PUBLICA, epoch: 1 }] },
  { caso: "phase desconhecida", linhas: [{ ...LINHA_PUBLICA, phase: "UNKNOWN_PHASE" }] },
  ...[-1, 1.5, "0", null].map((epoch) => ({
    caso: `epoch inválido (${JSON.stringify(epoch)})`,
    linhas: [{ ...LINHA_PUBLICA, epoch }],
  })),
  { caso: "updated_at ausente", linhas: [SEM_UPDATED_AT] },
  ...[null, "", "not-a-date"].map((valor) => ({
    caso: `updated_at inválido (${JSON.stringify(valor)})`,
    linhas: [{ ...LINHA_PUBLICA, updated_at: valor }],
  })),
  ...["fence_effective_at", "notice_started_at", "scheduled_for"].map((campo) => ({
    caso: `${campo} com data inválida`,
    linhas: [{ ...LINHA_PUBLICA, [campo]: "not-a-date" }],
  })),
  { caso: "message_public com tipo inválido", linhas: [{ ...LINHA_PUBLICA, message_public: 12345 }] },
];

describe("Integridade do singleton e validação de phase → 503 sanitizado", () => {
  it.each(CASOS_INTEGRIDADE)("$caso → erro de integridade", async ({ linhas }) => {
    instalarLinhasPublicas(linhas);
    const res = await leituraPublica();
    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual(ERRO_INTEGRIDADE);
  });

  it("a resposta de erro não traz segredo nem detalhe cru do backend", async () => {
    instalarRespostaUnica(() => respostaHttp(500, {
      message: "PostgREST failure",
      hint: "check RLS",
      details: "internal",
      code: "42501",
    }));
    const res = await leituraPublica();
    expect(Object.keys(res.json()).sort()).toEqual(["error", "ok"]);
    for (const proibido of [CHAVE_SERVICE_ROLE, URL_SUPABASE_HML, "PostgREST failure", "hint", "details", "42501"]) {
      expect(res.corpo).not.toContain(proibido);
    }
  });
});

// ───────────── escopo administrativo e POST (start/notice) ─────────────

const OPERADOR = cabecalhoBearer("token-operador-teste");
const MENSAGEM = "Manutenção às 22h";
const IMPOSTOR = { actorUserId: "99999999-9999-4999-8999-999999999999", actorEmail: "invasor@teste.com" };

const rpcSucesso = () => respostaVazia(204);
// Erro de RPC do banco; `hint` e `message` são "segredos" que nunca podem sair do handler.
const rpcErro = (status, detalhe) => respostaHttp(status, {
  code: "P0001", details: detalhe, hint: "segredo interno", message: "erro interno do banco",
});

const releaseNoRegistro = (status = "REQUESTED") => criarRegistroRelease({
  semente: [{ id: ID_RELEASE, target_sha: SHA_ALVO, status }],
  criaLinhas: false,
});

function instalarMundo({
  sessaoValida = true,
  linhasUsuario = [LINHA_SUPER_ADMIN],
  registro = criarRegistroRelease({ criaLinhas: false }),
  rpc = {},
} = {}) {
  const rotaRpc = (nome) => rotaPara(`/rest/v1/rpc/app_maintenance_orchestration_${nome}`, (alvo, opcoes) => {
    if (!rpc[nome]) throw new Error(`rpc ${nome} inesperado no teste`);
    return rpc[nome](JSON.parse(opcoes.body || "{}"));
  });
  return instalarFetch([
    ...rotasOperador({ sessaoValida, linhasUsuario }),
    rotaPara("/rest/v1/vw_app_maintenance_public", () => respostaHttp(200, [LINHA_PUBLICA])),
    rotaPara("/rest/v1/app_maintenance_state", () => respostaHttp(200, [LINHA_ADMIN])),
    rotaPara("/rest/v1/app_release_runs", (alvo, opcoes) => registro.tratar(alvo, opcoes)),
    rotaRpc("start"),
    rotaRpc("notice"),
  ]);
}

const leituraAdmin = (opcoes = {}) => leituraPublica({ query: { scope: "admin" }, ...opcoes });
const enviar = (corpo, cabecalhos = OPERADOR) => invocar(handler, requisicao({ cabecalhos, corpo }));
const iniciar = (extra) => enviar({ action: "start", releaseId: ID_RELEASE, ...extra });
const avisar = (extra) => enviar({ action: "notice", expectedVersion: 3, messagePublic: MENSAGEM, ...extra });
const chamouRpc = (falso, nome) => chamadasCom(falso.mock.calls, `rpc/app_maintenance_orchestration_${nome}`).length > 0;

describe("GET /api/maintenance?scope=admin — autenticação e autorização", () => {
  it.each([
    { caso: "sem token", mundo: {}, cabecalhos: {}, status: 401 },
    { caso: "token inválido", mundo: { sessaoValida: false }, cabecalhos: OPERADOR, status: 401 },
    { caso: "usuário válido sem super admin", mundo: { linhasUsuario: [LINHA_USUARIO_COMUM] }, cabecalhos: OPERADOR, status: 403 },
  ])("$caso → $status", async ({ mundo, cabecalhos, status }) => {
    instalarMundo(mundo);
    const res = await leituraAdmin({ cabecalhos });
    expect(res.statusCode).toBe(status);
  });

  it("super admin → 200 com o estado administrativo completo", async () => {
    instalarMundo();
    const res = await leituraAdmin({ cabecalhos: OPERADOR });
    expect(res.statusCode).toBe(200);
    const corpo = res.json();
    expect(corpo.ok).toBe(true);
    expect(corpo.state).toEqual(expect.objectContaining({
      phase: "NORMAL",
      version: 3,
      epoch: 0,
      releaseId: null,
      targetSha: null,
      noticeStartedAt: null,
      scheduledFor: null,
      messagePublic: null,
      fenceEffectiveAt: null,
      updatedAt: "2026-09-11T10:00:00.000Z",
    }));
  });

  it("estado vinculado a uma release expõe releaseId e targetSha no GET admin", async () => {
    instalarFetch([
      ...rotasOperador({ linhasUsuario: [LINHA_SUPER_ADMIN] }),
      rotaPara("/rest/v1/app_maintenance_state", () => respostaHttp(200, [
        { ...LINHA_ADMIN, release_id: ID_RELEASE, target_sha: SHA_ALVO },
      ])),
    ]);
    const res = await leituraAdmin({ cabecalhos: OPERADOR });
    expect(res.statusCode).toBe(200);
    expect(res.json().state).toMatchObject({ releaseId: ID_RELEASE, targetSha: SHA_ALVO });
  });

  it("o e-mail admin@restaurante.com não tem atalho: o perfil é sempre conferido em tab_usuarios", async () => {
    const falso = instalarFetch([
      ...rotasOperador({ email: "admin@restaurante.com", linhasUsuario: [LINHA_SUPER_ADMIN] }),
      rotaPara("/rest/v1/app_maintenance_state", () => respostaHttp(200, [LINHA_ADMIN])),
    ]);
    await leituraAdmin({ cabecalhos: OPERADOR });
    expect(chamadasCom(falso.mock.calls, "/rest/v1/tab_usuarios")).not.toHaveLength(0);
  });
});

describe("GET público continua preservado e isolado do administrativo", () => {
  it.each([
    { caso: "sem scope", query: {} },
    { caso: "com scope desconhecido (fail-safe)", query: { scope: "outraCoisa" } },
  ])("GET $caso é público: sem auth e sem version", async ({ query }) => {
    instalarMundo();
    const res = await leituraPublica({ query });
    expect(res.statusCode).toBe(200);
    expect(res.json().state.version).toBeUndefined();
  });

  it("a resposta pública nunca inclui version, releaseId nem targetSha", async () => {
    instalarMundo();
    const res = await leituraPublica();
    for (const proibido of ["version", "releaseId", "targetSha"]) expect(res.corpo).not.toContain(proibido);
  });
});

// Autenticação/autorização valem igual para as duas ações do POST.
const AUTENTICACAO_DO_POST = [
  { caso: "start", corpo: { action: "start", releaseId: ID_RELEASE } },
  { caso: "notice", corpo: { action: "notice", expectedVersion: 3, messagePublic: MENSAGEM } },
];

describe("POST /api/maintenance — autenticação e autorização", () => {
  it.each(AUTENTICACAO_DO_POST)("$caso sem token → 401, sem RPC", async ({ caso, corpo }) => {
    const falso = instalarMundo();
    const res = await enviar(corpo, {});
    expect(res.statusCode).toBe(401);
    expect(chamouRpc(falso, caso)).toBe(false);
  });

  it.each(AUTENTICACAO_DO_POST)("$caso sem super admin → 403, sem RPC", async ({ caso, corpo }) => {
    const falso = instalarMundo({ linhasUsuario: [LINHA_USUARIO_COMUM] });
    const res = await enviar(corpo);
    expect(res.statusCode).toBe(403);
    expect(chamouRpc(falso, caso)).toBe(false);
  });
});

describe("POST /api/maintenance action=start", () => {
  it("releaseId inválido → 400, sem chamar a RPC", async () => {
    const falso = instalarMundo();
    const res = await iniciar({ releaseId: "nao-e-um-uuid" });
    expect(res.statusCode).toBe(400);
    expect(chamouRpc(falso, "start")).toBe(false);
  });

  it("release inexistente → 404 NOT_FOUND", async () => {
    instalarMundo({ registro: criarRegistroRelease({ criaLinhas: false }) });
    const res = await iniciar();
    expect(res.statusCode).toBe(404);
    expect(res.json().error).toBe("NOT_FOUND");
  });

  it("release existente mas não ativa → 404 NOT_FOUND, sem chamar a RPC", async () => {
    const falso = instalarMundo({ registro: releaseNoRegistro("SUCCEEDED") });
    const res = await iniciar();
    expect(res.statusCode).toBe(404);
    expect(res.json().error).toBe("NOT_FOUND");
    expect(chamouRpc(falso, "start")).toBe(false);
  });

  it("sucesso → 200; o target_sha vem sempre da release real, nunca do body do cliente", async () => {
    const rpc = vi.fn(() => rpcSucesso());
    instalarMundo({ registro: releaseNoRegistro(), rpc: { start: rpc } });
    const res = await iniciar({ reason: "manutenção planejada", targetSha: "sha-forjado-pelo-client-tentando-bypass" });
    expect(res.statusCode).toBe(200);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc.mock.calls[0][0]).toMatchObject({ p_release_id: ID_RELEASE, p_target_sha: SHA_ALVO });
  });

  it("o ator vem sempre da sessão autenticada, nunca do body", async () => {
    const rpc = vi.fn(() => rpcSucesso());
    instalarMundo({ registro: releaseNoRegistro(), rpc: { start: rpc } });
    const res = await iniciar(IMPOSTOR);
    expect(res.statusCode).toBe(200);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc.mock.calls[0][0]).toMatchObject({ p_actor_email: "super@teste.com", p_actor_user_id: ID_OPERADOR });
  });

  it.each(["TARGET_MISMATCH", "STATE_CONFLICT", "ACTIVE_RELEASE_CONFLICT"])(
    "RPC com %s → 409 e nenhum texto cru do banco na resposta",
    async (detalhe) => {
      instalarMundo({ registro: releaseNoRegistro(), rpc: { start: () => rpcErro(400, detalhe) } });
      const res = await iniciar();
      expect(res.statusCode).toBe(409);
      expect(res.json().error).toBe(detalhe);
      expect(res.corpo).not.toContain("segredo interno");
      expect(res.corpo).not.toContain("erro interno do banco");
    },
  );
});

describe("POST /api/maintenance action=notice", () => {
  it.each([
    { caso: "expectedVersion ausente", corpo: { expectedVersion: undefined } },
    { caso: "messagePublic ausente", corpo: { messagePublic: undefined } },
    { caso: "scheduledFor inválido", corpo: { scheduledFor: "nao-e-uma-data" } },
  ])("$caso → 400, sem chamar a RPC", async ({ corpo }) => {
    const falso = instalarMundo();
    const res = await avisar(corpo);
    expect(res.statusCode).toBe(400);
    expect(chamouRpc(falso, "notice")).toBe(false);
  });

  it("sucesso → 200 e a RPC recebe os campos enviados", async () => {
    const rpc = vi.fn(() => rpcSucesso());
    instalarMundo({ rpc: { notice: rpc } });
    const res = await avisar({ reason: "janela programada", scheduledFor: "2026-09-20T22:00:00.000Z" });
    expect(res.statusCode).toBe(200);
    expect(rpc).toHaveBeenCalledTimes(1);
    const [carga] = rpc.mock.calls[0];
    expect(carga).toMatchObject({
      p_expected_version: 3,
      p_message_public: MENSAGEM,
      p_reason: "janela programada",
    });
    expect(typeof carga.p_scheduled_for).toBe("string");
  });

  it("scheduledFor ausente → a RPC recebe null (não é obrigatório)", async () => {
    const rpc = vi.fn(() => rpcSucesso());
    instalarMundo({ rpc: { notice: rpc } });
    const res = await avisar();
    expect(res.statusCode).toBe(200);
    expect(rpc.mock.calls[0][0].p_scheduled_for).toBeNull();
  });

  it("o ator vem sempre da sessão autenticada, nunca do body", async () => {
    const rpc = vi.fn(() => rpcSucesso());
    instalarMundo({ rpc: { notice: rpc } });
    const res = await avisar(IMPOSTOR);
    expect(res.statusCode).toBe(200);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc.mock.calls[0][0]).toMatchObject({ p_actor_email: "super@teste.com", p_actor_user_id: ID_OPERADOR });
  });

  it.each(["STATE_CONFLICT", "VERSION_CONFLICT"])("RPC com %s → 409", async (detalhe) => {
    instalarMundo({ rpc: { notice: () => rpcErro(400, detalhe) } });
    const res = await avisar({ messagePublic: "x" });
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toBe(detalhe);
  });
});

describe("POST /api/maintenance — action e body inválidos", () => {
  it.each([
    { caso: "action desconhecida", corpo: { action: "fence" } },
    { caso: "body que não é JSON válido", corpo: "{not-json" },
  ])("$caso → 400", async ({ corpo }) => {
    instalarMundo();
    const res = await enviar(corpo);
    expect(res.statusCode).toBe(400);
  });
});

describe("Segurança — service_role e superfície de resposta", () => {
  it("a service_role nunca aparece em nenhuma resposta (GET público, GET admin e POST)", async () => {
    instalarMundo({ registro: releaseNoRegistro(), rpc: { start: rpcSucesso, notice: rpcSucesso } });
    const respostas = [
      await leituraPublica(),
      await leituraAdmin({ cabecalhos: OPERADOR }),
      await iniciar(),
    ];
    for (const res of respostas) expect(res.corpo).not.toContain(CHAVE_SERVICE_ROLE);
  });

  it("requisições GET nunca fazem mutation (o fetch de saída é sempre GET)", async () => {
    const falso = instalarMundo();
    await leituraAdmin({ cabecalhos: OPERADOR });
    expect(falso.mock.calls.length).toBeGreaterThan(0);
    for (const [, opcoes] of falso.mock.calls) {
      expect(String(opcoes?.method || "GET").toUpperCase()).toBe("GET");
    }
  });
});

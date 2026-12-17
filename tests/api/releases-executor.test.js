import { describe, expect, it, vi } from "vitest";

import handler from "../../api/releases-executor.js";
import { claimReleaseForValidation, findDueScheduledRelease } from "../../server/release-store.js";
import {
  SHA,
  cabecalhoBearer,
  chamadasCom,
  compareDivergente,
  criarRegistroEventos,
  criarRegistroRelease,
  exigirSemSegredos,
  githubPronto,
  instalarFetch,
  invocar,
  posicaoDaChamada,
  prepararAmbienteSupabase,
  requisicao,
  respostaHttp,
  rotaPara,
} from "./helpers/operacaoApi.js";

// /api/releases-executor: claim atômico e dispatch idempotente de releases agendadas.
// Nenhuma chamada real a GitHub/Supabase (fetch sempre falso). A autenticação é um
// Bearer RELEASE_EXECUTOR_SECRET, independente de usuário, e nada vem do request.

const TOKEN_LEITURA = "github-read-token-secreto-teste";
const TOKEN_RELEASE = "github-release-token-secreto-teste";
const SEGREDO_EXECUTOR = "release-executor-secret-de-teste-com-mais-de-32-bytes";
const SEGREDO_CURTO = "muito-curto";
const SEGREDOS = [TOKEN_LEITURA, TOKEN_RELEASE, SEGREDO_EXECUTOR];

prepararAmbienteSupabase({
  GITHUB_READ_TOKEN: TOKEN_LEITURA,
  GITHUB_RELEASE_TOKEN: TOKEN_RELEASE,
  RELEASE_EXECUTOR_SECRET: SEGREDO_EXECUTOR,
});

const CAMPOS_FILTRO_EXECUTOR = ["id", "mode", "status", "scheduled_at", "updated_at"];
const registroExecutor = (opcoes = {}) => criarRegistroRelease({
  camposFiltro: CAMPOS_FILTRO_EXECUTOR,
  criaLinhas: false,
  ...opcoes,
});

// Instala o fetch falso do executor: timeline, registro de releases e GitHub.
function instalarMundo({ github, registro = registroExecutor(), eventos = criarRegistroEventos(), extras = [] } = {}) {
  const falso = instalarFetch([
    ...extras,
    rotaPara("/rest/v1/app_release_events", (alvo, opcoes) => eventos.tratar(alvo, opcoes)),
    rotaPara("/rest/v1/app_release_runs", (alvo, opcoes) => registro.tratar(alvo, opcoes)),
    rotaPara("api.github.com", (alvo, opcoes) => {
      if (typeof github !== "function") throw new Error(`github fetch inesperado no teste: ${alvo}`);
      return github(alvo, opcoes);
    }),
  ]);
  falso.registro = registro;
  falso.eventos = eventos;
  return falso;
}

const agoraMenos = (ms) => new Date(Date.now() - ms).toISOString();
const agoraMais = (ms) => new Date(Date.now() + ms).toISOString();

function linhaAgendada({ id, status = "SCHEDULED", agendadaPara, atualizadaEm }) {
  return {
    id,
    mode: "scheduled",
    status,
    base_sha: SHA.main,
    target_sha: SHA.hml,
    scheduled_at: agendadaPara,
    created_at: "2026-09-01T00:00:00.000Z",
    updated_at: atualizadaEm,
  };
}

// Release agendada que já venceu e foi tocada pela última vez há 3 minutos.
const vencida = (id, extras = {}) => linhaAgendada({
  id, agendadaPara: agoraMenos(120_000), atualizadaEm: agoraMenos(180_000), ...extras,
});

const respostaDoExecutor = (segredo = SEGREDO_EXECUTOR) => invocar(handler, requisicao({
  cabecalhos: segredo ? cabecalhoBearer(segredo) : {},
}));

const patchesRegistro = (falso) => chamadasCom(falso.mock.calls, "/rest/v1/app_release_runs", "PATCH");
const chamadasGithub = (falso) => chamadasCom(falso.mock.calls, "api.github.com");
const disparos = (falso) => chamadasCom(chamadasGithub(falso), "/dispatches");

describe("releases-executor — método", () => {
  it("GET → 405 com Allow adequado, sem consultar registry/GitHub", async () => {
    const falso = instalarMundo({ github: githubPronto() });
    const res = await invocar(handler, requisicao({ metodo: "GET" }));
    expect(res.statusCode).toBe(405);
    expect(res.cabecalhos.Allow).toBe("POST");
    expect(res.json().error).toBe("method_not_allowed");
    expect(falso).not.toHaveBeenCalled();
  });
});

describe("releases-executor — autenticação independente de usuário", () => {
  it.each([
    {
      caso: "RELEASE_EXECUTOR_SECRET ausente",
      preparar: () => { delete process.env.RELEASE_EXECUTOR_SECRET; },
      segredo: SEGREDO_EXECUTOR,
      status: 503,
      erro: "EXECUTOR_CONFIG_UNAVAILABLE",
    },
    {
      caso: "RELEASE_EXECUTOR_SECRET com menos de 32 bytes",
      preparar: () => { process.env.RELEASE_EXECUTOR_SECRET = SEGREDO_CURTO; },
      segredo: SEGREDO_CURTO,
      status: 503,
      erro: "EXECUTOR_CONFIG_UNAVAILABLE",
    },
    {
      caso: "Bearer ausente",
      preparar: () => {},
      segredo: null,
      status: 401,
      erro: "EXECUTOR_UNAUTHORIZED",
    },
    {
      caso: "Bearer que não bate com o secret",
      preparar: () => {},
      segredo: "secret-errado-mas-com-32-bytes-ok",
      status: 401,
      erro: "EXECUTOR_UNAUTHORIZED",
    },
  ])("$caso → $status $erro, sem registry/GitHub", async ({ preparar, segredo, status, erro }) => {
    preparar();
    const falso = instalarMundo({ github: githubPronto() });
    const res = await respostaDoExecutor(segredo);
    expect(res.statusCode).toBe(status);
    expect(res.json().error).toBe(erro);
    expect(falso).not.toHaveBeenCalled();
  });
});

describe("releases-executor — sem candidato", () => {
  it("registry vazio → NO_DUE_RELEASE", async () => {
    instalarMundo();
    const res = await respostaDoExecutor();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true, result: "NO_DUE_RELEASE" });
  });

  it("release SCHEDULED no futuro → NO_DUE_RELEASE, nenhum claim/GitHub", async () => {
    const registro = registroExecutor({
      semente: [linhaAgendada({
        id: "11111111-1111-4111-8111-111111111111",
        agendadaPara: agoraMais(300_000),
        atualizadaEm: agoraMenos(120_000),
      })],
    });
    const falso = instalarMundo({ registro, github: githubPronto() });
    const res = await respostaDoExecutor();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true, result: "NO_DUE_RELEASE" });
    expect(patchesRegistro(falso)).toHaveLength(0);
    expect(chamadasGithub(falso)).toHaveLength(0);
  });
});

describe("releases-executor — claim atômico", () => {
  const id = "22222222-2222-4222-8222-222222222222";

  it("release SCHEDULED vencida → claim muda para VALIDATING antes de qualquer dispatch", async () => {
    const falso = instalarMundo({
      registro: registroExecutor({ semente: [vencida(id)] }),
      github: githubPronto(),
    });
    const res = await respostaDoExecutor();
    expect(res.statusCode).toBe(200);
    const patches = patchesRegistro(falso);
    expect(patches.length).toBeGreaterThanOrEqual(1);
    expect(JSON.parse(patches[0][1].body).status).toBe("VALIDATING");
    // O claim (PATCH -> VALIDATING) precisa vir ANTES do primeiro dispatch no GitHub.
    const posicaoClaim = falso.mock.calls.findIndex(([, opcoes]) => (
      opcoes?.method === "PATCH" && JSON.parse(opcoes.body).status === "VALIDATING"
    ));
    const posicaoDispatch = posicaoDaChamada(falso, "/dispatches");
    expect(posicaoClaim).toBeGreaterThan(-1);
    expect(posicaoDispatch).toBeGreaterThan(posicaoClaim);
  });

  it("dois executores concorrentes sobre o mesmo snapshot → só 1 claim vence", async () => {
    instalarMundo({
      registro: registroExecutor({ semente: [vencida(id)] }),
      github: githubPronto(),
    });
    const { row: instantaneo } = await findDueScheduledRelease(new Date().toISOString());

    const disputas = [
      await claimReleaseForValidation(instantaneo),
      await claimReleaseForValidation(instantaneo),
    ];

    expect(disputas.filter((claim) => claim.ok)).toHaveLength(1);
    expect(disputas.filter((claim) => !claim.ok && claim.claimLost)).toHaveLength(1);
  });

  it("claim perdido → zero chamadas GitHub, resultado CLAIM_LOST", async () => {
    const falso = instalarMundo({
      registro: registroExecutor({
        semente: [vencida(id)],
        interceptaPatch: () => respostaHttp(200, []),
      }),
      github: githubPronto(),
    });
    const res = await respostaDoExecutor();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true, result: "CLAIM_LOST" });
    expect(chamadasGithub(falso)).toHaveLength(0);
  });
});

describe("releases-executor — resultados do dispatch", () => {
  const id = "33333333-3333-4333-8333-333333333333";
  const semente = () => [vencida(id)];

  it("sucesso → DISPATCHED, persiste o registro e não vaza segredo", async () => {
    const falso = instalarMundo({ registro: registroExecutor({ semente: semente() }), github: githubPronto() });
    const res = await respostaDoExecutor();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true, releaseId: id, result: "DISPATCHED" });
    expect(disparos(falso)).toHaveLength(1);
    expect(falso.registro.linhas.get(id).status).toBe("DISPATCHED");
    exigirSemSegredos(String(res.corpo), SEGREDOS);
  });

  it("liga a manutenção do PROD antes de disparar uma release agendada", async () => {
    vi.stubEnv("SUPABASE_PROD_ANON_KEY", "anon-key-prod-teste-0123456789abcdef");
    vi.stubEnv("RELEASE_PROD_MANUTENCAO_KEY", "chave-release-manutencao-secreta-teste-0123456789abcdef");
    const falso = instalarMundo({
      registro: registroExecutor({ semente: semente() }),
      github: githubPronto(),
      extras: [rotaPara("/rpc/app_release_manutencao_ligar", () => respostaHttp(200, { ok: true }))],
    });
    const res = await respostaDoExecutor();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true, releaseId: id, result: "DISPATCHED" });
    expect(chamadasCom(falso.mock.calls, "/rpc/app_release_manutencao_ligar")).toHaveLength(1);
    // Mesma ordem do caminho imediato: liga a manutenção e só depois dispara o Actions.
    const posicaoLigar = posicaoDaChamada(falso, "/rpc/app_release_manutencao_ligar");
    expect(posicaoLigar).toBeGreaterThan(-1);
    expect(posicaoDaChamada(falso, "/dispatches")).toBeGreaterThan(posicaoLigar);
  });

  // Cada caso muda uma peça do cenário e confere resposta, disparos e estado salvo.
  it.each([
    {
      caso: "branch divergiu entre o agendamento e a execução → BLOCKED",
      github: { compare: () => respostaHttp(200, compareDivergente(SHA.hml)) },
      esperado: { result: "BLOCKED", resultCode: "RELEASE_NOT_READY" },
      disparosEsperados: 0,
      statusFinal: "BLOCKED",
      codigoFinal: "RELEASE_NOT_READY",
    },
    {
      caso: "sem GITHUB_RELEASE_TOKEN → FAILED",
      preparar: () => { delete process.env.GITHUB_RELEASE_TOKEN; },
      esperado: { result: "FAILED", resultCode: "GITHUB_RELEASE_UNAVAILABLE" },
      disparosEsperados: 0,
      statusFinal: "FAILED",
      codigoFinal: "GITHUB_RELEASE_UNAVAILABLE",
    },
    {
      caso: "release de produção já ativa no GitHub → volta para SCHEDULED",
      github: { runs: () => respostaHttp(200, { workflow_runs: [{ id: 999, status: "in_progress", name: "outra release" }] }) },
      esperado: { result: "WAITING_FOR_ACTIVE_RELEASE" },
      disparosEsperados: 0,
      statusFinal: "SCHEDULED",
      codigoFinal: "WAITING_FOR_ACTIVE_RELEASE",
    },
    {
      caso: "falha ao consultar o status ativo → permanece VALIDATING",
      github: { runs: () => respostaHttp(500, { message: "boom" }) },
      esperado: { result: "DISPATCH_UNCERTAIN", resultCode: "RELEASE_STATUS_UNAVAILABLE" },
      disparosEsperados: 0,
      statusFinal: "VALIDATING",
    },
    {
      caso: "dispatch incerto → permanece VALIDATING, sem marcar FAILED e com um único PATCH (o claim)",
      github: { dispatch: () => respostaHttp(500, { message: "boom" }) },
      esperado: { result: "DISPATCH_UNCERTAIN", resultCode: "WORKFLOW_DISPATCH_FAILED" },
      disparosEsperados: 1,
      statusFinal: "VALIDATING",
      patchesEsperados: 1,
    },
  ])("$caso", async ({
    preparar, github = {}, esperado, disparosEsperados, statusFinal, codigoFinal, patchesEsperados,
  }) => {
    preparar?.();
    const falso = instalarMundo({ registro: registroExecutor({ semente: semente() }), github: githubPronto(github) });
    const res = await respostaDoExecutor();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true, releaseId: id, ...esperado });
    expect(disparos(falso)).toHaveLength(disparosEsperados);
    const salva = falso.registro.linhas.get(id);
    expect(salva.status).toBe(statusFinal);
    if (codigoFinal) expect(salva.result_code).toBe(codigoFinal);
    if (patchesEsperados) expect(patchesRegistro(falso)).toHaveLength(patchesEsperados);
  });

  it("dispatch confirmado mas a persistência DISPATCHED falha → permanece VALIDATING", async () => {
    const registro = registroExecutor({
      semente: semente(),
      interceptaPatch: (url, opcoes) => (
        JSON.parse(opcoes.body).status === "DISPATCHED" ? respostaHttp(500, { message: "registry down" }) : null
      ),
    });
    const falso = instalarMundo({ registro, github: githubPronto() });
    const res = await respostaDoExecutor();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true, releaseId: id, result: "DISPATCH_PERSISTENCE_FAILED" });
    expect(disparos(falso)).toHaveLength(1);
    expect(registro.linhas.get(id).status).toBe("VALIDATING");
  });
});

describe("releases-executor — recuperação de VALIDATING stale", () => {
  const id = "44444444-4444-4444-8444-444444444444";
  const validando = (atualizadaEm) => linhaAgendada({
    id, status: "VALIDATING", agendadaPara: agoraMenos(600_000), atualizadaEm,
  });

  it("VALIDATING travada há mais de 2 minutos é recuperada e concluída", async () => {
    const falso = instalarMundo({
      registro: registroExecutor({ semente: [validando(agoraMenos(180_000))] }),
      github: githubPronto(),
    });
    const res = await respostaDoExecutor();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true, releaseId: id, result: "DISPATCHED" });
    expect(falso.registro.linhas.get(id).status).toBe("DISPATCHED");
  });

  it("VALIDATING recente (< 2 min) NÃO é recuperada → NO_DUE_RELEASE", async () => {
    const falso = instalarMundo({
      registro: registroExecutor({ semente: [validando(agoraMenos(5_000))] }),
      github: githubPronto(),
    });
    const res = await respostaDoExecutor();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true, result: "NO_DUE_RELEASE" });
    expect(chamadasGithub(falso)).toHaveLength(0);
  });

  it("recuperação stale é idempotente: run existente evita novo dispatch", async () => {
    const falso = instalarMundo({
      registro: registroExecutor({ semente: [validando(agoraMenos(300_000))] }),
      github: githubPronto({
        runs: () => respostaHttp(200, {
          workflow_runs: [{
            id: 777,
            status: "queued",
            html_url: "https://github.com/marcoantunes171989/restaurante-pedidos/actions/runs/777",
            name: `Production release ${id}`,
          }],
        }),
        dispatch: () => { throw new Error("dispatch não deveria ser chamado: run já existe para este releaseId"); },
      }),
    });
    const res = await respostaDoExecutor();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true, releaseId: id, result: "DISPATCHED" });
    expect(disparos(falso)).toHaveLength(0);
    const salva = falso.registro.linhas.get(id);
    expect(salva.status).toBe("DISPATCHED");
    expect(salva.github_run_id).toBe(777);
  });
});

describe("releases-executor — no máximo uma release por chamada", () => {
  it("duas releases SCHEDULED vencidas → só a mais antiga é claimada e processada", async () => {
    const maisAntiga = "55555555-5555-4555-8555-555555555555";
    const maisNova = "66666666-6666-4666-8666-666666666666";
    const falso = instalarMundo({
      registro: registroExecutor({
        semente: [
          linhaAgendada({ id: maisAntiga, agendadaPara: agoraMenos(200_000), atualizadaEm: agoraMenos(400_000) }),
          linhaAgendada({ id: maisNova, agendadaPara: agoraMenos(100_000), atualizadaEm: agoraMenos(400_000) }),
        ],
      }),
      github: githubPronto(),
    });
    const res = await respostaDoExecutor();
    expect(res.statusCode).toBe(200);
    expect(disparos(falso)).toHaveLength(1);

    const situacao = Object.fromEntries(
      [maisAntiga, maisNova].map((id) => [id, falso.registro.linhas.get(id).status]),
    );
    expect(Object.values(situacao).sort()).toEqual(["DISPATCHED", "SCHEDULED"]);
    expect(situacao[maisAntiga]).toBe("DISPATCHED");
    expect(situacao[maisNova]).toBe("SCHEDULED");
  });
});

describe("releases-executor — nenhuma credencial vaza", () => {
  it("resposta de sucesso não contém segredos", async () => {
    instalarMundo({
      registro: registroExecutor({ semente: [vencida("77777777-7777-4777-8777-777777777777")] }),
      github: githubPronto(),
    });
    const res = await respostaDoExecutor();
    exigirSemSegredos(String(res.corpo), SEGREDOS);
  });

  it("respostas 503 (sem secret) e 401 (secret errado) não contêm segredos", async () => {
    delete process.env.RELEASE_EXECUTOR_SECRET;
    instalarMundo({ github: githubPronto() });
    exigirSemSegredos(String((await respostaDoExecutor()).corpo), SEGREDOS);

    process.env.RELEASE_EXECUTOR_SECRET = SEGREDO_EXECUTOR;
    instalarMundo({ github: githubPronto() });
    exigirSemSegredos(String((await respostaDoExecutor("token-errado-com-32-bytes-no-minimo")).corpo), SEGREDOS);
  });
});

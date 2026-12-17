import { beforeEach, describe, expect, it, vi } from "vitest";

import handler from "../../api/maintenance.js";
import {
  PLAN_APPROVE_CONFIRMATION,
  PLAN_CANCEL_CONFIRMATION,
  PLAN_SCHEDULE_CONFIRMATION,
} from "../../server/db-release-contract.js";
import { computePlanHash } from "../../server/db-release-plan-hash.js";
import * as planStore from "../../server/db-release-plan-store.js";
import {
  ID_OPERADOR,
  LINHA_SUPER_ADMIN,
  LINHA_USUARIO_COMUM,
  cabecalhoBearer,
  instalarFetch,
  invocar,
  prepararAmbienteSupabase,
  requisicao,
  rotasOperador,
} from "./helpers/operacaoApi.js";

// Ciclo de vida HTTP dos planos de banco (db-plan-*) em /api/maintenance, com o
// armazenamento de planos trocado por uma versão em memória.

prepararAmbienteSupabase();

const SHA_ALVO = "a".repeat(40);
const SHA_BASE = "b".repeat(40);
const ID_PLANO_QUALQUER = "33333333-3333-4333-8333-333333333333";
const OPERADOR = cabecalhoBearer("token-operador-teste");
const MIGRATION_CANONICA = {
  order: 1,
  filename: "160_db_release_orchestrator_foundation.sql",
  gitBlob: "c".repeat(40),
  sha256: "d".repeat(64),
  bytes: 10,
  classification: "SAFE_AUTO",
};

// Armazenamento de planos em memória, com a mesma interface do store real.
class PlanosEmMemoria {
  planos = new Map();
  migracoes = new Map();
  eventos = [];
  inventario = { ok: true, migrations: [MIGRATION_CANONICA] };

  async readCanonicalMigrationInventory() {
    return this.inventario;
  }

  async createPlanRow(linha) {
    this.planos.set(linha.id, { ...linha });
    return { ok: true, row: { ...linha } };
  }

  async getPlanRow(id) {
    const plano = this.planos.get(id);
    return plano ? { ok: true, row: { ...plano } } : { ok: false, error: "PLAN_NOT_FOUND" };
  }

  async listPlanRows() {
    return { ok: true, rows: [...this.planos.values()].map((plano) => ({ ...plano })) };
  }

  async listPlanMigrationRows(idPlano) {
    return { ok: true, rows: (this.migracoes.get(idPlano) || []).map((linha) => ({ ...linha })) };
  }

  async insertPlanMigrationRows(idPlano, linhas) {
    this.migracoes.set(idPlano, linhas.map((linha) => ({ ...linha })));
    return { ok: true };
  }

  async transitionPlanRow({ id, fromStatus, expectedUpdatedAt, expectedPlanHash, patch }) {
    const atual = this.planos.get(id);
    if (!atual) return { ok: false, error: "PLAN_NOT_FOUND" };
    const divergente = atual.status !== fromStatus
      || (expectedUpdatedAt && atual.updated_at !== expectedUpdatedAt)
      || (expectedPlanHash && atual.plan_hash !== expectedPlanHash);
    if (divergente) return { ok: false, error: "PLAN_CONFLICT" };
    Object.assign(atual, patch);
    return { ok: true, row: { ...atual } };
  }

  async appendPlanEvent(evento) {
    this.eventos.push(evento);
    return { ok: true };
  }
}

const FUNCOES_DO_ARMAZEM = [
  "readCanonicalMigrationInventory", "createPlanRow", "getPlanRow", "listPlanRows",
  "listPlanMigrationRows", "insertPlanMigrationRows", "transitionPlanRow", "appendPlanEvent",
];

function instalarArmazem(memoria = new PlanosEmMemoria()) {
  for (const nome of FUNCOES_DO_ARMAZEM) {
    vi.spyOn(planStore, nome).mockImplementation((...args) => memoria[nome](...args));
  }
  return memoria;
}

const instalarSessao = (opcoes = {}) => instalarFetch(
  rotasOperador({ linhasUsuario: [LINHA_SUPER_ADMIN], ...opcoes }),
  "fetch inesperado no teste de plano",
);

const enviar = (corpo, cabecalhos = OPERADOR) => invocar(handler, requisicao({ cabecalhos, corpo }));
const lerGet = (query, cabecalhos = OPERADOR) => invocar(handler, requisicao({ metodo: "GET", cabecalhos, query }));
const dadosDoPlano = (ambiente = "HML") => ({
  environment: ambiente, targetReleaseSha: SHA_ALVO, baseSha: SHA_BASE,
});
const criarPlano = (extra = {}, ambiente = "HML") => enviar({ action: "db-plan-create", ...dadosDoPlano(ambiente), ...extra });

// Leva um plano até o estágio pedido pela API e devolve o id.
async function planoNoEstagio(estagio) {
  const id = (await criarPlano()).json().plan.id;
  if (estagio === "criado") return id;
  await enviar({ action: "db-plan-validate", id });
  await enviar({ action: "db-plan-approve", id, confirmation: PLAN_APPROVE_CONFIRMATION });
  return id;
}

describe("POST /api/maintenance db-plan-* — autenticação", () => {
  it.each([
    { caso: "não autenticado", sessao: {}, cabecalhos: {}, status: 401 },
    { caso: "não Super Admin", sessao: { linhasUsuario: [LINHA_USUARIO_COMUM] }, cabecalhos: OPERADOR, status: 403 },
  ])("$caso → $status e o plano não é gravado", async ({ sessao, cabecalhos, status }) => {
    instalarArmazem();
    instalarSessao(sessao);
    const res = await enviar({ action: "db-plan-create", ...dadosDoPlano() }, cabecalhos);
    expect(res.statusCode).toBe(status);
    expect(planStore.createPlanRow).not.toHaveBeenCalled();
  });

  it("Super Admin cria o plano e ignora status/autor forjados no body", async () => {
    instalarArmazem();
    instalarSessao();
    const res = await criarPlano({
      status: "APPROVED",
      createdBy: "11111111-1111-4111-8111-111111111111",
      approvedBy: "11111111-1111-4111-8111-111111111111",
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().plan).toMatchObject({
      status: "DRAFT",
      createdBy: ID_OPERADOR,
      approvedBy: null,
      prodAccessAuthorized: false,
      executionCreated: false,
      futureExecutionBoundary: "EXECUTE_NOW_APPROVAL",
    });
  });
});

describe("POST /api/maintenance db-plan-* — validação do request", () => {
  beforeEach(() => {
    instalarArmazem();
    instalarSessao();
  });

  it.each([
    {
      caso: "SHA inválido",
      corpo: () => ({ action: "db-plan-create", ...dadosDoPlano(), targetReleaseSha: "xyz" }),
      erro: "SHA_INVALID",
    },
    {
      caso: "UUID de plano inválido",
      corpo: () => ({ action: "db-plan-validate", id: "not-a-uuid" }),
      erro: "PLAN_ID_INVALID",
    },
    {
      caso: "ambiente inválido",
      corpo: () => ({ action: "db-plan-create", ...dadosDoPlano("DEV") }),
      erro: "ENVIRONMENT_INVALID",
    },
    {
      caso: "confirmação inválida na aprovação",
      estagio: "criado",
      corpo: (id) => ({ action: "db-plan-approve", id, confirmation: "SIM" }),
      erro: "CONFIRMATION_INVALID",
    },
    {
      caso: "agendamento sem fuso explícito",
      estagio: "aprovado",
      corpo: (id) => ({
        action: "db-plan-schedule", id, confirmation: PLAN_SCHEDULE_CONFIRMATION, scheduledAt: "2026-09-18 19:10:00",
      }),
      erro: "SCHEDULE_TIME_INVALID",
    },
    {
      caso: "agendamento no passado",
      estagio: "aprovado",
      corpo: (id) => ({
        action: "db-plan-schedule",
        id,
        confirmation: PLAN_SCHEDULE_CONFIRMATION,
        scheduledAt: new Date(Date.now() - 60_000).toISOString(),
      }),
      erro: "SCHEDULE_TIME_INVALID",
    },
    {
      caso: "SQL enviado pelo navegador",
      corpo: () => ({ action: "db-plan-create", ...dadosDoPlano(), sql: "create table x();" }),
      erro: "CLIENT_MIGRATION_PAYLOAD_FORBIDDEN",
    },
    {
      caso: "lista de migrations enviada pelo navegador",
      corpo: () => ({ action: "db-plan-validate", id: ID_PLANO_QUALQUER, migrations: [MIGRATION_CANONICA] }),
      erro: "CLIENT_MIGRATION_PAYLOAD_FORBIDDEN",
    },
    {
      caso: "classificação enviada pelo navegador",
      corpo: () => ({ action: "db-plan-validate", id: ID_PLANO_QUALQUER, classification: "SAFE_AUTO" }),
      erro: "CLIENT_MIGRATION_PAYLOAD_FORBIDDEN",
    },
  ])("$caso → 400 $erro", async ({ estagio, corpo, erro }) => {
    const id = estagio ? await planoNoEstagio(estagio) : undefined;
    const res = await enviar(corpo(id));
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe(erro);
  });

  it("a action db-plan-execute-now não existe → 400 action_invalida", async () => {
    const res = await enviar({ action: "db-plan-execute-now" });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe("action_invalida");
  });
});

describe("POST /api/maintenance db-plan-* — ciclo de vida HTTP", () => {
  it("validate congela o hash calculado no servidor, não o enviado pelo cliente", async () => {
    instalarArmazem();
    instalarSessao();
    const forjado = "0".repeat(64);
    const id = (await criarPlano({ planHash: forjado })).json().plan.id;
    const res = await enviar({ action: "db-plan-validate", id, planHash: forjado });
    expect(res.statusCode).toBe(200);
    const { planHash } = res.json().plan;
    expect(planHash).toBe(computePlanHash({ ...dadosDoPlano(), migrations: [MIGRATION_CANONICA] }));
    expect(planHash).not.toBe(forjado);
  });

  it("GET db-plans e db-plan exigem Super Admin e id válido", async () => {
    instalarArmazem();
    instalarSessao();
    const lista = await lerGet({ scope: "db-plans" });
    expect(lista.statusCode).toBe(200);
    expect(lista.json().action).toBe("db-plans");

    const semSessao = await lerGet({ scope: "db-plan", id: ID_PLANO_QUALQUER }, {});
    expect(semSessao.statusCode).toBe(401);
    expect((await lerGet({ scope: "db-plans" }, {})).statusCode).toBe(401);

    const idInvalido = await lerGet({ scope: "db-plan", id: "nope" });
    expect(idInvalido.statusCode).toBe(400);
    expect(idInvalido.json().error).toBe("PLAN_ID_INVALID");
  });

  it("cancel exige CANCELAR, devolve CANCELED e não inicia manutenção", async () => {
    instalarArmazem();
    instalarSessao();
    const id = (await criarPlano({}, "PROD")).json().plan.id;
    const res = await enviar({ action: "db-plan-cancel", id, confirmation: PLAN_CANCEL_CONFIRMATION });
    expect(res.statusCode).toBe(200);
    expect(res.json().plan).toMatchObject({ status: "CANCELED", prodAccessAuthorized: false, environment: "PROD" });
  });

  it("cancel com confirmação errada → 400 CONFIRMATION_INVALID e o plano segue DRAFT", async () => {
    const memoria = instalarArmazem();
    instalarSessao();
    const id = (await criarPlano()).json().plan.id;
    const res = await enviar({ action: "db-plan-cancel", id, confirmation: "SIM" });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe("CONFIRMATION_INVALID");
    expect(memoria.planos.get(id).status).toBe("DRAFT");
  });
});

import { describe, expect, it } from "vitest";
import {
  FUTURE_EXECUTE_NOW_BOUNDARY,
  PLAN_APPROVE_CONFIRMATION,
  PLAN_CANCEL_CONFIRMATION,
  PLAN_SCHEDULE_CONFIRMATION,
  PLAN_USER_TRANSITIONS,
  canRequestPlanExecution,
  isLegalPlanUserTransition,
  isPlanExecutorOwnedStatus,
} from "../../server/db-release-contract.js";
import {
  PLAN_HASH_ALGORITHM,
  PLAN_HASH_CANONICAL_VERSION,
  canonicalizePlanIdentity,
  computePlanHash,
  draftPlanHash,
  frozenPlanIdentity,
} from "../../server/db-release-plan-hash.js";
import {
  approveDbReleasePlan,
  cancelDbReleasePlan,
  createDbReleasePlan,
  scheduleDbReleasePlan,
  validateDbReleasePlan,
} from "../../server/db-release-plan.js";
import {
  ATOR,
  ID_ATOR,
  apos,
  criarLojaDePlanos,
  iso,
  lerFonte,
  sha1De,
  sha256De,
} from "./helpers/pdbLiberacao.js";

const fonteHash = lerFonte("server/db-release-plan-hash.js");
const fontePlano = lerFonte("server/db-release-plan.js");
const fonteLoja = lerFonte("server/db-release-plan-store.js");

const ALVO = sha1De("a");
const BASE = sha1De("b");

const MIGRACAO_160 = {
  order: 1,
  filename: "160_db_release_orchestrator_foundation.sql",
  gitBlob: sha1De("c"),
  sha256: sha256De("d"),
  bytes: 120,
  classification: "REVIEW_REQUIRED",
};
const MIGRACAO_161 = {
  order: 2,
  filename: "161_canonical_session_admission.sql",
  gitBlob: sha1De("f"),
  sha256: sha256De("e"),
  bytes: 80,
  classification: "SAFE_AUTO",
};
const INVENTARIO = [MIGRACAO_160, MIGRACAO_161];

function identidade(trocas = {}) {
  return {
    environment: "HML",
    targetReleaseSha: ALVO,
    baseSha: BASE,
    migrations: INVENTARIO,
    ...trocas,
  };
}

// Identidade com a primeira migration alterada.
const comPrimeira = (campos) => identidade({ migrations: [{ ...MIGRACAO_160, ...campos }, MIGRACAO_161] });

const rascunho = (ambiente = "HML") => ({
  environment: ambiente,
  targetReleaseSha: ALVO,
  baseSha: BASE,
});

const contexto = (loja, segundos) => ({ store: loja, actor: ATOR, nowMs: apos(segundos) });

const aprovar = (loja, id, segundos, confirmation = PLAN_APPROVE_CONFIRMATION) =>
  approveDbReleasePlan({ id, confirmation }, contexto(loja, segundos));

const agendar = (loja, id, segundos, scheduledAt = iso(apos(600))) =>
  scheduleDbReleasePlan({ id, confirmation: PLAN_SCHEDULE_CONFIRMATION, scheduledAt }, contexto(loja, segundos));

const cancelar = (loja, id, segundos) =>
  cancelDbReleasePlan({ id, confirmation: PLAN_CANCEL_CONFIRMATION }, contexto(loja, segundos));

const validar = (loja, id, segundos) => validateDbReleasePlan({ id }, contexto(loja, segundos));

const criarPlano = (loja, ambiente = "HML") => createDbReleasePlan(rascunho(ambiente), contexto(loja, 0));

// Cria e valida um plano no inventário padrão.
async function planoValidado(loja) {
  loja.setInventory({ ok: true, migrations: INVENTARIO });
  const criado = await criarPlano(loja);
  const validado = await validar(loja, criado.plan.id, 1);
  return validado.plan.id;
}

async function planoAprovado(loja) {
  const id = await planoValidado(loja);
  await aprovar(loja, id, 2);
  return id;
}

describe("hash do plano — canonicalização determinística", () => {
  it("documenta SHA-256 e versão de canonicalização", () => {
    expect(PLAN_HASH_ALGORITHM).toBe("sha256");
    expect(PLAN_HASH_CANONICAL_VERSION).toBe(1);
    expect(fonteHash).toContain("chaves em ordem alfabética");
    expect(fonteHash).not.toMatch(/\bfetch\s*\(/);
    expect(fonteHash).not.toMatch(/(?:^|\n)\s*process\.env/);
  });

  it("mesmo conteúdo gera o mesmo hash e o mesmo canonical", () => {
    const esquerda = frozenPlanIdentity(identidade());
    const direita = frozenPlanIdentity(identidade());
    expect(esquerda.ok).toBe(true);
    expect(esquerda.planHash).toBe(direita.planHash);
    expect(esquerda.canonical).toBe(canonicalizePlanIdentity(identidade()));
    expect(esquerda.planHash).toBe(computePlanHash(identidade()));
    expect(esquerda.planHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it.each([
    ["ordem das migrations", identidade({ migrations: [{ ...MIGRACAO_161, order: 1 }, { ...MIGRACAO_160, order: 2 }] })],
    ["sha256", comPrimeira({ sha256: sha256De("1") })],
    ["gitBlob", comPrimeira({ gitBlob: sha1De("1") })],
    ["bytes", comPrimeira({ bytes: 121 })],
    ["target SHA", identidade({ targetReleaseSha: sha1De("1") })],
    ["base SHA", identidade({ baseSha: sha1De("1") })],
    ["environment", identidade({ environment: "PROD" })],
    ["classification", comPrimeira({ classification: "PROHIBITED" })],
  ])("alterar %s muda o hash", (_campo, alterada) => {
    expect(computePlanHash(alterada)).not.toBe(computePlanHash(identidade()));
  });
});

describe("plano de liberação — máquina de estados", () => {
  it("criar: nasce DRAFT, com ator vindo do servidor e ambiente permitido", async () => {
    const loja = criarLojaDePlanos();
    const resultado = await createDbReleasePlan({
      ...rascunho("PROD"),
      status: "APPROVED",
      createdBy: "11111111-1111-4111-8111-111111111111",
      planHash: "0".repeat(64),
    }, contexto(loja, 0));

    const { plan } = resultado;
    expect(resultado.ok).toBe(true);
    expect(plan).toMatchObject({
      status: "DRAFT",
      environment: "PROD",
      createdBy: ID_ATOR,
      canRequestExecution: false,
      executionCreated: false,
      prodAccessAuthorized: false,
      futureExecutionBoundary: FUTURE_EXECUTE_NOW_BOUNDARY,
    });
    expect(plan.planHash).toBe(draftPlanHash(rascunho("PROD")).planHash);
    expect(loja.events.map((evento) => evento.eventType)).toEqual(["DB_PLAN_CREATED"]);
    expect(loja.events[0].metadata.prodAccessAuthorized).toBe(false);
  });

  it("validar: DRAFT vira VALIDATED e congela o inventário do servidor", async () => {
    const loja = criarLojaDePlanos({ inventario: { ok: true, migrations: INVENTARIO } });
    const criado = await criarPlano(loja);
    const validado = await validar(loja, criado.plan.id, 1);

    expect(validado.ok).toBe(true);
    expect(validado.plan.status).toBe("VALIDATED");
    expect(validado.plan.migrationCount).toBe(2);
    expect(validado.plan.planHash).toBe(computePlanHash(identidade()));
    expect(validado.plan.migrations.map((linha) => linha.filename))
      .toEqual(INVENTARIO.map((migracao) => migracao.filename));
    expect(loja.events.map((evento) => evento.eventType)).toEqual(["DB_PLAN_CREATED", "DB_PLAN_VALIDATED"]);
  });

  it("aprovar: exige a palavra APROVAR, ator UUID e hash congelado", async () => {
    const loja = criarLojaDePlanos();
    const id = await planoValidado(loja);

    const negada = await aprovar(loja, id, 2, "OK");
    expect(negada.error).toBe("CONFIRMATION_INVALID");

    const aprovada = await aprovar(loja, id, 2);
    expect(aprovada.ok).toBe(true);
    expect(aprovada.plan).toMatchObject({
      status: "APPROVED",
      approvedBy: ID_ATOR,
      approvedAt: iso(apos(2)),
      canRequestExecution: true,
      executionCreated: false,
    });
    expect(canRequestPlanExecution(aprovada.plan.status)).toBe(true);
  });

  it("agendar: grava o horário futuro e não cria execução", async () => {
    const loja = criarLojaDePlanos();
    const id = await planoAprovado(loja);
    const horario = iso(apos(600));

    const agendada = await agendar(loja, id, 3, horario);
    expect(agendada.ok).toBe(true);
    expect(agendada.plan).toMatchObject({
      status: "SCHEDULED",
      scheduledAt: horario,
      canRequestExecution: false,
      executionCreated: false,
    });
    const ultimo = loja.events.at(-1).metadata;
    expect(ultimo.executionCreated).toBe(false);
    expect(ultimo.backupTriggered).toBe(false);
    expect(ultimo.maintenanceStarted).toBe(false);
  });

  it("cancelar: permitido em estado anterior à execução", async () => {
    const loja = criarLojaDePlanos();
    const criado = await criarPlano(loja);
    const cancelado = await cancelar(loja, criado.plan.id, 0.5);
    expect(cancelado.ok).toBe(true);
    expect(cancelado.plan.status).toBe("CANCELED");
  });

  it("recusa transições ilegais e status que pertencem ao executor", async () => {
    const loja = criarLojaDePlanos();
    const rascunhoCriado = await criarPlano(loja);
    expect((await aprovar(loja, rascunhoCriado.plan.id, 1)).error).toBe("INVALID_TRANSITION");
    expect((await agendar(loja, rascunhoCriado.plan.id, 1)).error).toBe("INVALID_TRANSITION");

    const id = await planoValidado(loja);
    expect((await agendar(loja, id, 2)).error).toBe("INVALID_TRANSITION");

    await aprovar(loja, id, 2);
    expect((await validar(loja, id, 3)).error).toBe("INVALID_TRANSITION");

    await agendar(loja, id, 3);
    expect((await aprovar(loja, id, 4)).error).toBe("INVALID_TRANSITION");

    // O executor leva o plano a RUNNING; a partir daí o usuário não cancela mais.
    const { row } = await loja.getPlanRow(id);
    await loja.transitionPlanRow({
      id,
      fromStatus: "SCHEDULED",
      expectedUpdatedAt: row.updated_at,
      expectedPlanHash: row.plan_hash,
      patch: { status: "RUNNING" },
    });
    expect((await cancelar(loja, id, 5)).error).toBe("INVALID_TRANSITION");

    expect(isPlanExecutorOwnedStatus("RUNNING")).toBe(true);
    expect(isPlanExecutorOwnedStatus("SUCCEEDED")).toBe(true);
    expect(isLegalPlanUserTransition("DRAFT", "APPROVED", "APPROVE")).toBe(false);
    expect(PLAN_USER_TRANSITIONS).toHaveLength(7);
  });

  it("recusa transição concorrente ou defasada", async () => {
    const loja = criarLojaDePlanos({ inventario: { ok: true, migrations: INVENTARIO } });
    const criado = await criarPlano(loja);
    const primeira = await validar(loja, criado.plan.id, 1);
    expect(primeira.ok).toBe(true);

    const defasada = await loja.transitionPlanRow({
      id: criado.plan.id,
      fromStatus: "DRAFT",
      expectedUpdatedAt: criado.plan.updatedAt,
      expectedPlanHash: criado.plan.planHash,
      patch: { status: "VALIDATED" },
    });
    expect(defasada.ok).toBe(false);
    expect(defasada.error).toBe("PLAN_CONFLICT");
  });

  it("idempotência: repetir a transição não gera um segundo evento", async () => {
    const loja = criarLojaDePlanos();
    const id = await planoValidado(loja);

    const primeira = await aprovar(loja, id, 2);
    const eventosAntes = loja.events.length;
    const segunda = await aprovar(loja, id, 3);

    expect(segunda.ok).toBe(true);
    expect(segunda.alreadyApplied).toBe(true);
    expect(segunda.plan.status).toBe("APPROVED");
    expect(loja.events.length).toBe(eventosAntes);
    expect(primeira.alreadyApplied).toBe(false);
  });

  it("plano de PROD não autoriza acesso a PROD", async () => {
    const loja = criarLojaDePlanos({ inventario: { ok: true, migrations: INVENTARIO } });
    const criado = await criarPlano(loja, "PROD");
    expect(criado.plan.prodAccessAuthorized).toBe(false);

    expect(fonteLoja).not.toMatch(/rwnzggjxhxnfrhstbxkm/);
    expect(fonteLoja).not.toMatch(/zzixvyspwszewhxzusot/);
    expect(fonteLoja).not.toMatch(/environment === ["']PROD["']/);
    expect(fontePlano).not.toMatch(/EXECUTE_NOW_APPROVAL_START/);
    expect(fontePlano).not.toMatch(/createBackup|apply_migration|cron/);
  });
});

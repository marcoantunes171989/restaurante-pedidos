import { describe, expect, it } from "vitest";
import {
  SCHEMA_SAFETY_VALIDATOR_VERSION,
  analyzeMigrationSet,
  bindSafetyEvidence,
} from "../../server/db-migration-safety.js";
import { createMemorySafetyStore, toValidationResultRow } from "../../server/db-migration-safety-store.js";
import { buildReadinessSnapshot, deriveSchemaSafetyGates } from "../../server/db-release-readiness.js";
import { evaluateDbReleaseReadiness } from "../../server/db-release-readiness-store.js";
import { AGORA, gateDe, iso, sha1De } from "./helpers/pdbLiberacao.js";

const SQL_COMENTARIO = "comment on table public.t is 'x';";

// Evidência de segurança já amarrada, gerada a partir de um único arquivo SQL.
function evidenciaDe(sql, { identity, planHash = null } = {}) {
  const analise = analyzeMigrationSet([{ filename: "a.sql", sql, order: 1, ...identity }]);
  return bindSafetyEvidence({ analysis: analise, planHash, evaluatedAt: iso() });
}

const statusDe = (gates, chave) => gateDe(gates, chave).status;

describe("segurança de migration — gates de prontidão", () => {
  it("SAFE_AUTO verifica os três gates estáticos sem deixar o conjunto pronto", () => {
    const snapshot = buildReadinessSnapshot({
      nowMs: AGORA,
      evidence: { schemaSafety: evidenciaDe(SQL_COMENTARIO) },
    });

    expect(statusDe(snapshot.gates, "SCHEMA_SAFETY_PASS")).toBe("VERIFIED");
    expect(statusDe(snapshot.gates, "NO_DML")).toBe("VERIFIED");
    expect(statusDe(snapshot.gates, "NO_DESTRUCTIVE_DDL")).toBe("VERIFIED");
    expect(snapshot.ready).toBe(false);
    expect(statusDe(snapshot.gates, "BACKUP_VERIFIED")).toBe("UNKNOWN");
  });

  it("REVIEW_REQUIRED não verifica SCHEMA_SAFETY_PASS sozinho", () => {
    const gates = deriveSchemaSafetyGates(
      evidenciaDe("create index t_idx on public.t (id);"),
      { nowMs: AGORA },
    );

    expect(gateDe(gates, "SCHEMA_SAFETY_PASS")).toMatchObject({
      status: "PENDING",
      reasonCode: "SCHEMA_REVIEW_REQUIRED",
    });
    expect(statusDe(gates, "NO_DML")).toBe("VERIFIED");
    expect(statusDe(gates, "NO_DESTRUCTIVE_DDL")).toBe("VERIFIED");
  });

  it("PROHIBITED reprova SCHEMA_SAFETY_PASS e NO_DML quando há DML", () => {
    const gates = deriveSchemaSafetyGates(
      evidenciaDe("insert into public.t values (1);"),
      { nowMs: AGORA },
    );

    expect(statusDe(gates, "SCHEMA_SAFETY_PASS")).toBe("FAILED");
    expect(statusDe(gates, "NO_DML")).toBe("FAILED");
  });

  it("sem evidência não há gates; versão antiga do validador fica STALE", () => {
    expect(deriveSchemaSafetyGates({ absent: true }, { nowMs: AGORA })).toEqual([]);

    const velha = {
      ok: true,
      validatorVersion: "old",
      overallClassification: "SAFE_AUTO",
      allSafe: true,
      dmlCount: 0,
      destructiveDdlCount: 0,
    };
    const gates = deriveSchemaSafetyGates(velha, { nowMs: AGORA });
    expect(statusDe(gates, "SCHEMA_SAFETY_PASS")).toBe("STALE");
  });

  it("a loja em memória guarda o contrato de app_schema_validation_results", async () => {
    const analise = analyzeMigrationSet([{ filename: "a.sql", sql: SQL_COMENTARIO }]);
    const loja = createMemorySafetyStore();
    const linha = toValidationResultRow(analise.results[0], {
      planId: "44444444-4444-4444-8444-444444444444",
      validatedAt: iso(),
    });

    expect(linha).toMatchObject({
      validator_version: SCHEMA_SAFETY_VALIDATOR_VERSION,
      result: "PASS",
      classification: "SAFE_AUTO",
    });

    const inserido = await loja.insertValidationResults([linha]);
    expect(inserido.ok).toBe(true);
    const listado = await loja.listValidationResults({ planId: linha.plan_id });
    expect(listado.rows).toHaveLength(1);
  });

  it("o adaptador schemaSafety não deixa ready=true sozinho", async () => {
    const snapshot = await evaluateDbReleaseReadiness({
      nowMs: AGORA,
      adapters: {
        git: async () => ({
          ok: true,
          releaseSha: sha1De("a"),
          baseSha: sha1De("b"),
          drift: false,
          evaluatedAt: iso(),
        }),
        schemaSafety: async () => evidenciaDe(SQL_COMENTARIO),
      },
    });

    expect(statusDe(snapshot.gates, "SCHEMA_SAFETY_PASS")).toBe("VERIFIED");
    expect(snapshot.ready).toBe(false);
  });
});

import { describe, it, expect, vi } from "vitest";

vi.mock("./release-prod-migrate.js", () => ({
  aplicarMigrationProd: vi.fn(),
  reverterMigrationProd: vi.fn(async () => ({ ok: true })),
}));

import { reverterMigrationsAplicadas } from "./release-core.js";
import { reverterMigrationProd } from "./release-prod-migrate.js";

describe("reverterMigrationsAplicadas", () => {
  it("não desfaz migration que já estava no PROD antes desta tentativa", async () => {
    const r = await reverterMigrationsAplicadas([
      { file: "001_antiga.sql", rollbackSql: "select 1", jaAplicada: true },
      { file: "002_nova.sql", rollbackSql: "select 2", jaAplicada: false },
    ]);
    expect(r.ok).toBe(true);
    expect(reverterMigrationProd.mock.calls.map(([a]) => a.file)).toEqual(["002_nova.sql"]);
    expect(r.migrationsApplied.map((m) => m.file)).toEqual(["001_antiga.sql", "002_nova.sql"]);
    expect(r.migrationsApplied[0].rolledBackAt).toBeUndefined();
  });
});

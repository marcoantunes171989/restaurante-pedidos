import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { canAccessModule, MODULOS_LABEL, MODULOS_SEMPRE_LIVRES, modulosDoPlano, PLANO_MODULOS_FALLBACK } from "./plans.js";

// Copiloto IA vale a partir do plano Profissional (decisão de 29/11/2026).
const PLANOS = {
  start: { id: 1, slug: "start" },
  profissional: { id: 2, slug: "profissional" },
  prime: { id: 3, slug: "prime" },
  personalizado: { id: 4, slug: "personalizado" },
};
const ASSINATURA = { status: "active", planoId: 1 };

// Vínculo plano×módulo como vem do banco depois da migration 238.
const vinculo = (plano, slugs) => slugs.map((s, i) => ({ id: plano.id * 100 + i, planoId: plano.id, podeAcessar: true, moduloSlug: s }));
const DO_BANCO = [
  ...vinculo(PLANOS.start, ["dashboard", "products"]),
  ...vinculo(PLANOS.profissional, ["dashboard", "products", "relatorios", "copiloto"]),
  ...vinculo(PLANOS.prime, ["dashboard", "products", "relatorios", "promocoes", "copiloto"]),
];

describe("modulosDoPlano — Copiloto IA", () => {
  it("fallback offline: Start não tem copiloto; Profissional e Prime têm", () => {
    expect(modulosDoPlano(PLANOS.start)).not.toContain("copiloto");
    expect(modulosDoPlano(PLANOS.profissional)).toContain("copiloto");
    expect(modulosDoPlano(PLANOS.prime)).toContain("copiloto");
    expect(PLANO_MODULOS_FALLBACK.personalizado).toBeNull(); // null = todos
  });

  it("vínculo do banco: segue a lista de cada plano", () => {
    expect(modulosDoPlano(PLANOS.start, DO_BANCO)).not.toContain("copiloto");
    expect(modulosDoPlano(PLANOS.profissional, DO_BANCO)).toContain("copiloto");
    expect(modulosDoPlano(PLANOS.prime, DO_BANCO)).toContain("copiloto");
  });

  it("sem plano = sem restrição", () => {
    expect(modulosDoPlano(null)).toBeNull();
  });
});

describe("canAccessModule — Copiloto IA", () => {
  const ctx = (plano, extra = {}) => ({ assinatura: { ...ASSINATURA, planoId: plano.id }, plano, planoModulos: DO_BANCO, isSuperAdmin: false, ...extra });

  it("Start bloqueia; Profissional, Prime e Personalizado liberam", () => {
    expect(canAccessModule("copiloto", ctx(PLANOS.start))).toBe(false);
    expect(canAccessModule("copiloto", ctx(PLANOS.profissional))).toBe(true);
    expect(canAccessModule("copiloto", ctx(PLANOS.prime))).toBe(true);
    expect(canAccessModule("copiloto", ctx(PLANOS.personalizado))).toBe(true);
  });

  it("Start bloqueia também no fallback offline (sem vínculo do banco)", () => {
    expect(canAccessModule("copiloto", ctx(PLANOS.start, { planoModulos: [] }))).toBe(false);
    expect(canAccessModule("copiloto", ctx(PLANOS.profissional, { planoModulos: [] }))).toBe(true);
  });

  it("empresa sem assinatura e super admin continuam com acesso total", () => {
    expect(canAccessModule("copiloto", { assinatura: null, plano: null, planoModulos: DO_BANCO })).toBe(true);
    expect(canAccessModule("copiloto", ctx(PLANOS.start, { isSuperAdmin: true }))).toBe(true);
  });

  it("copiloto tem rótulo e não é módulo sempre livre", () => {
    expect(MODULOS_LABEL.copiloto).toBe("Copiloto IA");
    expect(MODULOS_SEMPRE_LIVRES).not.toContain("copiloto");
  });
});

describe("migration 238 — catálogo do copiloto", () => {
  const sql = readFileSync(new URL("../../supabase/migrations/238_modulo_copiloto_plano_profissional.sql", import.meta.url), "utf8");
  const semComentarios = sql.replace(/--.*$/gm, "");

  it("cadastra o módulo de forma idempotente", () => {
    expect(semComentarios).toMatch(/insert into public\.tab_modulos[\s\S]*'copiloto'[\s\S]*on conflict \(slug\) do nothing/);
    expect(semComentarios).toMatch(/on conflict \(plano_id, modulo_id\) do nothing/);
  });

  it("libera Profissional, Prime e Personalizado — e não o Start", () => {
    expect(semComentarios).toMatch(/p\.slug in \('profissional', 'prime', 'personalizado'\)/);
    expect(semComentarios).not.toMatch(/'start'/);
  });
});

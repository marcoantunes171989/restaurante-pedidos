import { describe, expect, it, vi } from "vitest";

// ════════════════════════════════════════════════════════════
// R23-B6M1M — ehUrlSupabaseValida (src/lib/supabase.js).
// HTTP só é aceito em DEV e exclusivamente para o gateway do Supabase DEV
// dedicado deste repositório (127.0.0.1/localhost:54421, isolado da stack
// antiga em 54321). Fora disso, exige HTTPS — igual ao comportamento
// anterior a esta adequação.
// ════════════════════════════════════════════════════════════

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: { getSession: async () => ({ data: { session: null } }) },
    channel: () => ({ on() { return this; }, subscribe() { return this; } }),
    removeChannel: () => {},
  }),
}));

const { ehUrlSupabaseValida } = await import("../../src/lib/supabase.js");

describe("ehUrlSupabaseValida", () => {
  it("1. HTTP local 127.0.0.1:54421 permitido em DEV", () => {
    expect(ehUrlSupabaseValida("http://127.0.0.1:54421", true)).toBe(true);
  });

  it("2. HTTP local localhost:54421 permitido em DEV", () => {
    expect(ehUrlSupabaseValida("http://localhost:54421", true)).toBe(true);
  });

  it("2b. Stack antiga (127.0.0.1:54321) bloqueada: porta não é mais aceita", () => {
    expect(ehUrlSupabaseValida("http://127.0.0.1:54321", true)).toBe(false);
  });

  it("2c. Stack antiga (localhost:54321) bloqueada: porta não é mais aceita", () => {
    expect(ehUrlSupabaseValida("http://localhost:54321", true)).toBe(false);
  });

  it("3. HTTP remoto bloqueado", () => {
    expect(ehUrlSupabaseValida("http://exemplo-remoto.com:54421", true)).toBe(false);
  });

  it("4. Host diferente bloqueado (IP local diferente)", () => {
    expect(ehUrlSupabaseValida("http://127.0.0.2:54421", true)).toBe(false);
  });

  it("5. Porta diferente bloqueada", () => {
    expect(ehUrlSupabaseValida("http://127.0.0.1:54322", true)).toBe(false);
  });

  it("6. URL malformada bloqueada", () => {
    expect(ehUrlSupabaseValida("nao-e-uma-url", true)).toBe(false);
  });

  it("7. Tentativa de simular localhost bloqueada (subdomínio/typosquat)", () => {
    expect(ehUrlSupabaseValida("http://localhost.evil.com:54421", true)).toBe(false);
    expect(ehUrlSupabaseValida("http://127.0.0.1.evil.com:54421", true)).toBe(false);
  });

  it("10. HTTPS legítimo preservado (local e remoto)", () => {
    expect(ehUrlSupabaseValida("https://127.0.0.1:54421", true)).toBe(true);
    expect(ehUrlSupabaseValida("https://rwnzggjxhxnfrhstbxkm.supabase.co", true)).toBe(true);
  });

  it("11. Exceção de HTTP ausente fora de DEV (produção)", () => {
    expect(ehUrlSupabaseValida("http://127.0.0.1:54421", false)).toBe(false);
    expect(ehUrlSupabaseValida("http://localhost:54421", false)).toBe(false);
    // HTTPS continua válido fora de DEV.
    expect(ehUrlSupabaseValida("https://127.0.0.1:54421", false)).toBe(true);
  });

  it("12. Correção anterior preservada: HTTP não-local sempre bloqueado, mesmo em DEV", () => {
    expect(ehUrlSupabaseValida("http://192.168.0.10:54421", true)).toBe(false);
  });
});

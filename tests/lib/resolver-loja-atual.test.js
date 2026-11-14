import { describe, expect, it } from "vitest";
import { resolverLojaAtual } from "../../src/lib/lojaScope.js";

// ════════════════════════════════════════════════════════════
// Microgate 10C — Gap C: regra de lojaAtual extraída de src/App.jsx
// (super admin usa lojaContexto; usuário comum usa currentUser.lojaId).
// ════════════════════════════════════════════════════════════

describe("resolverLojaAtual", () => {
  it("1. super admin + lojaContexto definido: retorna lojaContexto", () => {
    expect(resolverLojaAtual({ isSuperAdmin: true, lojaContexto: 5, lojaIdUsuario: null })).toBe(5);
  });

  it("2. super admin + lojaIdUsuario definido + lojaContexto definido: lojaContexto tem precedência", () => {
    expect(resolverLojaAtual({ isSuperAdmin: true, lojaContexto: 5, lojaIdUsuario: 9 })).toBe(5);
  });

  it("3. super admin + lojaContexto null: null, mesmo se lojaIdUsuario existir", () => {
    expect(resolverLojaAtual({ isSuperAdmin: true, lojaContexto: null, lojaIdUsuario: 9 })).toBeNull();
  });

  it("4. usuário comum + lojaIdUsuario definido: retorna lojaIdUsuario", () => {
    expect(resolverLojaAtual({ isSuperAdmin: false, lojaContexto: null, lojaIdUsuario: 3 })).toBe(3);
  });

  it("5. usuário comum + lojaContexto diferente: lojaContexto NÃO substitui lojaIdUsuario", () => {
    expect(resolverLojaAtual({ isSuperAdmin: false, lojaContexto: 7, lojaIdUsuario: 3 })).toBe(3);
  });

  it("6. usuário comum sem lojaIdUsuario: null", () => {
    expect(resolverLojaAtual({ isSuperAdmin: false, lojaContexto: null, lojaIdUsuario: null })).toBeNull();
    expect(resolverLojaAtual({ isSuperAdmin: false, lojaContexto: null, lojaIdUsuario: undefined })).toBeNull();
  });
});

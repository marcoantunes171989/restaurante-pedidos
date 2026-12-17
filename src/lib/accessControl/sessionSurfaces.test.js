import { describe, expect, it } from "vitest";
import { isSessionSurface, surfaceFromAppTab, surfaceFromPathname } from "./sessionSurfaces.js";

describe("accessControl/sessionSurfaces", () => {
  it("superfície pela aba do app", () => {
    expect(["admin", "cashier", "opmobile", "kitchen", "panel", "tablet", undefined].map(surfaceFromAppTab))
      .toEqual(["ADMIN", "PDV", "OPERACIONAL", "OPERACIONAL", "OPERACIONAL", "TABLET", "ADMIN"]);
  });

  it("superfície pelo caminho, na ordem das regras", () => {
    const casos = {
      "/app/caixa": "PDV",
      "/operacional/caixa": "OPERACIONAL",
      "/app/painel": "OPERACIONAL",
      "/admin/cozinha": "OPERACIONAL",
      "/app/tablet": "TABLET",
      "/cardapio": "CARDAPIO_AUTH",
      "/admin/cardapioqr": "CARDAPIO_AUTH",
      "/admin/dashboard": "ADMIN",
      "": "ADMIN",
    };
    for (const [caminho, esperado] of Object.entries(casos)) {
      expect(surfaceFromPathname(caminho), caminho).toBe(esperado);
    }
    expect(surfaceFromPathname()).toBe("ADMIN");
    expect(isSessionSurface("PDV")).toBe(true);
    expect(isSessionSurface("x")).toBe(false);
  });
});

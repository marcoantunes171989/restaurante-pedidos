import { describe, expect, it } from "vitest";
import { ATALHOS_TELAS_EXTERNAS, atalhoTelaExterna, ehAdministrador, ehAtalhoTelaExterna, podeAbrirTela } from "./telasExternasAdmin.js";

const admin = { active: true, accessIds: ["admin"] };
const superAdmin = { active: true, superAdmin: true, accessIds: [] };
const caixa = { active: true, accessIds: ["cashier"] };
const inativo = { active: false, accessIds: ["admin"] };

describe("telas externas do administrador", () => {
  it("administrador e super admin abrem PDV, Painel, Tablet e Cozinha sem o acesso específico", () => {
    for (const tela of ["cashier", "panel", "tablet", "kitchen"]) {
      expect(podeAbrirTela(admin, tela)).toBe(true);
      expect(podeAbrirTela(superAdmin, tela)).toBe(true);
    }
  });

  it("os demais usuários continuam só com o que o cargo libera", () => {
    expect(podeAbrirTela(caixa, "cashier")).toBe(true);
    expect(podeAbrirTela(caixa, "panel")).toBe(false);
    expect(podeAbrirTela(caixa, "kitchen")).toBe(false);
  });

  it("usuário inativo não abre nada e admin não vira acesso a abas desconhecidas", () => {
    expect(podeAbrirTela(inativo, "cashier")).toBe(false);
    expect(ehAdministrador(inativo)).toBe(false);
    expect(podeAbrirTela(admin, "opmobile")).toBe(false);
  });

  it("atalhos do menu têm id próprio e não colidem com seções do admin", () => {
    expect(ATALHOS_TELAS_EXTERNAS.map((a) => a.id)).toEqual(["tela-pdv", "tela-painel", "tela-tablet", "tela-celular", "tela-cardapio"]);
    expect(ehAtalhoTelaExterna("tela-pdv")).toBe(true);
    expect(ehAtalhoTelaExterna("dashboard")).toBe(false);
    expect(atalhoTelaExterna("tela-painel").aba).toBe("panel");
  });
});

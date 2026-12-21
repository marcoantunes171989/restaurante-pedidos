import { describe, expect, it } from "vitest";
import { validarMesaCadastrada } from "./pdvValidacaoVenda";

describe("validarMesaCadastrada", () => {
  const mesas = [{ numero: 4, active: true }, { numero: 5, active: false }];
  it("aceita mesa cadastrada e ativa", () => expect(validarMesaCadastrada(mesas, "04").ok).toBe(true));
  it("recusa inexistente, inativa, vazia e sem cadastro", () => {
    expect(validarMesaCadastrada(mesas, "9").ok).toBe(false);
    expect(validarMesaCadastrada(mesas, "5").ok).toBe(false);
    expect(validarMesaCadastrada(mesas, "").ok).toBe(false);
    expect(validarMesaCadastrada([], "4").motivo).toContain("Nenhuma mesa");
  });
});

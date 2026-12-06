// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { lerEmpresaLembrada, salvarEmpresaLembrada, limparEmpresaLembrada } from "./lembrarEmpresaLogin";

afterEach(() => localStorage.clear());

describe("lembrarEmpresaLogin", () => {
  it("sem nada salvo, devolve null", () => {
    expect(lerEmpresaLembrada()).toBeNull();
  });

  it("salva e relê a empresa identificada", () => {
    salvarEmpresaLembrada({ id: 9, nome: "Burger Station", logoUrl: "https://x/logo.png", documento: "44422195000133" });
    expect(lerEmpresaLembrada()).toEqual({ id: 9, nome: "Burger Station", logoUrl: "https://x/logo.png", documento: "44422195000133" });
  });

  it("limpar remove o que estava salvo", () => {
    salvarEmpresaLembrada({ id: 9, nome: "Burger Station", documento: "44422195000133" });
    limparEmpresaLembrada();
    expect(lerEmpresaLembrada()).toBeNull();
  });

  it("dado corrompido no storage não quebra — devolve null", () => {
    localStorage.setItem("pedido-prime:lembrar-empresa-login", "{isso não é json");
    expect(lerEmpresaLembrada()).toBeNull();
  });

  it("formato antigo/inesperado (sem id numérico) é ignorado", () => {
    localStorage.setItem("pedido-prime:lembrar-empresa-login", JSON.stringify({ nome: "X" }));
    expect(lerEmpresaLembrada()).toBeNull();
  });
});

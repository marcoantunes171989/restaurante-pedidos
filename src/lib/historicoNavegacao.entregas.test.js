import { describe, it, expect } from "vitest";
import { classificarPathname, validarRotaNavegacaoInterna } from "./historicoNavegacao";

// Módulo "Entregas" da Operação Mobile (app do entregador, migration 292).
describe("rota /operacional/entregas", () => {
  it("é reconhecida como aba da operação", () => {
    expect(classificarPathname("/operacional/entregas")).toEqual({ tipo: "operacional", sub: "entregas" });
    expect(validarRotaNavegacaoInterna("/operacional/entregas")).toBe("/operacional/entregas");
  });
  it("outras abas inventadas continuam recusadas", () => {
    expect(classificarPathname("/operacional/entregador")).toEqual({ tipo: "desconhecida" });
  });
});

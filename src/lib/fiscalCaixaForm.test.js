import { describe, expect, it } from "vitest";
import {
  pinValido, cartaoCodigoValido, cargoValido, rotuloCargo,
  validarFiscalCaixaForm, gerarCodigoCartao, mensagemErroFiscalCaixa,
} from "./fiscalCaixaForm";

describe("pinValido", () => {
  it("aceita 4 a 8 dígitos", () => {
    expect(pinValido("1234")).toBe(true);
    expect(pinValido("12345678")).toBe(true);
  });
  it("rejeita curto, longo ou não numérico", () => {
    expect(pinValido("123")).toBe(false);
    expect(pinValido("123456789")).toBe(false);
    expect(pinValido("12a4")).toBe(false);
    expect(pinValido("")).toBe(false);
  });
});

describe("cartaoCodigoValido", () => {
  it("exige pelo menos 4 caracteres após trim", () => {
    expect(cartaoCodigoValido("  AB12  ")).toBe(true);
    expect(cartaoCodigoValido("AB1")).toBe(false);
    expect(cartaoCodigoValido("   ")).toBe(false);
  });
});

describe("cargoValido / rotuloCargo", () => {
  it("aceita só os 4 cargos cadastráveis", () => {
    expect(cargoValido("fiscal_caixa")).toBe(true);
    expect(cargoValido("operador")).toBe(true);
    expect(cargoValido("supervisor")).toBe(true);
    expect(cargoValido("gerente")).toBe(true);
    expect(cargoValido("garcom")).toBe(false);
  });
  it("rotuloCargo devolve o nome de exibição", () => {
    expect(rotuloCargo("fiscal_caixa")).toBe("Fiscal de Caixa");
    expect(rotuloCargo("desconhecido")).toBe("desconhecido");
  });
});

describe("validarFiscalCaixaForm", () => {
  it("exige nome e cargo", () => {
    const { valido, erros } = validarFiscalCaixaForm({ nome: "", cargo: "" });
    expect(valido).toBe(false);
    expect(erros.nome).toBeTruthy();
    expect(erros.cargo).toBeTruthy();
  });
  it("válido com nome e cargo, mesmo sem PIN/cartão (mas com aviso)", () => {
    const { valido, erros, avisos } = validarFiscalCaixaForm({ nome: "Maria", cargo: "operador" });
    expect(valido).toBe(true);
    expect(erros).toEqual({});
    expect(avisos.credencial).toBeTruthy();
  });
  it("sem aviso quando PIN é informado", () => {
    const { avisos } = validarFiscalCaixaForm({ nome: "Maria", cargo: "operador", pin: "1234" });
    expect(avisos.credencial).toBeUndefined();
  });
  it("sem aviso ao editar quem já tem credencial, mesmo sem reenviar PIN/cartão", () => {
    const { avisos } = validarFiscalCaixaForm(
      { nome: "Maria", cargo: "operador", temPin: true },
      { modo: "editar" },
    );
    expect(avisos.credencial).toBeUndefined();
  });
  it("rejeita PIN e cartão em formato inválido", () => {
    const { erros } = validarFiscalCaixaForm({ nome: "Maria", cargo: "operador", pin: "12", cartaoCodigo: "ab" });
    expect(erros.pin).toBeTruthy();
    expect(erros.cartaoCodigo).toBeTruthy();
  });
});

describe("gerarCodigoCartao", () => {
  it("gera códigos no formato CX-XXXXXXXXXXXXXXXX e não repete", () => {
    const a = gerarCodigoCartao();
    const b = gerarCodigoCartao();
    expect(a).toMatch(/^CX-[0-9A-F]{16}$/);
    expect(a).not.toBe(b);
  });
});

describe("mensagemErroFiscalCaixa", () => {
  it("mapeia códigos conhecidos e cai no fallback para o resto", () => {
    expect(mensagemErroFiscalCaixa("forbidden")).toMatch(/permissão/);
    expect(mensagemErroFiscalCaixa("algo_desconhecido", "ops")).toBe("ops");
  });
});

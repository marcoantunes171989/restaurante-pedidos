import { describe, expect, it } from "vitest";
import { codigosDaFaixa, extrairCodigoComanda, interpretarListaCodigos, situacaoComanda } from "./comandaCadastro";

const CADASTRO = [
  { codigo: "HAM-000001", lojaId: 9, ativo: true },
  { codigo: "HAM-000002", lojaId: 9, ativo: false },
  { codigo: "BUR-000001", lojaId: 3, ativo: true },
];

describe("extrairCodigoComanda", () => {
  it("código completo, link do QR, só o número e lixo", () => {
    expect(extrairCodigoComanda(" ham-000001 ", "HAM")).toBe("HAM-000001");
    expect(extrairCodigoComanda("https://pedidoprime.com.br/c/HAM-000123?x=1", "HAM")).toBe("HAM-000123");
    expect(extrairCodigoComanda("1", "HAM")).toBe("HAM-000001");
    expect(extrairCodigoComanda("000017", "HAM")).toBe("HAM-000017");
    expect(extrairCodigoComanda("12345678", "HAM")).toBe("HAM-12345678");
    expect(extrairCodigoComanda("", "HAM")).toBe("");
    expect(extrairCodigoComanda("abc", "HAM")).toBe("ABC");
  });
});

describe("situacaoComanda (mesma regra do tablet)", () => {
  const ctx = { comandas: CADASTRO, lojaId: 9, prefixoLoja: "HAM" };
  it("cadastrada e ativa: ok", () => {
    expect(situacaoComanda("HAM-000001", ctx)).toMatchObject({ ok: true, cadastrada: true });
  });
  it("não cadastrada, inativa, de outra loja, formato errado", () => {
    expect(situacaoComanda("HAM-000099", ctx)).toMatchObject({ ok: false, motivo: "NAO_CADASTRADA" });
    expect(situacaoComanda("HAM-000002", ctx)).toMatchObject({ ok: false, motivo: "INATIVA" });
    expect(situacaoComanda("BUR-000001", ctx)).toMatchObject({ ok: false, motivo: "OUTRA_LOJA" });
    expect(situacaoComanda("XX", ctx)).toMatchObject({ ok: false, motivo: "FORMATO" });
    expect(situacaoComanda("HAM-000099", ctx).texto).toMatch(/não está cadastrada/);
  });
  it("loja sem nenhuma comanda cadastrada aceita qualquer código no formato", () => {
    expect(situacaoComanda("HAM-990001", { comandas: [], lojaId: 9, prefixoLoja: "HAM" })).toMatchObject({ ok: true, semCadastro: true });
    expect(situacaoComanda("HAM-990001", { comandas: CADASTRO, lojaId: 7, prefixoLoja: "HAM" })).toMatchObject({ ok: true, semCadastro: true });
  });
});

describe("cadastro manual", () => {
  it("faixa de números com dígitos e limite de 1000", () => {
    expect(codigosDaFaixa("HAM", 1, 3)).toEqual(["HAM-000001", "HAM-000002", "HAM-000003"]);
    expect(codigosDaFaixa("HAM", 9, 10, 4)).toEqual(["HAM-0009", "HAM-0010"]);
    expect(codigosDaFaixa("HAM", 1, 5000)).toHaveLength(1000);
    expect(codigosDaFaixa("HAM", 5, 1)).toEqual([]);
  });
  it("lista colada: números ganham o prefixo, repetidos saem, outra loja é inválida", () => {
    expect(interpretarListaCodigos("HAM-000101\n102, 102  ham-000103\nBUR-000001 abc", "HAM")).toEqual({
      validos: ["HAM-000101", "HAM-000102", "HAM-000103"],
      invalidos: ["BUR-000001", "abc"],
    });
  });
});

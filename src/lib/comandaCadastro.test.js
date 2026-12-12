import { describe, expect, it } from "vitest";
import { chaveComanda, codigosDaFaixa, extrairCodigoComanda, interpretarListaCodigos, numeroDaComanda, situacaoComanda } from "./comandaCadastro";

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
    expect(extrairCodigoComanda("12345678", "HAM")).toBe("12345678"); // mais de 4 dígitos: não completa
    expect(extrairCodigoComanda("HAM-990001", "HAM")).toBe("HAM-990001"); // idem: a conferência recusa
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
    expect(situacaoComanda("HAM-000990", { comandas: [], lojaId: 9, prefixoLoja: "HAM" })).toMatchObject({ ok: true, semCadastro: true });
    expect(situacaoComanda("HAM-000990", { comandas: CADASTRO, lojaId: 7, prefixoLoja: "HAM" })).toMatchObject({ ok: true, semCadastro: true });
  });
  it("número com mais de 4 dígitos (sem contar zeros) é recusado, mesmo sem cadastro", () => {
    const r = situacaoComanda("HAM-990001", { comandas: [], lojaId: 9, prefixoLoja: "HAM" });
    expect(r).toMatchObject({ ok: false, motivo: "FORMATO" });
    expect(r.texto).toMatch(/até 4 dígitos/);
  });
});

describe("número da comanda: zeros à esquerda não contam, até 4 dígitos", () => {
  it("2, 02, 0002, 000002 e HAM-2 são a mesma comanda", () => {
    for (const t of ["2", "02", "0002", "000002", "HAM-2", " ham-0002 ", "HAM-000002"]) {
      expect(extrairCodigoComanda(t, "HAM")).toBe("HAM-000002");
      expect(numeroDaComanda(t)).toBe(2);
    }
    expect(numeroDaComanda("0")).toBeNull();
    expect(numeroDaComanda("12345")).toBeNull();
    expect(numeroDaComanda("9999")).toBe(9999);
    expect(chaveComanda("HAM-0002")).toBe(chaveComanda("HAM-000002"));
    expect(chaveComanda("HAM-000002")).not.toBe(chaveComanda("BUR-000002"));
  });
  it("acha a comanda no cadastro pelo número, devolve o código cadastrado e recusa as de outro prefixo/inativas", () => {
    const comandas = [{ codigo: "HAM-0002", lojaId: 9, ativo: true }, { codigo: "HAM-000007", lojaId: 9, ativo: false }];
    const ctx = { comandas, lojaId: 9, prefixoLoja: "HAM" };
    expect(situacaoComanda("HAM-000002", ctx)).toMatchObject({ ok: true, cadastrada: true, codigo: "HAM-0002" });
    expect(situacaoComanda("HAM-000007", ctx)).toMatchObject({ ok: false, motivo: "INATIVA", codigo: "HAM-000007" });
    expect(situacaoComanda("HAM-000003", ctx)).toMatchObject({ ok: false, motivo: "NAO_CADASTRADA" });
  });
  it("faixa e lista respeitam 1 a 9999 e não repetem a mesma comanda com zeros diferentes", () => {
    expect(codigosDaFaixa("HAM", 9998, 10005)).toEqual(["HAM-009998", "HAM-009999"]);
    expect(codigosDaFaixa("HAM", 0, 3)).toEqual([]);
    expect(codigosDaFaixa("HAM", 10000, 10002)).toEqual([]);
    expect(interpretarListaCodigos("2 0002 HAM-000002 12345", "HAM")).toEqual({ validos: ["HAM-000002"], invalidos: ["12345"] });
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

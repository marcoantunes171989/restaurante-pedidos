import { afterEach, describe, expect, it } from "vitest";
import { gravarBuscaPersistida, lerBuscaPersistida } from "./useBuscaPersistida";

const memoria = {};
globalThis.sessionStorage = {
  getItem: (k) => (k in memoria ? memoria[k] : null),
  setItem: (k, v) => { memoria[k] = String(v); },
  removeItem: (k) => { delete memoria[k]; },
};
afterEach(() => { for (const k of Object.keys(memoria)) delete memoria[k]; });

describe("busca lembrada entre telas", () => {
  it("grava, lê e apaga por tela", () => {
    expect(lerBuscaPersistida("pedidos")).toBe("");
    gravarBuscaPersistida("pedidos", "externo pix");
    gravarBuscaPersistida("cozinha", "marco");
    expect(lerBuscaPersistida("pedidos")).toBe("externo pix");
    expect(lerBuscaPersistida("cozinha")).toBe("marco");
    gravarBuscaPersistida("pedidos", "");
    expect(lerBuscaPersistida("pedidos")).toBe("");
    expect(lerBuscaPersistida("cozinha")).toBe("marco");
  });
  it("sem sessionStorage não quebra", () => {
    const antigo = globalThis.sessionStorage;
    globalThis.sessionStorage = { getItem() { throw new Error("bloqueado"); }, setItem() { throw new Error("bloqueado"); }, removeItem() { throw new Error("bloqueado"); } };
    expect(lerBuscaPersistida("x")).toBe("");
    expect(() => gravarBuscaPersistida("x", "a")).not.toThrow();
    globalThis.sessionStorage = antigo;
  });
});

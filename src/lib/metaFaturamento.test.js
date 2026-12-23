import { describe, expect, it, vi } from "vitest";
import { buscarMetas, formularioDoAno, metaDoPeriodo, metasAlteradas } from "./metaFaturamento";

const METAS = [{ mes: "2026-11", valor: 30000 }, { mes: "2026-12", valor: 62000 }];
const d = (mes, dia) => new Date(2026, mes - 1, dia);

describe("meta de faturamento", () => {
  it("rateia o mês pelos seus dias, inclusive entre dois meses", () => {
    expect(metaDoPeriodo(METAS, d(12, 23), d(12, 23))).toBe(2000);
    expect(metaDoPeriodo(METAS, d(12, 1), d(12, 31))).toBe(62000);
    expect(metaDoPeriodo(METAS, d(11, 29), d(12, 2))).toBe(6000);
  });
  it("não soma parte do período quando falta a meta de um mês", () => {
    expect(metaDoPeriodo(METAS, d(10, 31), d(11, 2))).toBeNull();
    expect(metaDoPeriodo([], d(12, 1), d(12, 2))).toBeNull();
    expect(metaDoPeriodo(METAS, d(12, 2), d(12, 1))).toBeNull();
  });
  it("grava só os meses alterados; em branco apaga", () => {
    const textos = formularioDoAno(METAS, 2026);
    expect(textos[11]).toBe("62.000,00");
    textos[0] = "1.500,50";
    textos[10] = "";
    expect(metasAlteradas(METAS, 2026, textos)).toEqual({ ok: true, metas: [{ mes: "2026-01", valor: 1500.5 }, { mes: "2026-11", valor: null }] });
  });
  it("recusa zero e texto inválido", () => {
    for (const ruim of ["0", "abc", "-5"]) {
      const textos = formularioDoAno([], 2026);
      textos[2] = ruim;
      expect(metasAlteradas([], 2026, textos)).toMatchObject({ ok: false, erro: expect.stringContaining("03/2026") });
    }
  });
  it("banco sem a função devolve null; outro erro sobe", async () => {
    const rpc = vi.fn(async () => ({ data: null, error: { code: "PGRST202" } }));
    expect(await buscarMetas({ rpc }, 9)).toBeNull();
    expect(rpc).toHaveBeenCalledWith("app_metas_faturamento", { p_loja_id: 9 });
    await expect(buscarMetas({ rpc: async () => ({ error: { message: "forbidden" } }) }, 9)).rejects.toMatchObject({ message: "forbidden" });
  });
});

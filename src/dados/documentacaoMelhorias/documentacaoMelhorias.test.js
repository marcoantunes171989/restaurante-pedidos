import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { cwd } from "node:process";
import { describe, expect, it } from "vitest";
import { MELHORIAS_POR_MODULO, MODULOS_DOCUMENTACAO, STATUS_MELHORIA, contagemPorModulo, dataBR, melhoriasDoModulo } from "./index.js";

describe("dados da documentação de melhorias", () => {
  it("todo módulo tem id único e nome; todo arquivo de melhorias pertence a um módulo", () => {
    const ids = MODULOS_DOCUMENTACAO.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const m of MODULOS_DOCUMENTACAO) expect(m.nome && m.descricao).toBeTruthy();
    for (const id of Object.keys(MELHORIAS_POR_MODULO)) expect(ids).toContain(id);
  });

  it("cobre os grupos do menu (Caixa/PDV, Fiscal, Financeiro, CRM/WhatsApp, Configurações…)", () => {
    const ids = MODULOS_DOCUMENTACAO.map((m) => m.id);
    for (const id of ["caixa-pdv", "gerencial", "operacao", "cadastros", "crm-whatsapp", "fiscal", "financeiro", "configuracoes"]) expect(ids).toContain(id);
  });

  it("cada melhoria tem os campos obrigatórios, id único e status conhecido", () => {
    const vistos = new Set();
    for (const lista of Object.values(MELHORIAS_POR_MODULO)) {
      for (const m of lista) {
        expect(vistos.has(m.id)).toBe(false);
        vistos.add(m.id);
        expect(m.titulo && m.pedido).toBeTruthy();
        expect(m.data).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(Object.keys(STATUS_MELHORIA)).toContain(m.status);
        expect(m.implementado.length).toBeGreaterThan(0);
        for (const p of m.prints || []) expect(existsSync(resolve(cwd(), "public", p.src.replace(/^\//, "")))).toBe(true);
      }
    }
  });

  it("o trabalho do caixa e do PIN de supervisor está em Caixa / PDV", () => {
    const titulos = melhoriasDoModulo("caixa-pdv").map((m) => m.titulo).join("|");
    expect(titulos).toContain("PIN de supervisor");
    expect(contagemPorModulo()["caixa-pdv"]).toBeGreaterThanOrEqual(1);
    expect(melhoriasDoModulo("financeiro")).toEqual([]);
    expect(melhoriasDoModulo("fiscal").map((m) => m.id)).toContain("monitor-sefaz");
  });

  it("ordena da mais recente para a mais antiga e formata a data sem mudar o dia", () => {
    const datas = melhoriasDoModulo("caixa-pdv").map((m) => m.data);
    expect(datas).toEqual([...datas].sort().reverse());
    expect(dataBR("2026-12-20")).toBe("20/12/2026");
    expect(dataBR("")).toBe("");
  });
});

import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { cwd } from "node:process";
import { describe, expect, it } from "vitest";
import {
  MELHORIAS_POR_MODULO, MODULOS_DOCUMENTACAO, RECENTES_DESDE, STATUS_MELHORIA, contagemPorModulo, dataBR, dataHoraBR, melhoriasDoModulo, melhoriasRecentes,
} from "./index.js";

const todas = () => Object.values(MELHORIAS_POR_MODULO).flat();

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
    for (const m of todas()) {
      expect(vistos.has(m.id)).toBe(false);
      vistos.add(m.id);
      expect(m.titulo && m.pedido).toBeTruthy();
      expect(m.data).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(Object.keys(STATUS_MELHORIA)).toContain(m.status);
      expect(m.implementado.length).toBeGreaterThan(0);
      for (const p of m.prints || []) expect(existsSync(resolve(cwd(), "public", p.src.replace(/^\//, "")))).toBe(true);
    }
  });

  it("toda melhoria em produção traz a data e a hora de liberação e a versão; as outras não", () => {
    for (const m of todas()) {
      if (m.status === "publicado") {
        expect(m.liberadoEm, m.id).toMatch(/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/);
        if (m.versao) expect(m.versao, m.id).toMatch(/^[0-9a-f]{8}$/);
        if (m.liberadoEm.length > 10) expect(m.versao, `${m.id}: liberação com hora exige a versão`).toBeTruthy();
        expect(m.liberadoEm.slice(0, 10) >= m.data, `${m.id}: liberada antes de feita`).toBe(true);
      } else {
        expect(m.liberadoEm, m.id).toBeFalsy();
      }
    }
  });

  it("o trabalho do caixa e do PIN de supervisor está em Caixa / PDV", () => {
    const titulos = melhoriasDoModulo("caixa-pdv").map((m) => m.titulo).join("|");
    expect(titulos).toContain("PIN de supervisor");
    expect(contagemPorModulo()["caixa-pdv"]).toBeGreaterThanOrEqual(1);
    expect(melhoriasDoModulo("financeiro").map((m) => m.id)).toContain("convenio-seguro-por-loja");
    expect(melhoriasDoModulo("fiscal").map((m) => m.id)).toContain("monitor-sefaz");
  });

  it("ordena da liberação mais recente para a mais antiga", () => {
    const l = melhoriasDoModulo("caixa-pdv").map((m) => m.liberadoEm || m.data);
    expect(l).toEqual([...l].sort().reverse());
  });

  it("Recentes traz só o que foi feito ou liberado desde 19/12, da liberação mais nova para a mais antiga", () => {
    expect(RECENTES_DESDE).toBe("2026-12-19");
    const r = melhoriasRecentes();
    const ids = r.map((m) => m.id);
    for (const id of ["pin-supervisor-parametro", "usuario-caixa-simplificado", "cancelar-nfce-sem-pin", "controle-acessos-sessao-producao"]) expect(ids).toContain(id);
    for (const id of ["entregadores-acompanhamento", "juntar-mesas", "relatorio-vendas-por-quilo"]) expect(ids).not.toContain(id);
    expect(r.every((m) => (m.data >= RECENTES_DESDE) || (m.liberadoEm || "").slice(0, 10) >= RECENTES_DESDE)).toBe(true);
    const q = r.map((m) => m.liberadoEm || m.data);
    expect(q).toEqual([...q].sort().reverse());
    expect(r.every((m) => m.moduloId)).toBe(true);
  });

  it("formata data e hora sem mudar o dia", () => {
    expect(dataBR("2026-12-20")).toBe("20/12/2026");
    expect(dataBR("2026-12-20 20:30")).toBe("20/12/2026");
    expect(dataHoraBR("2026-12-20 20:30")).toBe("20/12/2026 20:30");
    expect(dataHoraBR("2026-12-20")).toBe("20/12/2026");
    expect(dataBR("")).toBe("");
  });
});

import { describe, expect, it } from "vitest";
import { planoIncluiTela, telaLiberadaNaEmpresa } from "../../../lib/plans.js";

const ctx = (modulos) => ({ assinatura: { status: "active" }, plano: { id: 1, slug: "x" }, planoModulos: modulos.map((moduloSlug) => ({ planoId: 1, moduloSlug, podeAcessar: true })) });
const TELAS = ["whatsapp-crm", "whatsapp-desempenho", "whatsapp-oportunidades"];

describe("plano das telas do WhatsApp", () => {
  it("quem tem o WhatsApp no plano vê as três; quem não tem, nenhuma", () => {
    expect(TELAS.map((t) => planoIncluiTela(t, ctx(["whatsapp"])))).toEqual([true, true, true]);
    expect(TELAS.map((t) => planoIncluiTela(t, ctx(["products"])))).toEqual([false, false, false]);
  });
  it("o ajuste feito em Clientes vale para Desempenho e Oportunidades", () => {
    const liberacoes = [{ nivel: "tela", tipo: "tela", slug: "whatsapp-crm", chave: "whatsapp-crm", modo: "removido" }];
    const r = TELAS.map((t) => telaLiberadaNaEmpresa(t, { ...ctx(["whatsapp"]), liberacoes }));
    expect(new Set(r).size).toBe(1);
  });
});

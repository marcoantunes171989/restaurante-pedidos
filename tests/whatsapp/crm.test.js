import { describe, it, expect } from "vitest";
import { validarAnotacaoCrm, chaveTelefone } from "../../supabase/functions/whatsapp-evolution/crm.js";

describe("chaveTelefone (servidor)", () => {
  it("normaliza igual ao front e ao banco", () => {
    expect(chaveTelefone("5518999990001")).toBe("18999990001");
    expect(chaveTelefone("18999990001")).toBe("18999990001");
    expect(chaveTelefone("999")).toBeNull();
  });
});

describe("validarAnotacaoCrm", () => {
  it("telefone inválido ou nada para salvar → erro", () => {
    expect(validarAnotacaoCrm({ telefone: "1", tags: [] }).erro).toMatch(/Telefone/);
    expect(validarAnotacaoCrm({ telefone: "18999990001" }).erro).toMatch(/Nada/);
  });
  it("etapa e origem só aceitam valores conhecidos", () => {
    expect(validarAnotacaoCrm({ telefone: "18999990001", etapa_manual: "xpto" }).erro).toMatch(/Etapa/);
    expect(validarAnotacaoCrm({ telefone: "18999990001", origem_aquisicao: "xpto" }).erro).toMatch(/Origem/);
    expect(validarAnotacaoCrm({ telefone: "18999990001", etapa_manual: "vip", origem_aquisicao: "Instagram" }).campos)
      .toEqual({ etapa_manual: "vip", origem_aquisicao: "instagram" });
  });
  it("limpa etiquetas: trim, sem repetidas, no máximo 12 de 30 caracteres", () => {
    const tags = [" Empresa ", "empresa", "", ...Array.from({ length: 20 }, (_, i) => `t${i}`), "x".repeat(50)];
    const { campos } = validarAnotacaoCrm({ telefone: "18999990001", tags });
    expect(campos.tags).toHaveLength(12);
    expect(campos.tags[0]).toBe("Empresa");
    expect(campos.tags.every((t) => t.length <= 30)).toBe(true);
  });
  it("atualização parcial: só os campos enviados; data inválida é recusada", () => {
    expect(validarAnotacaoCrm({ telefone: "18999990001", nao_contatar: true }).campos).toEqual({ nao_contatar: true });
    expect(validarAnotacaoCrm({ telefone: "18999990001", proximo_contato_em: "lixo" }).erro).toMatch(/Data/);
    expect(validarAnotacaoCrm({ telefone: "18999990001", proximo_contato_em: null }).campos).toEqual({ proximo_contato_em: null });
  });
  it("observação é aparada e limitada", () => {
    const { campos } = validarAnotacaoCrm({ telefone: "18999990001", observacao: `  ${"a".repeat(2000)} ` });
    expect(campos.observacao).toHaveLength(1000);
    expect(validarAnotacaoCrm({ telefone: "18999990001", observacao: "   " }).campos.observacao).toBeNull();
  });
});

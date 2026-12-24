import { describe, expect, it } from "vitest";
import { recusaDoConvenio } from "./pdvPainelCaixa";

const base = {
  forma: { tipo: "convenio" }, telefone: "18996992216", hoje: "2026-12-24",
  clientes: [{ telefone: "(18) 99699-2216", empresaConvenioId: 1 }],
  empresas: [{ id: 1, ativo: true }],
};

describe("recusaDoConvenio com empresa devendo (371)", () => {
  it("avisa ao escolher Convênio, antes de fechar a conta", () => {
    expect(recusaDoConvenio({ ...base, empresaBloqueada: true })).toMatch(/título vencido/);
  });

  it("não atrapalha empresa em dia nem outras formas de pagamento", () => {
    expect(recusaDoConvenio(base)).toBeNull();
    expect(recusaDoConvenio({ ...base, empresaBloqueada: true, forma: { tipo: "pix" } })).toBeNull();
  });
});

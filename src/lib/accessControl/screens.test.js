import { describe, expect, it } from "vitest";
import { resolverTelaAcesso } from "./screens.js";

describe("resolverTelaAcesso", () => {
  const cenarios = [
    {
      nome: "seção do admin Controle de acessos",
      entrada: { activeTab: "admin", adminSection: "controle-acessos" },
      chave: "admin.controle-acessos",
      rota: "/admin/controle-acessos",
      rotulo: /Controle/i,
    },
    {
      nome: "seção do admin Manutenção",
      entrada: { activeTab: "admin", adminSection: "manutencao" },
      chave: "admin.manutencao",
      rota: "/admin/manutencao",
      rotulo: "Manutenção",
    },
    {
      nome: "caixa (PDV)",
      entrada: { activeTab: "cashier" },
      chave: "cashier",
      rota: "/app/caixa",
    },
    {
      nome: "cozinha do operacional",
      entrada: { activeTab: "opmobile", opmobileTab: "cozinha" },
      chave: "opmobile.cozinha",
      rota: "/operacional/cozinha",
    },
    {
      nome: "painel da Cozinha, que mantém a rota antiga",
      entrada: { activeTab: "kitchen" },
      chave: "kitchen",
      rota: "/admin/cozinha",
      rotulo: "Cozinha",
    },
  ];

  it.each(cenarios)("identifica $nome", ({ entrada, chave, rota, rotulo }) => {
    const tela = resolverTelaAcesso(entrada);
    expect(tela.screenKey).toBe(chave);
    expect(tela.route).toBe(rota);
    if (rotulo instanceof RegExp) expect(tela.screenLabel).toMatch(rotulo);
    else if (rotulo) expect(tela.screenLabel).toBe(rotulo);
  });
});

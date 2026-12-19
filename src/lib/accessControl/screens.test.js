import { describe as grupo, expect as esperar, it as caso } from "vitest";
import { resolverTelaAcesso as resolverTela } from "./screens.js";

// Cada linha: estado da navegação -> chave, rota e (opcionalmente) rótulo da tela registrada no acesso.
const TELAS_ESPERADAS = [
  {
    descricao: "a seção Controle de acessos do admin",
    estado: { activeTab: "admin", adminSection: "controle-acessos" },
    chaveTela: "admin.controle-acessos",
    rotaTela: "/admin/controle-acessos",
    rotuloTela: /Controle/i,
  },
  {
    descricao: "a seção Manutenção do admin",
    estado: { activeTab: "admin", adminSection: "manutencao" },
    chaveTela: "admin.manutencao",
    rotaTela: "/admin/manutencao",
    rotuloTela: "Manutenção",
  },
  {
    descricao: "o caixa (PDV)",
    estado: { activeTab: "cashier" },
    chaveTela: "cashier",
    rotaTela: "/app/caixa",
  },
  {
    descricao: "a cozinha dentro do operacional",
    estado: { activeTab: "opmobile", opmobileTab: "cozinha" },
    chaveTela: "opmobile.cozinha",
    rotaTela: "/operacional/cozinha",
  },
  {
    descricao: "o painel da Cozinha, que guarda a rota antiga",
    estado: { activeTab: "kitchen" },
    chaveTela: "kitchen",
    rotaTela: "/admin/cozinha",
    rotuloTela: "Cozinha",
  },
];

grupo("resolução da tela registrada no controle de acesso", () => {
  caso.each(TELAS_ESPERADAS)("reconhece $descricao", ({ estado, chaveTela, rotaTela, rotuloTela }) => {
    const resultado = resolverTela(estado);
    esperar(resultado.screenKey).toBe(chaveTela);
    esperar(resultado.route).toBe(rotaTela);
    if (rotuloTela instanceof RegExp) esperar(resultado.screenLabel).toMatch(rotuloTela);
    else if (rotuloTela) esperar(resultado.screenLabel).toBe(rotuloTela);
  });
});

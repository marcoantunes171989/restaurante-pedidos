import { RELATORIOS_IDS } from "../lib/relatoriosNav";

// Metadados VISUAIS do submenu lateral de Resultados: os rótulos aparecem no
// menu e no título da tela. Ids, caminhos e slugs vêm só de
// src/lib/relatoriosNav.js (RELATORIOS_IDS) e nunca são duplicados aqui.
export const RELATORIOS_SUBMENU_LABELS = {
  canais: "Canais",
  clientes: "Clientes",
  cupom: "Pedidos e cupons",
  estoque: "Estoque",
  geral: "Visão geral",
  pdv: "PDV",
  permanencia: "Atendimento",
  quilo: "Quilo",
  satisfacao: "Satisfação",
  vendas: "Produtos",
};

// A ordem de exibição segue RELATORIOS_IDS.
export const RELATORIOS_SUBMENU_ITENS = Object.freeze(
  RELATORIOS_IDS.map((id) => Object.freeze({ id, label: RELATORIOS_SUBMENU_LABELS[id] })),
);

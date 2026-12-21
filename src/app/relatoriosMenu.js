import { RELATORIOS_IDS } from "../lib/relatoriosNav";

// Metadados VISUAIS do submenu lateral de Relatórios: os rótulos aparecem no
// menu e no título da tela. Ids, caminhos e slugs vêm só de
// src/lib/relatoriosNav.js (RELATORIOS_IDS) e nunca são duplicados aqui.
export const RELATORIOS_SUBMENU_LABELS = {
  geral: "Visão geral",
  vendas: "Vendas",
  canais: "Canais",
  quilo: "Vendas por quilo",
  cupom: "Cupom / Mesa / Comanda",
  estoque: "Estoque",
  clientes: "Clientes",
  permanencia: "Permanência",
  satisfacao: "Satisfação",
};

// A ordem de exibição segue RELATORIOS_IDS.
export const RELATORIOS_SUBMENU_ITENS = Object.freeze(
  RELATORIOS_IDS.map((id) => Object.freeze({ id, label: RELATORIOS_SUBMENU_LABELS[id] })),
);

// Cores e rótulos dos emblemas dos relatórios (status de estoque e classificação
// do cliente). Só usam a paleta oficial do projeto.
import { LARANJA, PETROLEO } from "../../lib/estilosAdmin.js";

// A sexta cor da paleta (#012E46) fica de fora: BadgeCupom tipo="fiscal" a usa
// à parte para o caso informativo (custo sem cadastro não é nível de estoque).
export const ESTOQUE_STATUS = {
  normal: { label: "Normal", cor: "#15803D" },
  atencao: { label: "Atenção", cor: LARANJA },
  critico: { label: "Crítico", cor: "#DC2626" },
  excesso: { label: "Excesso", cor: "#5591B0" },
  semMovimento: { label: "Sem movimento", cor: "#64748B" },
  semControle: { label: "Sem controle", cor: "#5B6472" },
};

// Classificação por valor e situação comportamental do cliente. Ouro, prata e
// bronze são aproximações dentro da paleta (não há dourado nem prateado nela).
export const CLIENTE_TIER = {
  vip: { label: "VIP", cor: "#8B5CF6" },
  ouro: { label: "Ouro", cor: LARANJA },
  prata: { label: "Prata", cor: "#64748B" },
  bronze: { label: "Bronze", cor: "#334155" },
};

export const CLIENTE_STATUS = {
  novo: { label: "Novo", cor: PETROLEO },
  recorrente: { label: "Recorrente", cor: "#15803D" },
  recuperado: { label: "Recuperado", cor: "#2A6F92" },
  risco: { label: "Em risco", cor: LARANJA },
  inativo: { label: "Inativo", cor: "#DC2626" },
  ativo: { label: "Ativo", cor: "#5591B0" },
  semDados: { label: "—", cor: "#667085" },
};

// Cor do indicador de score de relacionamento (0–100) por classificação.
export const SCORE_CLASSIFICACAO_CORES = {
  VIP: "#8B5CF6", Frequente: "#15803D", "Em crescimento": "#012E46", "Em risco": "#F38525", Inativo: "#DC2626",
};

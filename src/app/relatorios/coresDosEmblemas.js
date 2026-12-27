// Cores e rótulos dos emblemas dos relatórios (status de estoque e classificação
// do cliente). Só usam a paleta oficial do projeto.
import { LARANJA, PETROLEO } from "../../lib/estilosAdmin.js";

// A sexta cor da paleta (#012E46) fica de fora: BadgeCupom tipo="fiscal" a usa
// à parte para o caso informativo (custo sem cadastro não é nível de estoque).
export const ESTOQUE_STATUS = {
  normal: { label: "Normal", cor: "#2F9E52" },
  atencao: { label: "Atenção", cor: LARANJA },
  critico: { label: "Crítico", cor: "#C81E4A" },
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
  recorrente: { label: "Recorrente", cor: "#2F9E52" },
  recuperado: { label: "Recuperado", cor: "#2A6F92" },
  risco: { label: "Em risco", cor: LARANJA },
  inativo: { label: "Inativo", cor: "#C81E4A" },
  ativo: { label: "Ativo", cor: "#5591B0" },
  semDados: { label: "—", cor: "#667085" },
};

// Cor do indicador de score de relacionamento (0–100) por classificação.
export const SCORE_CLASSIFICACAO_CORES = {
  VIP: "#8B5CF6", Frequente: "#2F9E52", "Em crescimento": "#012E46", "Em risco": "#F38525", Inativo: "#C81E4A",
};


// Preto ou branco: o que tiver mais contraste com o fundo (luminância WCAG).
// Usado dentro de segmentos coloridos por style inline, onde o remapeamento
// global de .text-white não se aplica.
export function corTextoContraste(hex) {
  const h = String(hex || "").replace("#", "");
  if (h.length < 6) return "#FFFFFF";
  const [r, g, b] = [0, 2, 4].map((i) => {
    const canal = parseInt(h.slice(i, i + 2), 16) / 255;
    return canal <= 0.04045 ? canal / 12.92 : ((canal + 0.055) / 1.055) ** 2.4;
  });
  const luminancia = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminancia > 0.183 ? "#111111" : "#FFFFFF"; // 0,183: onde os dois empatam em 4,5:1
}

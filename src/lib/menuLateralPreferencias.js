// ════════════════════════════════════════════════════════════
//  Preferência do menu lateral do painel (salva neste navegador):
//   • recolhido — no computador, o menu vira uma faixa estreita só com ícones.
//                 Padrão: false (menu aberto, com os grupos sempre visíveis).
// ════════════════════════════════════════════════════════════
import { useCallback, useState } from "react";

export const CHAVE_MENU_RECOLHIDO = "pp.menu.recolhido";

function armazenamento() {
  try { return typeof window !== "undefined" ? window.localStorage : null; } catch { return null; }
}

/** Lê um booleano salvo; usa o padrão se não houver (ou se o navegador bloquear). */
export function lerPreferencia(chave, padrao) {
  const v = armazenamento()?.getItem(chave);
  return v === "1" ? true : v === "0" ? false : padrao;
}

export function salvarPreferencia(chave, valor) {
  try { armazenamento()?.setItem(chave, valor ? "1" : "0"); } catch { /* navegador sem armazenamento: só não lembra */ }
}

/** Hook: { recolhido, alternarRecolhido }. */
export function usePreferenciasMenu() {
  const [recolhido, setRecolhido] = useState(() => lerPreferencia(CHAVE_MENU_RECOLHIDO, false));
  const alternarRecolhido = useCallback(() => setRecolhido((v) => { salvarPreferencia(CHAVE_MENU_RECOLHIDO, !v); return !v; }), []);
  return { recolhido, alternarRecolhido };
}

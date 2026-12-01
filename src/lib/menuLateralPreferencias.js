// ════════════════════════════════════════════════════════════
//  Preferências do menu lateral do painel (salvas neste navegador):
//   • fixo      — grupos ficam abertos (não recolhem sozinhos ao abrir outro).
//                 Padrão: true.
//   • recolhido — no computador, o menu vira uma faixa estreita só com ícones.
//                 Padrão: false.
// ════════════════════════════════════════════════════════════
import { useCallback, useState } from "react";

export const CHAVE_MENU_FIXO = "pp.menu.fixo";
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

/**
 * Grupos abertos do menu.
 *  - fixo: abrir/fechar um grupo não mexe nos outros; o grupo da tela atual sempre fica aberto.
 *  - não fixo: só um grupo aberto por vez (acordeão).
 */
export function alternarGrupo(abertos, grupo, fixo) {
  const atual = new Set(abertos);
  if (fixo) {
    if (atual.has(grupo)) atual.delete(grupo); else atual.add(grupo);
    return atual;
  }
  return atual.has(grupo) ? new Set() : new Set([grupo]);
}

/** Garante o grupo da tela atual aberto (no acordeão, ele passa a ser o único). */
export function abrirGrupoAtivo(abertos, grupoAtivo, fixo) {
  if (!grupoAtivo) return new Set(abertos);
  if (!fixo) return new Set([grupoAtivo]);
  const atual = new Set(abertos);
  atual.add(grupoAtivo);
  return atual;
}

/** Hook: { fixo, alternarFixo, recolhido, alternarRecolhido }. */
export function usePreferenciasMenu() {
  const [fixo, setFixo] = useState(() => lerPreferencia(CHAVE_MENU_FIXO, true));
  const [recolhido, setRecolhido] = useState(() => lerPreferencia(CHAVE_MENU_RECOLHIDO, false));
  const alternarFixo = useCallback(() => setFixo((v) => { salvarPreferencia(CHAVE_MENU_FIXO, !v); return !v; }), []);
  const alternarRecolhido = useCallback(() => setRecolhido((v) => { salvarPreferencia(CHAVE_MENU_RECOLHIDO, !v); return !v; }), []);
  return { fixo, alternarFixo, recolhido, alternarRecolhido };
}

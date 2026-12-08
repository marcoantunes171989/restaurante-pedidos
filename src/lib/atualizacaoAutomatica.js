// Atualização AUTOMÁTICA e SEGURA de telas abertas há muito tempo (caixa, celular/PWA).
//
// Problema real (07/12/2026): um iPhone com o caixa aberto há horas lançou "Refeição por kg" como 1 unidade
// sem pesar, porque rodava um código antigo — a correção já estava publicada. O navegador só troca o código
// ao recarregar. Aqui a tela que pode se atualizar sozinha (o caixa) faz isso, mas SÓ quando é seguro:
//   1. há versão nova publicada;
//   2. não há venda em andamento (conta aberta no pagamento, pagamento parcial, cupom, janela aberta…);
//   3. ninguém mexeu na tela há um tempo (ocioso);
//   4. uma contagem regressiva visível termina sem ninguém tocar na tela.
// Qualquer toque/tecla ou venda começando no meio da contagem cancela (volta a esperar).
// Proteção contra laço: se já recarregou para a versão X e continua antiga (cache/CDN atrasado),
// não recarrega sozinha de novo para X por 10 minutos — fica só o aviso com o botão.

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { forcarAtualizacaoApp } from "./versaoApp.js";

export const OCIOSO_MS = 20 * 1000;
export const CONTAGEM_SEG = 15;
export const ESPERA_REPETIR_MS = 10 * 60 * 1000;
const CHAVE_TENTATIVA = "pp_auto_atualizacao";

/**
 * Decide o estado da atualização automática (função pura).
 * @returns {"nada"|"aguardando"|"pronto"} nada = sem versão nova ou automático suspenso;
 *   aguardando = há versão nova mas não é seguro agora; pronto = pode iniciar a contagem.
 */
export function decidirAtualizacao({ desatualizada, emAndamento, inativoMs, ociosoMs = OCIOSO_MS, suspensa = false }) {
  if (!desatualizada) return "nada";
  if (emAndamento || suspensa) return "aguardando";
  if (inativoMs < ociosoMs) return "aguardando";
  return "pronto";
}

/** Já tentamos recarregar sozinhos para esta versão há pouco tempo? (evita recarregar em laço) */
export function tentativaRecente(publicada, agora = Date.now(), armazenamento = sessaoSegura()) {
  try {
    const t = JSON.parse(armazenamento?.getItem(CHAVE_TENTATIVA) || "null");
    return !!t && t.versao === publicada && agora - Number(t.em || 0) < ESPERA_REPETIR_MS;
  } catch { return false; }
}

export function registrarTentativa(publicada, agora = Date.now(), armazenamento = sessaoSegura()) {
  try { armazenamento?.setItem(CHAVE_TENTATIVA, JSON.stringify({ versao: publicada, em: agora })); } catch { /* sem sessionStorage: segue sem a proteção */ }
}

function sessaoSegura() {
  try { return typeof sessionStorage !== "undefined" ? sessionStorage : null; } catch { return null; }
}

// ── Telas com aviso próprio ─────────────────────────────────────────────
// O aviso geral (AvisoVersaoNova, no main.jsx) some enquanto uma tela que tem o seu próprio
// (o caixa) estiver aberta — para não aparecerem dois avisos.
let telasComAvisoProprio = 0;
const ouvintes = new Set();
const avisar = () => ouvintes.forEach((f) => f());
export function registrarAvisoProprio() {
  telasComAvisoProprio += 1; avisar();
  let ativo = true;
  return () => { if (!ativo) return; ativo = false; telasComAvisoProprio -= 1; avisar(); };
}
export function useHaAvisoProprio() {
  return useSyncExternalStore(
    (f) => { ouvintes.add(f); return () => ouvintes.delete(f); },
    () => telasComAvisoProprio > 0,
    () => false,
  );
}

const EVENTOS_ATIVIDADE = ["pointerdown", "keydown", "touchstart", "wheel", "input"];

/**
 * Atualização automática segura para uma tela (o caixa).
 * @param {{ desatualizada: boolean, publicada: string|null, emAndamento: boolean,
 *   ociosoMs?: number, contagemSeg?: number, atualizar?: () => void }} p
 * @returns {{ estado: "nada"|"aguardando"|"contagem", segundos: number, suspensa: boolean, atualizarAgora: () => void }}
 */
export function useAtualizacaoAutomatica({ desatualizada, publicada, emAndamento, ociosoMs = OCIOSO_MS, contagemSeg = CONTAGEM_SEG, atualizar = forcarAtualizacaoApp }) {
  const [agora, setAgora] = useState(() => Date.now());
  const [ultimaAtividade, setUltimaAtividade] = useState(() => Date.now());
  const [fim, setFim] = useState(null); // quando a contagem regressiva termina (null = sem contagem)
  const disparou = useRef(false);
  const atualizarRef = useRef(atualizar);
  useEffect(() => { atualizarRef.current = atualizar; }, [atualizar]);

  // Relógio (só enquanto há versão nova) + atividade do operador: toque/tecla zera o "ocioso"
  // e cancela uma contagem em curso.
  useEffect(() => {
    if (!desatualizada) return undefined;
    const aplicar = () => { const t = Date.now(); setUltimaAtividade(t); setAgora(t); setFim(null); };
    // Escuta na captura (nada escapa, nem com stopPropagation), mas aplica DEPOIS do evento: atualizar
    // o estado no meio do evento fazia o React re-renderizar antes do onChange e apagar o que o
    // operador digitava (achado no teste e2e em Chromium e WebKit).
    const pendentes = new Set();
    const marcar = () => { const id = setTimeout(() => { pendentes.delete(id); aplicar(); }, 0); pendentes.add(id); };
    EVENTOS_ATIVIDADE.forEach((ev) => window.addEventListener(ev, marcar, { capture: true, passive: true }));
    // O "ocioso" começa a contar quando a versão nova é percebida (antes disso não escutamos a tela).
    marcar();
    const iv = setInterval(() => setAgora(Date.now()), 1000);
    return () => {
      EVENTOS_ATIVIDADE.forEach((ev) => window.removeEventListener(ev, marcar, { capture: true }));
      pendentes.forEach(clearTimeout);
      clearInterval(iv);
    };
  }, [desatualizada]);

  const suspensa = !!desatualizada && tentativaRecente(publicada, agora);
  const decisao = decidirAtualizacao({ desatualizada, emAndamento, inativoMs: agora - ultimaAtividade, ociosoMs, suspensa });

  // Liga/desliga a contagem conforme a decisão (no próximo tique, fora do render).
  useEffect(() => {
    const t = setTimeout(() => setFim(decisao === "pronto" ? (f) => f ?? Date.now() + contagemSeg * 1000 : null), 0);
    return () => clearTimeout(t);
  }, [decisao, contagemSeg]);
  // Contagem só vale enquanto a decisão continuar "pronto": venda começando no meio cancela na hora.
  const contando = decisao === "pronto" && fim != null;

  // Fim da contagem: recarrega uma única vez para esta versão.
  useEffect(() => {
    if (!contando || agora < fim || disparou.current) return;
    disparou.current = true;
    registrarTentativa(publicada);
    atualizarRef.current();
  }, [contando, fim, agora, publicada]);

  const segundos = !contando ? contagemSeg : Math.max(0, Math.ceil((fim - agora) / 1000));
  const estado = decisao === "nada" ? "nada" : (contando ? "contagem" : "aguardando");
  const atualizarAgora = () => { registrarTentativa(publicada); atualizarRef.current(); };
  return { estado, segundos, suspensa, atualizarAgora };
}

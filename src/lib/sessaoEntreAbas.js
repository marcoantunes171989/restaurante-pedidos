// ── Login compartilhado entre abas do mesmo navegador ─────────────────────
// O app só considera a aba logada quando existe o marcador PRÓPRIO da aba
// (`pp_sessao_ativa`, em sessionStorage). sessionStorage é por aba: uma aba
// NOVA (Ctrl+clique, "abrir em nova aba", digitar a URL) nasce sem ele — e o
// App tratava o JWT do Supabase (localStorage, compartilhado) como "órfão" e
// fazia signOut, derrubando também as abas que estavam logadas.
//
// Regra: a sessão vale enquanto existir ao menos uma aba do sistema aberta.
// - Aba nova sem marcador pergunta às outras abas (BroadcastChannel, só mesma
//   origem) se alguém está logado; a primeira que responder entrega os
//   marcadores da aba (ativa + e-mail + token da sessão de acesso). Nada de
//   token do Supabase trafega: o JWT já está no armazenamento do supabase-js.
// - Ninguém responde em `tempoMs` → segue o fluxo atual (tela de login e
//   limpeza do JWT órfão). É o caso "todas as abas foram fechadas".
// - Sair numa aba avisa as outras, que apagam os próprios marcadores (o
//   vigia da sessão do App completa a saída na tela).
// Nada é gravado em localStorage nem em URL por este módulo.

import { ACCESS_SESSION_KEY } from "./accessControl/constants.js";

export const NOME_CANAL_SESSAO = "pp_sessao_entre_abas";
export const CHAVE_ATIVA = "pp_sessao_ativa";
export const CHAVE_EMAIL = "pp_sessao_email";
export const TEMPO_ESPERA_SESSAO_MS = 500;

// Chave padrão do supabase-js v2: `sb-<projeto>-auth-token`.
const RE_CHAVE_JWT = /^sb-.+-auth-token$/;

function ler(storage, chave) {
  try { return storage?.getItem(chave) ?? null; } catch { return null; }
}
function gravar(storage, chave, valor) {
  try {
    if (valor == null || valor === "") storage?.removeItem(chave);
    else storage?.setItem(chave, String(valor));
  } catch { /* armazenamento indisponível */ }
}

/** Marcadores desta aba, ou null se ela não estiver logada. */
export function lerSessaoDaAba(storage) {
  if (ler(storage, CHAVE_ATIVA) !== "1") return null;
  const email = String(ler(storage, CHAVE_EMAIL) || "").trim().toLowerCase();
  if (!email) return null;
  return { email, tokenAcesso: ler(storage, ACCESS_SESSION_KEY) || null };
}

/** Existe JWT do Supabase guardado neste navegador (alguma aba pode estar logada)? */
export function haJwtNoNavegador(local) {
  try {
    if (!local) return false;
    for (let i = 0; i < local.length; i++) {
      const k = local.key(i);
      if (k && RE_CHAVE_JWT.test(k) && local.getItem(k)) return true;
    }
  } catch { /* localStorage indisponível */ }
  return false;
}

function novoId() {
  try { if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID(); } catch { /* ignore */ }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function valida(sessao) {
  return !!sessao && typeof sessao.email === "string" && sessao.email.includes("@")
    && (sessao.tokenAcesso == null || typeof sessao.tokenAcesso === "string");
}

/**
 * @param {object} deps
 * @param {{postMessage: Function, addEventListener: Function, removeEventListener: Function, close?: Function}|null} deps.canal
 * @param {Storage} deps.sessao sessionStorage desta aba
 * @param {Storage} deps.local localStorage (só para saber se existe JWT)
 * @param {number} [deps.tempoMs]
 */
export function criarSessaoEntreAbas({ canal, sessao, local, tempoMs = TEMPO_ESPERA_SESSAO_MS }) {
  const esperas = new Map();
  let aoSair = null;

  function aoMensagem(ev) {
    const msg = ev?.data;
    if (!msg || typeof msg !== "object") return;
    if (msg.tipo === "pedido" && typeof msg.id === "string") {
      const minha = lerSessaoDaAba(sessao);
      if (minha) canal.postMessage({ tipo: "resposta", id: msg.id, sessao: minha });
      return;
    }
    if (msg.tipo === "resposta" && esperas.has(msg.id)) {
      if (!valida(msg.sessao)) return;
      const concluir = esperas.get(msg.id);
      esperas.delete(msg.id);
      concluir(msg.sessao);
      return;
    }
    if (msg.tipo === "sair") {
      gravar(sessao, CHAVE_ATIVA, null);
      gravar(sessao, CHAVE_EMAIL, null);
      try { aoSair?.(); } catch { /* ignore */ }
    }
  }
  canal?.addEventListener("message", aoMensagem);

  return {
    /**
     * Garante os marcadores desta aba. true = aba logada (já estava, ou outra
     * aba entregou a sessão); false = nenhuma aba logada respondeu.
     */
    async recuperarSessao() {
      if (lerSessaoDaAba(sessao)) return true;
      if (!canal || !haJwtNoNavegador(local)) return false;
      const id = novoId();
      const recebida = await new Promise((resolve) => {
        const timer = setTimeout(() => { esperas.delete(id); resolve(null); }, tempoMs);
        esperas.set(id, (s) => { clearTimeout(timer); resolve(s); });
        try { canal.postMessage({ tipo: "pedido", id }); } catch { clearTimeout(timer); esperas.delete(id); resolve(null); }
      });
      if (!recebida) return false;
      gravar(sessao, ACCESS_SESSION_KEY, recebida.tokenAcesso);
      gravar(sessao, CHAVE_EMAIL, recebida.email);
      gravar(sessao, CHAVE_ATIVA, "1");
      return true;
    },
    /** Avisa as outras abas que o usuário saiu. */
    avisarSaida() {
      try { canal?.postMessage({ tipo: "sair" }); } catch { /* ignore */ }
    },
    /** Callback opcional quando OUTRA aba sair. */
    aoSairEmOutraAba(fn) { aoSair = fn; },
    fechar() {
      canal?.removeEventListener("message", aoMensagem);
      try { canal?.close?.(); } catch { /* ignore */ }
      esperas.clear();
    },
  };
}

// Instância única por aba: o mesmo objeto de canal posta e escuta, então a aba
// nunca recebe as próprias mensagens.
let instancia = null;
export function sessaoEntreAbas() {
  if (instancia) return instancia;
  let canal = null;
  try { if (typeof BroadcastChannel !== "undefined") canal = new BroadcastChannel(NOME_CANAL_SESSAO); } catch { canal = null; }
  // Só existe no Node (testes): não segura o processo aberto.
  try { canal?.unref?.(); } catch { /* ignore */ }
  let sessao = null;
  let local = null;
  try { sessao = window.sessionStorage; } catch { /* bloqueado */ }
  try { local = window.localStorage; } catch { /* bloqueado */ }
  instancia = criarSessaoEntreAbas({ canal, sessao, local });
  return instancia;
}

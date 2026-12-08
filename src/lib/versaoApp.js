// Versão do sistema que está rodando NESTA aba x versão publicada agora.
// Uma aba do caixa aberta o dia todo continua com o código antigo na memória (o navegador só troca ao recarregar): correções
// publicadas depois (ex.: emissão da nota) não chegam até alguém recarregar. Aqui a aba descobre isso sozinha.

/** Versão (commit de 7 caracteres) carimbada no build desta aba; "local" fora do build. */
export function versaoRodando() {
  return typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : "local";
}

/** Lê a versão publicada no /sw.js (sempre sem cache). Devolve null se não conseguir ler. */
export async function versaoPublicada(fetchFn = (...a) => globalThis.fetch(...a)) {
  try {
    const r = await fetchFn("/sw.js", { cache: "no-store" });
    const t = await r.text();
    const m = /APP_VERSION\s*=\s*"([^"]+)"/.exec(t);
    return m && m[1] && m[1] !== "__APP_VERSION__" ? m[1] : null;
  } catch { return null; }
}

/** Há versão mais nova publicada do que a desta aba? ("local" nunca acusa, para não incomodar em desenvolvimento.) */
export function versaoDesatualizada(rodando, publicada) {
  return !!rodando && rodando !== "local" && !!publicada && rodando !== publicada;
}

// ── "Sistema atualizado" depois da recarga ──────────────────────────────
// Antes de recarregar, guarda de qual versão a aba saiu; ao abrir de novo, se a versão mudou, a tela
// mostra por alguns segundos que atualizou (quem não estava olhando entende o que aconteceu).
const CHAVE_ATUALIZADO = "pp_atualizado_de";
const VALIDADE_ATUALIZADO_MS = 10 * 60 * 1000;
function sessao() { try { return typeof sessionStorage !== "undefined" ? sessionStorage : null; } catch { return null; } }

export function marcarAtualizacao(de = versaoRodando(), agora = Date.now(), armazenamento = sessao()) {
  try { armazenamento?.setItem(CHAVE_ATUALIZADO, JSON.stringify({ de, em: agora })); } catch { /* sem sessionStorage: só não mostra o aviso */ }
}

/** { de, para } se esta aba acabou de recarregar numa versão diferente; null caso contrário. Não apaga a marca. */
export function atualizacaoConcluida(rodando = versaoRodando(), agora = Date.now(), armazenamento = sessao()) {
  try {
    const m = JSON.parse(armazenamento?.getItem(CHAVE_ATUALIZADO) || "null");
    if (!m || !m.de || rodando === "local" || rodando === m.de) return null;
    if (agora - Number(m.em || 0) > VALIDADE_ATUALIZADO_MS) return null;
    return { de: m.de, para: rodando };
  } catch { return null; }
}

export function esquecerAtualizacao(armazenamento = sessao()) {
  try { armazenamento?.removeItem(CHAVE_ATUALIZADO); } catch { /* nada a fazer */ }
}

/**
 * Força esta aba a buscar a versão mais nova: avisa o Service Worker em espera para assumir
 * (SKIP_WAITING), apaga os caches dele e recarrega. Sem isso, um SW "esperando" só assume sozinho
 * quando TODAS as abas da versão antiga fecharem — então um F5/recarregar comum pode continuar
 * mostrando correções velhas enquanto a aba ficar aberta.
 */
export async function forcarAtualizacaoApp() {
  marcarAtualizacao();
  try {
    const reg = await navigator.serviceWorker?.getRegistration?.();
    if (reg?.waiting) reg.waiting.postMessage({ type: "SKIP_WAITING" });
    if ("caches" in window) {
      const chaves = await caches.keys();
      await Promise.all(chaves.map((k) => caches.delete(k)));
    }
  } catch { /* o recarregamento ainda funciona sem cache/SW */ }
  const url = new URL(window.location.href);
  url.searchParams.set("atualizar", Date.now().toString());
  window.location.replace(url.toString());
}

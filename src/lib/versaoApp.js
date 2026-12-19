// Versão do sistema rodando NESTA aba x versão publicada agora.
//
// Uma aba do caixa aberta o dia inteiro continua com o código antigo na memória
// (o navegador só troca ao recarregar), então correções publicadas depois (como
// a emissão da nota) não chegam até alguém recarregar. Este módulo faz a aba
// descobrir isso sozinha.

/** Versão (commit de 7 caracteres) carimbada no build desta aba; "local" fora do build. */
export function versaoRodando() {
  return typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : "local";
}

/** Versão publicada, lida do /sw.js sem cache; null se não for possível ler. */
export async function versaoPublicada(fetchFn = (...args) => globalThis.fetch(...args)) {
  try {
    const resposta = await fetchFn("/sw.js", { cache: "no-store" });
    const texto = await resposta.text();
    const achado = /APP_VERSION\s*=\s*"([^"]+)"/.exec(texto);
    return achado && achado[1] && achado[1] !== "__APP_VERSION__" ? achado[1] : null;
  } catch {
    return null;
  }
}

/** Há versão mais nova publicada do que a desta aba? ("local" nunca acusa, para não incomodar no desenvolvimento.) */
export function versaoDesatualizada(rodando, publicada) {
  return !!rodando && rodando !== "local" && !!publicada && rodando !== publicada;
}

// ── "Sistema atualizado" depois da recarga ──────────────────────────────
// Antes de recarregar, a aba guarda de qual versão saiu. Ao abrir de novo, se a
// versão mudou, a tela avisa por alguns segundos que atualizou, para quem não
// estava olhando entender o que aconteceu.
const CHAVE_ATUALIZADO = "pp_atualizado_de";
const VALIDADE_ATUALIZADO_MS = 10 * 60 * 1000;

function sessao() {
  try {
    return typeof sessionStorage !== "undefined" ? sessionStorage : null;
  } catch {
    return null;
  }
}

export function marcarAtualizacao(de = versaoRodando(), agora = Date.now(), armazenamento = sessao()) {
  try {
    armazenamento?.setItem(CHAVE_ATUALIZADO, JSON.stringify({ de, em: agora }));
  } catch {
    /* sem sessionStorage, o aviso simplesmente não aparece */
  }
}

/** { de, para } se esta aba acabou de recarregar numa versão diferente; null caso contrário. Não apaga a marca. */
export function atualizacaoConcluida(rodando = versaoRodando(), agora = Date.now(), armazenamento = sessao()) {
  try {
    const marca = JSON.parse(armazenamento?.getItem(CHAVE_ATUALIZADO) || "null");
    if (!marca || !marca.de || rodando === "local" || rodando === marca.de) return null;
    if (agora - Number(marca.em || 0) > VALIDADE_ATUALIZADO_MS) return null;
    return { de: marca.de, para: rodando };
  } catch {
    return null;
  }
}

export function esquecerAtualizacao(armazenamento = sessao()) {
  try {
    armazenamento?.removeItem(CHAVE_ATUALIZADO);
  } catch {
    /* nada a fazer */
  }
}

// Força esta aba a buscar a versão mais nova: manda o Service Worker em espera assumir
// (SKIP_WAITING), apaga os caches dele e recarrega. Sem isso, um SW "esperando" só
// assume sozinho quando TODAS as abas da versão antiga fecham, e um F5 comum pode
// continuar mostrando correções velhas enquanto a aba ficar aberta.
async function limparServiceWorkerECaches() {
  const registro = await navigator.serviceWorker?.getRegistration?.();
  registro?.waiting?.postMessage({ type: "SKIP_WAITING" });
  if (!("caches" in window)) return;
  const nomes = await caches.keys();
  await Promise.all(nomes.map((nome) => caches.delete(nome)));
}

export async function forcarAtualizacaoApp() {
  marcarAtualizacao();
  // O recarregamento ainda funciona sem cache nem SW: falhas aqui são ignoradas.
  await limparServiceWorkerECaches().catch(() => {});
  const endereco = new URL(window.location.href);
  endereco.searchParams.set("atualizar", Date.now().toString());
  window.location.replace(endereco.toString());
}

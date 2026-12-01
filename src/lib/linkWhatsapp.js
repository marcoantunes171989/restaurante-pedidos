// ════════════════════════════════════════════════════════════
//  Link curto do cardápio enviado pelo WhatsApp: /c/<PREFIXO>/<código>
//
//  Ao abrir, avisa a Edge Function whatsapp-evolution (acao "link_aberto")
//  que o cliente daquela conversa abriu o cardápio — a IA usa isso para não
//  insistir no link — e redireciona para /cardapio?e=<PREFIXO>. A prévia do
//  WhatsApp (robô que busca a página sem executar JavaScript) não conta.
//  Se o aviso falhar, o cliente vai para o cardápio do mesmo jeito.
// ════════════════════════════════════════════════════════════

const ROTA = /^\/c\/([A-Za-z0-9_-]{1,20})\/([A-Za-z0-9]{6,16})\/?$/;

/** { prefixo, codigo } ou null se a URL não for um link curto do WhatsApp. */
export function linkWhatsappDaUrl(pathname) {
  const m = ROTA.exec(String(pathname || ""));
  return m ? { prefixo: m[1], codigo: m[2] } : null;
}

export function destinoDoLink({ prefixo }) {
  return `/cardapio?e=${encodeURIComponent(prefixo)}`;
}

/** Registra a abertura (até 2,5 s) e vai para o cardápio. */
export async function abrirLinkWhatsapp(link, {
  url = import.meta.env.VITE_SUPABASE_URL,
  chave = import.meta.env.VITE_SUPABASE_ANON_KEY,
  fetchFn = typeof fetch === "function" ? fetch : null,
  ir = (destino) => window.location.replace(destino),
  limiteMs = 2500,
} = {}) {
  try {
    if (fetchFn && url && chave) {
      const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
      const t = ctrl ? setTimeout(() => ctrl.abort(), limiteMs) : null;
      await fetchFn(`${String(url).replace(/\/+$/, "")}/functions/v1/whatsapp-evolution`, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: chave, Authorization: `Bearer ${chave}` },
        body: JSON.stringify({ acao: "link_aberto", codigo: link.codigo }),
        ...(ctrl ? { signal: ctrl.signal } : {}),
      }).catch(() => null);
      if (t) clearTimeout(t);
    }
  } finally {
    ir(destinoDoLink(link));
  }
}

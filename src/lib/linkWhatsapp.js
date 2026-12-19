// Link curto do cardápio enviado pelo WhatsApp: /c/<PREFIXO>/<código>.
//
// Ao abrir, a página avisa a Edge Function whatsapp-evolution (acao
// "link_aberto") que o cliente da conversa abriu o cardápio, para a IA não
// insistir no link, e redireciona para /cardapio?e=<PREFIXO>. A prévia do
// WhatsApp (um robô que busca a página sem executar JavaScript) não conta. Se
// o aviso falhar, o cliente chega ao cardápio do mesmo jeito.

// /c/<prefixo>/<código>, com barra final opcional.
const ROTA_LINK_CURTO = /^\/c\/([A-Za-z0-9_-]{1,20})\/([A-Za-z0-9]{6,16})\/?$/;

/** { prefixo, codigo }, ou null se a URL não for um link curto do WhatsApp. */
export function linkWhatsappDaUrl(pathname) {
  const encontrado = ROTA_LINK_CURTO.exec(String(pathname || ""));
  return encontrado ? { prefixo: encontrado[1], codigo: encontrado[2] } : null;
}

export function destinoDoLink({ prefixo }) {
  return `/cardapio?e=${encodeURIComponent(prefixo)}`;
}

/** Registra a abertura (esperando no máximo `limiteMs`) e segue para o cardápio. */
export async function abrirLinkWhatsapp(
  link,
  {
    url = import.meta.env.VITE_SUPABASE_URL,
    chave = import.meta.env.VITE_SUPABASE_ANON_KEY,
    fetchFn = typeof fetch === "function" ? fetch : null,
    ir = (destino) => window.location.replace(destino),
    limiteMs = 2500,
  } = {},
) {
  try {
    if (fetchFn && url && chave) {
      const controle = typeof AbortController !== "undefined" ? new AbortController() : null;
      const cronometro = controle ? setTimeout(() => controle.abort(), limiteMs) : null;
      const endereco = `${String(url).replace(/\/+$/, "")}/functions/v1/whatsapp-evolution`;
      await fetchFn(endereco, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: chave, Authorization: `Bearer ${chave}` },
        body: JSON.stringify({ acao: "link_aberto", codigo: link.codigo }),
        ...(controle ? { signal: controle.signal } : {}),
      }).catch(() => null);
      if (cronometro) clearTimeout(cronometro);
    }
  } finally {
    // Aconteça o que acontecer com o aviso, o cliente segue para o cardápio.
    ir(destinoDoLink(link));
  }
}

// Link curto do cardápio enviado pelo WhatsApp: /c/<PREFIXO>/<código>.
//
// Ao abrir, a página avisa a Edge Function whatsapp-evolution (acao
// "link_aberto") que o cliente da conversa abriu o cardápio, para a IA não
// insistir no link, e redireciona para /cardapio?e=<PREFIXO>. A prévia do
// WhatsApp (um robô que busca a página sem executar JavaScript) não conta. Se
// o aviso falhar, o cliente chega ao cardápio do mesmo jeito.

// /c/<prefixo>/<código>, com barra final opcional.
const ROTA_LINK_CURTO = /^\/c\/([A-Za-z0-9_-]{1,20})\/([A-Za-z0-9]{6,16})\/?$/;

// Se a URL for um link curto do WhatsApp devolve { prefixo, codigo }; senão, null.
export function linkWhatsappDaUrl(pathname) {
  const partes = ROTA_LINK_CURTO.exec(String(pathname || ""));
  if (partes === null) return null;
  const [, prefixo, codigo] = partes;
  return { prefixo, codigo };
}

export const destinoDoLink = ({ prefixo }) => `/cardapio?e=${encodeURIComponent(prefixo)}`;

// Dependências padrão do navegador, trocáveis nos testes.
const padroesDoNavegador = () => ({
  url: import.meta.env.VITE_SUPABASE_URL,
  chave: import.meta.env.VITE_SUPABASE_ANON_KEY,
  fetchFn: typeof fetch === "function" ? fetch : null,
  ir: (destino) => window.location.replace(destino),
  limiteMs: 2500,
});

// Avisa a Edge Function da abertura, esperando no máximo `limiteMs`.
async function avisarAbertura(link, { url, chave, fetchFn, limiteMs }) {
  if (!(fetchFn && url && chave)) return;
  const controle = typeof AbortController === "undefined" ? null : new AbortController();
  const cronometro = controle ? setTimeout(() => controle.abort(), limiteMs) : null;
  const endereco = `${String(url).replace(/\/+$/, "")}/functions/v1/whatsapp-evolution`;
  const cabecalhos = { "Content-Type": "application/json", apikey: chave, Authorization: `Bearer ${chave}` };
  const corpo = JSON.stringify({ acao: "link_aberto", codigo: link.codigo });
  const sinalDeCancelamento = controle ? { signal: controle.signal } : {};
  const requisicao = { method: "POST", headers: cabecalhos, body: corpo, ...sinalDeCancelamento };
  await fetchFn(endereco, requisicao).catch(() => null);
  if (cronometro) clearTimeout(cronometro);
}

// Registra a abertura e segue para o cardápio.
export async function abrirLinkWhatsapp(link, opcoes = {}) {
  // Só o que não veio (undefined) cai no padrão.
  const config = Object.fromEntries(
    Object.entries(padroesDoNavegador()).map(([nome, padrao]) => [nome, opcoes[nome] === undefined ? padrao : opcoes[nome]]),
  );
  try {
    const avisoEnviado = avisarAbertura(link, config);
    await avisoEnviado;
  } finally {
    // Aconteça o que acontecer com o aviso, o cliente segue para o cardápio.
    config.ir(destinoDoLink(link));
  }
}

// ════════════════════════════════════════════════════════════
//  Transcrição de áudio do WhatsApp (fala → texto).
//
//  A IA de atendimento (Claude) não ouve áudio; a transcrição é feita por um
//  serviço de fala-para-texto compatível com a API de transcrição da OpenAI
//  (Whisper). Padrão do Pedido Prime: Whisper rodando no servidor da loja
//  (container "speaches" ao lado da Evolution, publicado no Tailscale Funnel
//  em /stt) — segredos STT_URL, STT_API_KEY e STT_MODELO. Alternativa: a
//  própria OpenAI (só OPENAI_API_KEY).
//  Sem a chave, o atendimento pede gentilmente para o cliente escrever.
// ════════════════════════════════════════════════════════════

export const STT_URL_PADRAO = "https://api.openai.com/v1/audio/transcriptions";
export const STT_MODELO_PADRAO = "whisper-1";

function extensao(mimetype) {
  const m = String(mimetype || "").toLowerCase();
  if (m.includes("ogg") || m.includes("opus")) return "ogg";
  if (m.includes("mpeg") || m.includes("mp3")) return "mp3";
  if (m.includes("mp4") || m.includes("m4a") || m.includes("aac")) return "m4a";
  if (m.includes("wav")) return "wav";
  if (m.includes("webm")) return "webm";
  return "ogg";
}

export function base64ParaBytes(b64) {
  const limpo = String(b64 || "").replace(/^data:[^;]+;base64,/, "");
  const bin = atob(limpo);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Transcreve um áudio. Retorna o texto (string) ou null se não houver
 * provedor configurado / o áudio estiver vazio / o serviço falhar.
 */
export async function transcreverAudio({ base64, mimetype, apiKey, url = STT_URL_PADRAO, modelo = STT_MODELO_PADRAO, fetchFn = globalThis.fetch, timeoutMs = 30000 }) {
  if (!apiKey || !base64) return null;
  const bytes = base64ParaBytes(base64);
  if (bytes.length < 200 || bytes.length > 24 * 1024 * 1024) return null; // vazio ou grande demais
  const form = new FormData();
  form.append("file", new Blob([bytes], { type: mimetype || "audio/ogg" }), `audio.${extensao(mimetype)}`);
  form.append("model", modelo);
  form.append("language", "pt");
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetchFn(url, { method: "POST", headers: { Authorization: `Bearer ${apiKey}` }, body: form, signal: ctrl.signal });
    if (!r.ok) return null;
    const d = await r.json().catch(() => null);
    const texto = String(d?.text || "").trim();
    return texto || null;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

// ════════════════════════════════════════════════════════════
//  QR Code de login — gera/lê um payload compacto para preencher o
//  login por leitura de QR. Prefixo próprio para nunca ser confundido
//  com um QR de comanda/mesa (o scanner só aceita este formato).
//  Compartilhado entre a tela de login (leitura) e a tela de Usuários
//  do admin (geração do selo).
//
//  Login por usuário (migration 298): o QR leva SÓ o usuário (e a
//  empresa, para conferência) — NUNCA a senha. Ler o QR preenche o
//  usuário e a pessoa digita a senha. Assim um cartão impresso perdido
//  não dá acesso a ninguém.
// ════════════════════════════════════════════════════════════
const LOGIN_QR_PREFIX = "PPLOGIN2:";
const LOGIN_QR_PREFIX_ANTIGO = "PPLOGIN1:";

function codificar(obj) {
  return btoa(unescape(encodeURIComponent(JSON.stringify(obj))));
}

function decodificar(texto) {
  return JSON.parse(decodeURIComponent(escape(atob(texto))));
}

export function gerarLoginQRTexto(user) {
  try {
    const usuario = String(user?.usuario || "").trim();
    if (!usuario) return "";
    return LOGIN_QR_PREFIX + codificar({ u: usuario, l: user?.lojaId ?? null });
  } catch { return ""; }
}

// Devolve { usuario, lojaId } ou null. QR antigo (PPLOGIN1, e-mail+senha)
// vira só o usuário (trecho antes do "@"); a senha dele é ignorada.
export function lerLoginQRTexto(texto) {
  const t = String(texto || "").trim();
  try {
    if (t.startsWith(LOGIN_QR_PREFIX)) {
      const o = decodificar(t.slice(LOGIN_QR_PREFIX.length));
      if (o && typeof o.u === "string" && o.u.trim()) {
        return { usuario: o.u.trim().toUpperCase(), lojaId: o.l ?? null };
      }
      return null;
    }
    if (t.startsWith(LOGIN_QR_PREFIX_ANTIGO)) {
      const o = decodificar(t.slice(LOGIN_QR_PREFIX_ANTIGO.length));
      if (o && typeof o.e === "string" && o.e.includes("@")) {
        return { usuario: o.e.split("@")[0].trim().toUpperCase(), lojaId: null };
      }
    }
    return null;
  } catch { return null; }
}

// QR Code de login: gera e lê um payload compacto para preencher o login por
// leitura de QR. O prefixo é próprio para nunca ser confundido com o QR de
// comanda/mesa (o scanner só aceita este formato). Serve à tela de login (leitura)
// e à tela de Usuários do admin (geração do selo).
//
// Login por usuário (migration 298): o QR leva SÓ o usuário (e a empresa, para
// conferência), NUNCA a senha. Ler o QR preenche o usuário e a pessoa digita a
// senha; assim um cartão impresso perdido não dá acesso a ninguém.
const LOGIN_QR_PREFIX = "PPLOGIN2:";
const LOGIN_QR_PREFIX_ANTIGO = "PPLOGIN1:";

const codificar = (obj) => btoa(unescape(encodeURIComponent(JSON.stringify(obj))));

const decodificar = (texto) => JSON.parse(decodeURIComponent(escape(atob(texto))));

function gerarLoginQRTexto(user) {
  try {
    const usuario = String(user?.usuario || "").trim();
    if (usuario === "") return "";
    return LOGIN_QR_PREFIX + codificar({ u: usuario, l: user?.lojaId ?? null });
  } catch {
    return "";
  }
}

// Devolve { usuario, lojaId } ou null. QR antigo (PPLOGIN1, e-mail+senha) vira só o
// usuário (trecho antes do "@"); a senha dele é ignorada.
function lerLoginQRTexto(texto) {
  const conteudo = String(texto || "").trim();
  const conteudoDe = (prefixo) => decodificar(conteudo.slice(prefixo.length));
  try {
    if (conteudo.startsWith(LOGIN_QR_PREFIX)) {
      const dados = conteudoDe(LOGIN_QR_PREFIX);
      const valido = dados && typeof dados.u === "string" && dados.u.trim();
      return valido ? { usuario: dados.u.trim(), lojaId: dados.l ?? null } : null;
    }
    if (conteudo.startsWith(LOGIN_QR_PREFIX_ANTIGO)) {
      const dados = conteudoDe(LOGIN_QR_PREFIX_ANTIGO);
      if (dados && typeof dados.e === "string" && dados.e.includes("@")) {
        return { usuario: dados.e.split("@")[0].trim().toLowerCase(), lojaId: null };
      }
    }
    return null;
  } catch {
    return null;
  }
}

export { gerarLoginQRTexto, lerLoginQRTexto };

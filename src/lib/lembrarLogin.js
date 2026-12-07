// ════════════════════════════════════════════════════════════
//  "Lembrar login neste dispositivo" — usuário e senha digitados ficam
//  salvos no localStorage (por pedido explícito do dono do projeto, uma
//  reversão consciente da trava anterior "a senha nunca é persistida";
//  ver App.jsx/login()). Só este dispositivo/navegador enxerga o valor —
//  nunca é enviado a lugar nenhum, só lido aqui para preencher o
//  formulário de login na próxima visita.
//
//  Login por usuário (migration 298): registros antigos guardavam o e-mail.
//  Na leitura, o trecho antes do "@" vira o usuário (é o mesmo padrão que o
//  banco usou para preencher os usuários existentes).
// ════════════════════════════════════════════════════════════
const CHAVE = "pedido-prime:lembrar-login";

export function lerLoginLembrado() {
  try {
    const bruto = localStorage.getItem(CHAVE);
    if (!bruto) return null;
    const dados = JSON.parse(bruto);
    if (!dados || typeof dados.password !== "string") return null;
    if (typeof dados.usuario === "string" && dados.usuario.trim()) {
      return { usuario: dados.usuario.trim().toUpperCase(), password: dados.password };
    }
    if (typeof dados.email === "string" && dados.email.includes("@")) {
      return { usuario: dados.email.split("@")[0].trim().toUpperCase(), password: dados.password };
    }
    return null;
  } catch {
    return null;
  }
}

export function salvarLoginLembrado(usuario, password) {
  try { localStorage.setItem(CHAVE, JSON.stringify({ usuario, password })); } catch { /* localStorage indisponível — segue sem lembrar */ }
}

export function limparLoginLembrado() {
  try { localStorage.removeItem(CHAVE); } catch { /* ignore */ }
}

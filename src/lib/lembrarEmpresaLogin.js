// ════════════════════════════════════════════════════════════
//  "Lembrar empresa neste dispositivo" — a empresa identificada por
//  CNPJ/CPF na nova etapa do login fica salva no localStorage, para a
//  próxima visita já abrir direto na tela de e-mail/senha, com o nome da
//  empresa certa em cima (sem precisar digitar o CNPJ de novo). Nenhum
//  dado sensível aqui: só o que a RPC pública já devolve (id, nome, logo).
// ════════════════════════════════════════════════════════════
const CHAVE = "pedido-prime:lembrar-empresa-login";

export function lerEmpresaLembrada() {
  try {
    const bruto = localStorage.getItem(CHAVE);
    if (!bruto) return null;
    const dados = JSON.parse(bruto);
    if (!dados || typeof dados.id !== "number" || typeof dados.documento !== "string") return null;
    return dados;
  } catch {
    return null;
  }
}

export function salvarEmpresaLembrada(empresa) {
  try {
    localStorage.setItem(CHAVE, JSON.stringify({
      id: empresa.id,
      nome: empresa.nome ?? "",
      logoUrl: empresa.logoUrl ?? null,
      documento: empresa.documento ?? "",
    }));
  } catch { /* localStorage indisponível — segue sem lembrar */ }
}

export function limparEmpresaLembrada() {
  try { localStorage.removeItem(CHAVE); } catch { /* ignore */ }
}

export function filtrarPorLojaEstrita(registros = [], lojaId) {
  if (lojaId == null || lojaId === "") return [];
  const alvo = Number(lojaId);
  if (!Number.isFinite(alvo)) return [];
  return registros.filter((registro) => registro?.lojaId != null && Number(registro.lojaId) === alvo);
}

// Super admin não tem empresa fixa: gerencia pela "empresa em foco"
// (lojaContexto). Usuário comum sempre fica preso à própria loja.
export function resolverLojaAtual({ isSuperAdmin, lojaContexto, lojaIdUsuario }) {
  return isSuperAdmin ? (lojaContexto ?? null) : (lojaIdUsuario ?? null);
}


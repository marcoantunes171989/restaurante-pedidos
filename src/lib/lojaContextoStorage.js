/** Persistência da "empresa em foco" do super admin (sobrevive a F5 / deep-link). */
export const CHAVE_LOJA_CONTEXTO = "pedidoPrime:lojaContexto";

/**
 * Empresa principal do super admin: aberta automaticamente no login quando não
 * há empresa válida já escolhida na sessão (F5 mantém a escolha feita depois).
 * PROD: loja 9 = "Burger Station". Se a loja não existir/estiver inativa no
 * ambiente, nada é forçado (cai na visão geral, como antes).
 */
export const LOJA_PRINCIPAL_SUPER_ADMIN_ID = 9;

function numeroOuNulo(valor) {
  const n = valor == null || valor === "" ? NaN : Number(valor);
  return Number.isFinite(n) ? n : null;
}

function superAdminAtivo(user) {
  return !!user && user.active !== false && !!user.superAdmin;
}

/** A loja só vale se estiver na lista atual e não estiver marcada como inativa. */
function lojaAutorizada(lojas, lojaId) {
  const alvo = numeroOuNulo(lojaId);
  if (alvo == null || !Array.isArray(lojas)) return null;
  const loja = lojas.find((l) => Number(l.id) === alvo);
  return loja && loja.active !== false ? loja : null;
}

/** Texto do storage → { userId, lojaId }, ou null se estiver corrompido/incompleto. */
function interpretar(texto) {
  let dados;
  try {
    dados = JSON.parse(texto);
  } catch {
    return null;
  }
  const userId = numeroOuNulo(dados?.userId);
  const lojaId = numeroOuNulo(dados?.lojaId);
  return userId == null || lojaId == null ? null : { userId, lojaId };
}

export function limparLojaContextoPersistido() {
  try { localStorage.removeItem(CHAVE_LOJA_CONTEXTO); } catch { /* localStorage indisponível */ }
}

export function lerLojaContextoPersistido() {
  try {
    const texto = localStorage.getItem(CHAVE_LOJA_CONTEXTO);
    if (!texto) return null;
    const dados = interpretar(texto);
    if (!dados) limparLojaContextoPersistido();
    return dados;
  } catch {
    return null;
  }
}

export function salvarLojaContextoPersistido(userId, lojaId) {
  const uid = numeroOuNulo(userId);
  const lid = numeroOuNulo(lojaId);
  if (uid == null || lid == null) {
    limparLojaContextoPersistido();
    return;
  }
  try {
    localStorage.setItem(CHAVE_LOJA_CONTEXTO, JSON.stringify({ userId: uid, lojaId: lid }));
  } catch { /* localStorage indisponível */ }
}

/**
 * Super admin: devolve o lojaId persistido se ainda for válido para este usuário.
 * Outros perfis ignoram o storage (loja vem do próprio usuário).
 * Nunca autoriza pelo localStorage: userId e lista atual de lojas são obrigatórios.
 */
export function resolverLojaContextoPersistido(user, persistido, lojas = []) {
  if (!superAdminAtivo(user) || !persistido) return null;
  const { userId, lojaId } = persistido;
  if (userId == null || Number(userId) !== Number(user.id)) return null;
  return lojaAutorizada(lojas, lojaId) ? numeroOuNulo(lojaId) : null;
}

/** Devolve a empresa principal se ela estiver na lista atual e ativa. */
export function resolverLojaPrincipalSuperAdmin(user, lojas = [], lojaPrincipalId = null) {
  if (!superAdminAtivo(user)) return null;
  const loja = lojaAutorizada(lojas, lojaPrincipalId);
  return loja ? numeroOuNulo(loja.id) : null;
}

/**
 * Ponto único de hidratação: lê o storage, valida contra o usuário autenticado
 * e a lista atual de lojas autorizadas, e remove a entrada se for inválida.
 * Chamado pelo App só depois de existir currentUser + lojas do bootstrap.
 * Sem seleção válida, o super admin cai na empresa principal (se informada).
 */
export function hidratarLojaContextoPersistido(user, lojas = [], { lojaPrincipalId = null } = {}) {
  if (!user) return null;
  const salva = resolverLojaContextoPersistido(user, lerLojaContextoPersistido(), lojas);
  if (salva != null) return salva;
  limparLojaContextoPersistido();
  return resolverLojaPrincipalSuperAdmin(user, lojas, lojaPrincipalId);
}

/**
 * O efeito de gravação só pode tocar no storage depois da hidratação inicial.
 * Evita o cenário: lojaContexto começa null → efeito apaga a chave → restore perde o valor.
 * Devolve true quando o storage mudou.
 */
export function persistirLojaContextoSePronto({ hydrated, user, lojaId }) {
  if (!hydrated || !user?.superAdmin) return false;
  const uid = numeroOuNulo(user.id);
  const lid = numeroOuNulo(lojaId);
  const atual = lerLojaContextoPersistido();

  const semMudanca = lid == null
    ? atual == null
    : !!atual && Number(atual.userId) === Number(uid) && Number(atual.lojaId) === Number(lid);
  if (semMudanca) return false;

  // Sem loja, salvar remove a chave (visão geral).
  salvarLojaContextoPersistido(uid, lid);
  return true;
}

/** Super admin não monta a Cozinha com id ainda não validado ou loja inválida/inativa. */
export function podeMontarPainelCozinha({
  permitido,
  superAdmin,
  hydrated,
  lojaId,
  lojas = [],
} = {}) {
  if (!permitido) return false;
  if (!superAdmin) return true;
  return !!hydrated && (lojaId == null || lojaAutorizada(lojas, lojaId) != null);
}

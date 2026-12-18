// Guarda a "empresa em foco" do super admin no navegador, para a escolha
// sobreviver a F5 e a links diretos.

export const CHAVE_LOJA_CONTEXTO = "pedidoPrime:lojaContexto";

// Empresa principal do super admin: abre sozinha no login quando a sessão não
// tem empresa válida já escolhida (a escolha feita depois sobrevive ao F5).
// Em PROD a loja 9 é a "Burger Station". Se ela não existir ou estiver inativa
// no ambiente, nada é forçado e vale a visão geral, como antes.
export const LOJA_PRINCIPAL_SUPER_ADMIN_ID = 9;

// Número finito ou null; vazio e ausente também viram null.
function paraNumero(valor) {
  if (valor == null || valor === "") return null;
  const numero = Number(valor);
  return Number.isFinite(numero) ? numero : null;
}

const ehSuperAdminAtivo = (usuario) =>
  Boolean(usuario) && usuario.active !== false && Boolean(usuario.superAdmin);

// A empresa só vale se estiver na lista atual e não estiver marcada como
// inativa. Devolve a própria empresa ou null.
function empresaDaLista(lojas, lojaId) {
  const procurada = paraNumero(lojaId);
  if (procurada == null || !Array.isArray(lojas)) return null;
  const achada = lojas.find((loja) => Number(loja.id) === procurada);
  return achada && achada.active !== false ? achada : null;
}

// Texto guardado → { userId, lojaId }, ou null se estiver quebrado ou faltar
// algum dos dois números.
function lerTextoGuardado(texto) {
  let conteudo;
  try {
    conteudo = JSON.parse(texto);
  } catch {
    return null;
  }
  const userId = paraNumero(conteudo?.userId);
  const lojaId = paraNumero(conteudo?.lojaId);
  if (userId == null || lojaId == null) return null;
  return { userId, lojaId };
}

export function limparLojaContextoPersistido() {
  try {
    localStorage.removeItem(CHAVE_LOJA_CONTEXTO);
  } catch {
    // sem localStorage: não há o que limpar
  }
}

export function lerLojaContextoPersistido() {
  try {
    const texto = localStorage.getItem(CHAVE_LOJA_CONTEXTO);
    if (!texto) return null;
    const lido = lerTextoGuardado(texto);
    if (!lido) limparLojaContextoPersistido();
    return lido;
  } catch {
    return null;
  }
}

export function salvarLojaContextoPersistido(userId, lojaId) {
  const usuario = paraNumero(userId);
  const loja = paraNumero(lojaId);
  if (usuario == null || loja == null) {
    limparLojaContextoPersistido();
    return;
  }
  try {
    localStorage.setItem(CHAVE_LOJA_CONTEXTO, JSON.stringify({ userId: usuario, lojaId: loja }));
  } catch {
    // sem localStorage: a escolha vale só nesta sessão
  }
}

// Super admin: devolve a empresa guardada se ainda valer para este usuário.
// Os demais perfis ignoram o storage (a loja vem do próprio usuário). O
// localStorage sozinho nunca autoriza: o usuário e a lista atual de empresas
// são obrigatórios.
export function resolverLojaContextoPersistido(user, persistido, lojas = []) {
  if (!ehSuperAdminAtivo(user) || !persistido) return null;
  const { userId, lojaId } = persistido;
  if (userId == null || Number(userId) !== Number(user.id)) return null;
  return empresaDaLista(lojas, lojaId) ? paraNumero(lojaId) : null;
}

// Devolve a empresa principal se ela estiver na lista atual e ativa.
export function resolverLojaPrincipalSuperAdmin(user, lojas = [], lojaPrincipalId = null) {
  if (!ehSuperAdminAtivo(user)) return null;
  const empresa = empresaDaLista(lojas, lojaPrincipalId);
  return empresa ? paraNumero(empresa.id) : null;
}

// Único ponto de hidratação: lê o storage, confere contra o usuário logado e
// a lista atual de empresas autorizadas, e apaga a entrada se não servir. O
// App só chama depois de existirem o usuário e as empresas do carregamento
// inicial. Sem escolha válida, o super admin cai na empresa principal (se
// houver).
export function hidratarLojaContextoPersistido(user, lojas = [], { lojaPrincipalId = null } = {}) {
  if (!user) return null;
  const guardada = resolverLojaContextoPersistido(user, lerLojaContextoPersistido(), lojas);
  if (guardada != null) return guardada;
  limparLojaContextoPersistido();
  return resolverLojaPrincipalSuperAdmin(user, lojas, lojaPrincipalId);
}

// A gravação só pode mexer no storage depois da hidratação inicial. Senão
// aconteceria isto: lojaContexto começa null, o efeito apaga a chave e a
// restauração perde o valor. Devolve true quando o storage mudou.
export function persistirLojaContextoSePronto({ hydrated, user, lojaId }) {
  if (!hydrated || !user?.superAdmin) return false;
  const usuario = paraNumero(user.id);
  const loja = paraNumero(lojaId);
  const guardada = lerLojaContextoPersistido();

  const jaEstaIgual = loja == null
    ? guardada == null
    : Boolean(guardada) && Number(guardada.userId) === Number(usuario) && Number(guardada.lojaId) === Number(loja);
  if (jaEstaIgual) return false;

  // Sem empresa, salvar remove a chave (visão geral).
  salvarLojaContextoPersistido(usuario, loja);
  return true;
}

// O super admin não monta a Cozinha com id ainda não validado nem com empresa
// inválida ou inativa.
export function podeMontarPainelCozinha({
  permitido,
  superAdmin,
  hydrated,
  lojaId,
  lojas = [],
} = {}) {
  if (!permitido) return false;
  if (!superAdmin) return true;
  return Boolean(hydrated) && (lojaId == null || empresaDaLista(lojas, lojaId) != null);
}

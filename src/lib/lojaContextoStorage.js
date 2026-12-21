// Guarda a "empresa em foco" do super admin no navegador, para a escolha
// sobreviver a F5 e a links diretos.

export const CHAVE_LOJA_CONTEXTO =
  "pedidoPrime:lojaContexto";

// Executa a ação e devolve o valor de reserva se o storage/parse lançar erro.
const tentarOu = (acao, valorDeReserva) => {
  try {
    return acao();
  } catch {
    return valorDeReserva;
  }
};

// Empresa principal do super admin: abre sozinha no login quando a sessão não
// tem empresa válida já escolhida (a escolha feita depois sobrevive ao F5).
// Em PROD a loja 9 é a "Burger Station". Se ela não existir ou estiver inativa
// no ambiente, nada é forçado e vale a visão geral, como antes.
export const LOJA_PRINCIPAL_SUPER_ADMIN_ID = 9;

// Número finito ou null; vazio e ausente também viram null.
function paraNumero(valor) {
  const vazio = valor == null || valor === "";
  const numero = vazio ? Number.NaN : Number(valor);
  return Number.isFinite(numero) ? numero : null;
}

const ehSuperAdminAtivo = (usuario) => Boolean(usuario?.superAdmin) && usuario.active !== false;

// A empresa só vale se estiver na lista atual e não estiver marcada como
// inativa. Devolve a própria empresa ou null.
function empresaDaLista(lojas, lojaId) {
  const procurada = paraNumero(lojaId);
  const consultavel = procurada !== null && Array.isArray(lojas);
  const achada = consultavel ? lojas.find((loja) => Number(loja.id) === procurada) : undefined;
  return achada && achada.active !== false ? achada : null;
}

// Texto guardado → { userId, lojaId }, ou null se estiver quebrado ou faltar
// algum dos dois números.
function lerTextoGuardado(texto) {
  const conteudo = tentarOu(() => JSON.parse(texto), undefined);
  const userId = paraNumero(conteudo?.userId);
  const lojaId = paraNumero(conteudo?.lojaId);
  return userId !== null && lojaId !== null ? { userId, lojaId } : null;
}

// Sem localStorage não há o que limpar.
export const limparLojaContextoPersistido = () => {
  tentarOu(() => localStorage.removeItem(CHAVE_LOJA_CONTEXTO), undefined);
};

export const lerLojaContextoPersistido = () =>
  tentarOu(() => {
    const texto = localStorage.getItem(CHAVE_LOJA_CONTEXTO);
    const lido = texto ? lerTextoGuardado(texto) : null;
    if (texto && !lido) limparLojaContextoPersistido();
    return lido;
  }, null);

export function salvarLojaContextoPersistido(idDoUsuario, idDaLoja) {
  const usuario = paraNumero(idDoUsuario);
  const loja = paraNumero(idDaLoja);
  if (usuario === null || loja === null) return limparLojaContextoPersistido();
  // Sem localStorage a escolha vale só nesta sessão.
  tentarOu(
    () => localStorage.setItem(CHAVE_LOJA_CONTEXTO, JSON.stringify({ userId: usuario, lojaId: loja })),
    undefined,
  );
}

// Super admin: devolve a empresa guardada se ainda valer para este usuário.
// Os demais perfis ignoram o storage (a loja vem do próprio usuário). O
// localStorage sozinho nunca autoriza: o usuário e a lista atual de empresas
// são obrigatórios.
export function resolverLojaContextoPersistido(usuarioLogado, persistido, lojas = []) {
  if (!ehSuperAdminAtivo(usuarioLogado) || !persistido) return null;
  const { userId, lojaId } = persistido;
  const ehDoMesmoUsuario = userId != null && Number(userId) === Number(usuarioLogado.id);
  return ehDoMesmoUsuario && empresaDaLista(lojas, lojaId) ? paraNumero(lojaId) : null;
}

// Devolve a empresa principal se ela estiver na lista atual e ativa.
export function resolverLojaPrincipalSuperAdmin(user, lojas = [], lojaPrincipalId = null) {
  const empresa = ehSuperAdminAtivo(user) ? empresaDaLista(lojas, lojaPrincipalId) : null;
  return empresa ? paraNumero(empresa.id) : null;
}

// Único ponto de hidratação: lê o storage, confere contra o usuário logado e
// a lista atual de empresas autorizadas, e apaga a entrada se não servir. O
// App só chama depois de existirem o usuário e as empresas do carregamento
// inicial. Sem escolha válida, o super admin cai na empresa principal (se
// houver).
export function hidratarLojaContextoPersistido(usuarioLogado, lojas = [], opcoes = {}) {
  if (!usuarioLogado) return null;
  const { lojaPrincipalId = null } = opcoes;
  const guardada = resolverLojaContextoPersistido(usuarioLogado, lerLojaContextoPersistido(), lojas);
  if (guardada !== null && guardada !== undefined) return guardada;
  limparLojaContextoPersistido(); // entrada inválida: apaga e cai na empresa principal
  return resolverLojaPrincipalSuperAdmin(usuarioLogado, lojas, lojaPrincipalId);
}

// A gravação só pode mexer no storage depois da hidratação inicial. Senão
// aconteceria isto: lojaContexto começa null, o efeito apaga a chave e a
// restauração perde o valor. Devolve true quando o storage mudou.
export function persistirLojaContextoSePronto({ hydrated: hidratado, user: usuarioLogado, lojaId: idDaLoja }) {
  if (!(hidratado && usuarioLogado?.superAdmin)) return false;
  const usuario = paraNumero(usuarioLogado.id);
  const loja = paraNumero(idDaLoja);
  const guardada = lerLojaContextoPersistido();

  const mesmaEscolha = Boolean(guardada) && Number(guardada.userId) === Number(usuario) && Number(guardada.lojaId) === Number(loja);
  const jaEstaIgual = loja === null ? guardada === null : mesmaEscolha;
  // Sem empresa, salvar remove a chave (visão geral).
  if (!jaEstaIgual) salvarLojaContextoPersistido(usuario, loja);
  return !jaEstaIgual;
}

// O super admin não monta a Cozinha com id ainda não validado nem com empresa
// inválida ou inativa.
export function podeMontarPainelCozinha(situacao = {}) {
  const { permitido, superAdmin, hydrated, lojaId, lojas = [] } = situacao;
  const liberado = Boolean(permitido);
  if (!liberado || !superAdmin) return liberado;
  const empresaValida = lojaId == null || empresaDaLista(lojas, lojaId) !== null;
  return Boolean(hydrated) && empresaValida;
}

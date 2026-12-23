// Login, restauração de sessão e logout do App, fora do componente gigante.
//
// As ações recebem tudo por `ctx`, que o App remonta a cada render (estado
// atual, setters, refs e serviços). O ctx é lido NO MOMENTO DA CHAMADA, para
// manter as closures do render. A senha digitada só passa por aqui em memória:
// nada é gravado em storage nem registrado em log.
//
// ctx = {
//   canAccess(user, id), notify(tipo, texto), auditar(...), lojas, assinaturas,
//   planos, planoModulos, liberacoes, loginForm, tableNumber, lojaAtual,
//   setUsers, setCurrentUser, setMessage, setActiveTab, setAdminSection,
//   setOpmobileTab, setCozinhaSetorInicial, setCozinhaBloqueadaPlano,
//   setLojaContexto, setLojaContextoHydrated, setSessaoDispositivoPronta,
//   setTableNumber, setLoginForm,
//   logoutEmAndamento(), setLogoutEmAndamento(bool), prepararProximaSessao(),
//   zerarUsuarioAtualRef(),
//   precarregarCaixa(),
//   servicos: { usandoSupabaseAuth, loginSupabaseAuth, logoutSupabaseAuth,
//     resolverEmailDoUsuario, validarLoginNoBanco, fetchUsuarioPorEmail,
//     registrarLoginNegado, verificarDispositivoBloqueado, obterDeviceId,
//     liberarMesaDispositivoNoLogout, encerrarSessaoAcesso, sessaoEntreAbas,
//     ACCESS_EVENT, MSG_DISPOSITIVO_BLOQUEADO, MSG_SESSAO_ENCERRADA, mensagemErroAcesso,
//     mensagemPorCodigoAuth },
// }
import { montarContextoPlanoCozinha, resolverRotaAdminCozinha } from "./adminCozinhaNav";
import { hidratarLojaContextoPersistido, LOJA_PRINCIPAL_SUPER_ADMIN_ID } from "./lojaContextoStorage";
import {
  CHAVE_LOGIN_RECENTE,
  EVENTO_LOGIN_RECENTE,
  CHAVE_RESTORE_ONCE,
  CHAVE_SESSAO_ATIVA,
  CHAVE_SESSAO_EMAIL,
  MSG_SEM_MODULO_LIBERADO,
  abaInicialDoUsuario,
  forcarUrlLogin,
  limparMarcadoresSessaoLocal,
  limparRedirectPosLogin,
  temAcessoOperacional,
  usuarioSemModuloLiberado,
} from "./appSessaoLogin";

const MSG_LICENCA_SUSPENSA = "Licença suspensa, entre em contato com o administrador do sistema.";
const MSG_USUARIO_INATIVO = "Usuário inativo, entre em contato com o administrador do sistema.";
const MSG_EMPRESA_DIFERENTE = "Essas credenciais não pertencem à empresa informada. Confira o CNPJ/CPF ou troque a empresa.";
const MSG_CREDENCIAIS_INVALIDAS = "Usuário ou senha incorretos.";

// Aba de destino de cada /app/<segmento> (qualquer outro vira tablet).
const ABA_DO_SEGMENTO_APP = { painel: "panel", caixa: "cashier", operacao: "opmobile" };

/** Grava a marca de sessão da aba (best-effort: storage pode estar indisponível). */
function gravarMarcasDaAba(email, { loginRecente = false } = {}) {
  try {
    sessionStorage.setItem(CHAVE_SESSAO_ATIVA, "1");
    sessionStorage.setItem(CHAVE_SESSAO_EMAIL, email);
    if (loginRecente) marcarLoginRecente();
  } catch { /* ignore */ }
}

/** Empresa escolhida na tela de login difere da do usuário (super admin não tem loja fixa). */
function empresaDiferenteDaEscolhida(credOk, loginForm) {
  return !credOk.superAdmin && loginForm.empresaId && credOk.lojaId !== loginForm.empresaId;
}

function marcarLoginRecente() {
  sessionStorage.setItem(CHAVE_LOGIN_RECENTE, "1");
  window.dispatchEvent(new Event(EVENTO_LOGIN_RECENTE));
}

export function criarAcoesLogin(ctx) {
  const {
    canAccess, notify, auditar, lojas, assinaturas, planos, planoModulos, liberacoes, loginForm,
    setUsers, setCurrentUser, setMessage, setActiveTab, setAdminSection, setOpmobileTab,
    setCozinhaSetorInicial, setCozinhaBloqueadaPlano, setLojaContexto, setLojaContextoHydrated,
  } = ctx;
  const s = ctx.servicos;

  // Pouso na home do perfil (o admin sempre volta ao dashboard).
  function irParaHome(credOk) {
    const home = abaInicialDoUsuario(credOk);
    if (home === "admin") setAdminSection("dashboard");
    setActiveTab(home);
  }

  // F5 silencioso: respeita a URL atual quando o perfil pode abrir aquela tela.
  function pousarNaUrlAtual(credOk, lojaContextoSessao) {
    const pathnameAlvo = window.location.pathname;
    const deepAdmin = pathnameAlvo.match(/^\/admin\/([^/?]+)/);
    const noOperacional = /^\/operacional(\/|$)/.test(pathnameAlvo);
    if (deepAdmin && deepAdmin[1] === "cozinha") {
      const rota = resolverRotaAdminCozinha({
        user: credOk,
        search: window.location.search,
        planoCtx: montarContextoPlanoCozinha(credOk, { lojaContexto: lojaContextoSessao, assinaturas, planos, planoModulos, liberacoes }),
        temAcessoAdmin: canAccess(credOk, "admin"),
      });
      if (rota.acao === "abrir") {
        setCozinhaBloqueadaPlano(false);
        setActiveTab("kitchen");
      } else if (rota.acao === "admin_bloqueado") {
        setCozinhaBloqueadaPlano(true);
        setActiveTab("admin");
      } else if (rota.acao === "painel_bloqueado") {
        setCozinhaBloqueadaPlano(true);
        setActiveTab("kitchen");
      } else {
        irParaHome(credOk);
      }
      return;
    }
    if (deepAdmin && canAccess(credOk, "admin")) {
      setActiveTab("admin");
      setAdminSection(deepAdmin[1]);
      return;
    }
    if (noOperacional && temAcessoOperacional(credOk)) {
      setActiveTab("opmobile");
      return;
    }
    const deepApp = pathnameAlvo.match(/^\/app\/([^/?]+)/);
    if (deepApp) {
      // Resolve a aba JÁ no commit do restore: sem isso o primeiro render usava
      // o pouso padrão do perfil e piscava a tela errada por um frame.
      const alvo = ABA_DO_SEGMENTO_APP[deepApp[1]] || "tablet";
      const liberado = alvo === "opmobile" ? temAcessoOperacional(credOk)
        : alvo === "tablet" ? (canAccess(credOk, "tablet") && !canAccess(credOk, "admin"))
        : canAccess(credOk, alvo);
      if (liberado) setActiveTab(alvo);
      else irParaHome(credOk);
      return;
    }
    irParaHome(credOk);
  }

  // Aplica o usuário autenticado: checa licença/atividade, define currentUser e
  // a aba inicial. Usado pelo login legacy e pela restauração de sessão.
  function aplicarLogin(credOk, { silencioso = false, forcarHome = false } = {}) {
    // Pré-carrega o PDV já aqui, antes do primeiro render em "cashier"; o efeito
    // de [currentUser] chega tarde para quem pousa direto no caixa.
    if (canAccess(credOk, "cashier")) ctx.precarregarCaixa();
    const lojaDoUser = lojas.find((l) => l.id === credOk.lojaId);
    if (!credOk.superAdmin && lojaDoUser && lojaDoUser.licencaBloqueada === true) {
      notify("error", MSG_LICENCA_SUSPENSA);
      return false;
    }
    if (!credOk.active || (lojaDoUser && lojaDoUser.active === false)) {
      notify("error", MSG_USUARIO_INATIVO);
      return false;
    }
    // Primeiro ponto em que coexistem usuário autenticado e lojas do bootstrap:
    // a empresa em foco só é restaurada depois dessa validação. Sem empresa
    // válida já escolhida, o super admin entra na empresa principal.
    const lojaContextoSessao = hidratarLojaContextoPersistido(credOk, lojas, { lojaPrincipalId: LOJA_PRINCIPAL_SUPER_ADMIN_ID });
    setLojaContexto(lojaContextoSessao);
    setLojaContextoHydrated(true);
    setCurrentUser(credOk);
    auditar("login", "usuario", credOk.id, { email: credOk.email }, credOk);
    // Credenciais / pós-reload de login: SEMPRE home do perfil.
    // F5 silencioso (sem forcarHome): mesma tela da URL atual.
    if (silencioso && !forcarHome) {
      pousarNaUrlAtual(credOk, lojaContextoSessao);
    } else {
      limparRedirectPosLogin();
      setAdminSection("dashboard");
      setOpmobileTab("central");
      setCozinhaSetorInicial(null);
      setActiveTab(abaInicialDoUsuario(credOk));
    }
    if (!silencioso) notify("success", `Acesso liberado para ${credOk.name}.`);
    return true;
  }

  // Falha do banco no modo legacy -> aviso ao usuário + registro da tentativa.
  function recusarLoginLegacy(erro, email) {
    const code = erro?.code || "";
    if (code === "INACTIVE") {
      s.registrarLoginNegado({ email, motivo: "Usuário inativo" });
      return notify("error", erro.message || MSG_USUARIO_INATIVO);
    }
    if (code === "INVALID_CREDENTIALS" || erro?.status === 401) {
      s.registrarLoginNegado({ email, motivo: "Credenciais inválidas" });
      return notify("error", MSG_CREDENCIAIS_INVALIDAS);
    }
    if (code === "TOO_MANY_ATTEMPTS") {
      s.registrarLoginNegado({ email, motivo: "Muitas tentativas" });
      return notify("error", erro.message);
    }
    // Qualquer outra falha (rede/banco) é genérica: nunca cai para uma
    // comparação local de senha.
    s.registrarLoginNegado({ email, motivo: "Falha ao validar acesso" });
    return notify("error", s.mensagemErroAcesso(erro?.message));
  }

  // ── Login Supabase Auth (modo endurecido) ──────────────────────────────────
  // Ordem obrigatória: signIn no Auth -> só com JWT confirmado o perfil é
  // resolvido (autenticado). Falha de credencial NUNCA cai para
  // validarLoginNoBanco. Todo recuo desfaz a sessão Auth recém-criada.
  async function loginComSupabaseAuth(email, senha) {
    const r = await s.loginSupabaseAuth(email, senha);
    if (!r.ok) {
      const bruto = String(r.error || "").toLowerCase();
      const infra = /fetch|network|timeout|conex|offline|service_role|não configurada/.test(bruto);
      s.registrarLoginNegado({ email, motivo: infra ? "Falha ao autenticar (infra)" : "Credenciais inválidas" });
      return notify("error", s.mensagemErroAcesso(r.error));
    }

    // JWT confirmado: prende a sessão da aba ANTES de resolver o perfil, para um
    // F5 no meio do caminho não reabrir o login "deslogado".
    gravarMarcasDaAba(email);
    forcarUrlLogin();

    let credOk = null;
    try { credOk = await s.fetchUsuarioPorEmail(email); } catch { credOk = null; }

    // Fail-closed: sem perfil, perfil inativo ou leitura que falhou.
    if (!credOk || credOk.active === false) {
      s.registrarLoginNegado({ email, motivo: credOk ? "Usuário inativo" : "Perfil não encontrado/validável" });
      limparMarcadoresSessaoLocal();
      try { await s.logoutSupabaseAuth({ todosOsAparelhos: credOk?.active === false }); } catch { /* ignore */ }
      return notify("error", credOk ? MSG_USUARIO_INATIVO : MSG_CREDENCIAIS_INVALIDAS);
    }
    if (empresaDiferenteDaEscolhida(credOk, loginForm)) {
      s.registrarLoginNegado({ email, motivo: "Credenciais de outra empresa" });
      limparMarcadoresSessaoLocal();
      try { await s.logoutSupabaseAuth(); } catch { /* ignore */ }
      return notify("error", MSG_EMPRESA_DIFERENTE);
    }
    // Senha certa, mas o cargo não tem nenhuma tela liberada: não entra.
    if (usuarioSemModuloLiberado(credOk)) {
      s.registrarLoginNegado({ email, motivo: "Sem telas liberadas" });
      limparMarcadoresSessaoLocal();
      try { await s.logoutSupabaseAuth(); } catch { /* ignore */ }
      return notify("error", MSG_SEM_MODULO_LIBERADO);
    }

    // A lista global de usuários NUNCA guarda senha.
    setUsers((cur) => (cur.some((u) => u.id === credOk.id) ? cur : [credOk, ...cur]));

    // O reload restaura a sessão: o bootstrap autenticado assume dbReady=true e
    // aplicarLogin roda no restore silencioso pós-credenciais.
    try { sessionStorage.setItem(CHAVE_RESTORE_ONCE, "1"); } catch { /* falha aqui não impede o restante */ }
    forcarUrlLogin();
    window.location.replace(`${window.location.origin}/login`);
  }

  async function login(credsOverride) {
    const creds = (credsOverride && credsOverride.usuario) ? credsOverride : loginForm;
    const usuario = String(creds.usuario || "").trim();
    const senha = creds.password != null ? String(creds.password) : "";
    if (!usuario || !senha) return notify("error", "Informe usuário e senha.");

    // Bloqueio de dispositivo (site/PWA) antes de validar credenciais.
    try {
      const bloqueio = await s.verificarDispositivoBloqueado(s.obterDeviceId());
      if (bloqueio?.blocked) {
        s.registrarLoginNegado({ email: usuario, motivo: "Dispositivo bloqueado" });
        return notify("error", bloqueio.mensagem || s.MSG_DISPOSITIVO_BLOQUEADO);
      }
    } catch { /* best-effort: segue para a validação normal */ }

    // Login por USUÁRIO (migration 298): o banco confere empresa + usuário +
    // senha e só então devolve o e-mail interno; a tentativa errada já fica
    // registrada pelo próprio banco.
    const resolvido = await s.resolverEmailDoUsuario({ lojaId: loginForm.empresaId ?? null, usuario, senha });
    if (!resolvido.ok) {
      return notify("error", resolvido.code === "NETWORK"
        ? s.mensagemErroAcesso("network")
        : s.mensagemPorCodigoAuth(resolvido.code));
    }
    const email = resolvido.email;
    // O banco diz qual forma da senha conferiu (como digitada, ou em caixa
    // alta/minúscula para quem cadastrou na fase da migration 300).
    const senhaAuth = resolvido.senhaForma === "MAIUSCULA" ? senha.toUpperCase()
      : resolvido.senhaForma === "MINUSCULA" ? senha.toLowerCase() : senha;

    // Modo Supabase Auth: autentica no Auth PRIMEIRO. validarLoginNoBanco é
    // exclusiva do modo legacy (no HML endurecido ela não é exposta ao anon).
    if (s.usandoSupabaseAuth()) return loginComSupabaseAuth(email, senhaAuth);

    // Modo legacy: a senha é validada SEMPRE no servidor, nunca no cliente.
    let credOk;
    try {
      const validado = await s.validarLoginNoBanco(email, senha);
      credOk = validado?.usuario || null;
    } catch (e) {
      return recusarLoginLegacy(e, email);
    }

    if (!credOk) {
      s.registrarLoginNegado({ email, motivo: "Credenciais inválidas" });
      return notify("error", MSG_CREDENCIAIS_INVALIDAS);
    }
    if (credOk.active === false) {
      s.registrarLoginNegado({ email, motivo: "Usuário inativo" });
      return notify("error", MSG_USUARIO_INATIVO);
    }
    if (empresaDiferenteDaEscolhida(credOk, loginForm)) {
      s.registrarLoginNegado({ email, motivo: "Credenciais de outra empresa" });
      return notify("error", MSG_EMPRESA_DIFERENTE);
    }
    if (usuarioSemModuloLiberado(credOk)) {
      s.registrarLoginNegado({ email, motivo: "Sem telas liberadas" });
      return notify("error", MSG_SEM_MODULO_LIBERADO);
    }

    // A lista global de usuários NUNCA guarda senha.
    setUsers((cur) => (cur.some((u) => u.id === credOk.id) ? cur : [credOk, ...cur]));

    // A senha digitada fica SOMENTE em memória, no usuário da sessão, para
    // autorizar as RPCs administrativas. Nunca é persistida nem registrada.
    const credSessao = { ...credOk, password: senha };

    // Persiste a sessão da aba e prende a URL em /login, para o histórico da
    // tela anterior não virar destino do restore silencioso.
    gravarMarcasDaAba(email, { loginRecente: true });
    forcarUrlLogin();

    aplicarLogin(credSessao, { forcarHome: true });
  }

  async function logout() {
    // Idempotência: duas chamadas concorrentes (popstate + revogação remota)
    // não reexecutam o lifecycle.
    if (ctx.logoutEmAndamento()) return;
    // Trava o heartbeat de dispositivo ANTES de tudo e bloqueia a sessão do
    // dispositivo antes de qualquer await.
    ctx.setLogoutEmAndamento(true);
    ctx.setSessaoDispositivoPronta(false);
    try {
      // Libera a mesa ANTES de encerrar a sessão e o JWT: a RPC de dispositivo
      // exige session_token + JWT válidos para provar a posse.
      await s.liberarMesaDispositivoNoLogout({ tableNumber: ctx.tableNumber, lojaId: ctx.lojaAtual ?? null });

      // Encerra a sessão de acesso ANTES do signOut (precisa do JWT válido).
      try { await s.encerrarSessaoAcesso({ eventType: s.ACCESS_EVENT.LOGOUT }); } catch { /* best-effort */ }
      try { localStorage.removeItem("pp_tablet_mesa"); } catch { /* falha aqui não impede o restante */ }
      limparMarcadoresSessaoLocal();
      forcarUrlLogin();
      // Próxima sessão recomeça normalizando a URL e pode reaplicar a rota no login/F5.
      ctx.prepararProximaSessao();
      // Aguarda o signOut: JWT residual auto-restaurava a tela anterior no 2º login.
      if (s.usandoSupabaseAuth()) {
        try { await s.logoutSupabaseAuth(); } catch { /* ignore */ }
      }
      // Sair numa aba desloga todas as abas do sistema neste navegador.
      s.sessaoEntreAbas().avisarSaida();
      ctx.setTableNumber("");
      ctx.setLoginForm({ usuario: "", password: "" });
      setAdminSection("dashboard");
      setLojaContexto(null);
      setLojaContextoHydrated(false);
      setOpmobileTab("central");
      setCozinhaSetorInicial(null);
      ctx.zerarUsuarioAtualRef(); // já vale antes do próximo render
      setCurrentUser(null);
      setActiveTab("tablet");
      setMessage({ type: "", text: "" });
    } finally {
      // Só o guard de reentrância: quem impede heartbeat/revogação fora de um
      // logout é sessaoDispositivoPronta, não este ref.
      ctx.setLogoutEmAndamento(false);
    }
  }

  return { aplicarLogin, login, loginComSupabaseAuth, logout };
}

/**
 * Restaura a sessão no F5 / atualizar. Só restaura com marcador explícito da
 * aba (`pp_sessao_ativa` ou `pp_restore_once` pós-credenciais): JWT sozinho NÃO
 * reabre a tela anterior. F5 com sessão ativa mantém a URL; pós-credenciais
 * (`restore_once`) pousa na home. Sempre termina com setAuthResolved(true).
 *
 * ctx = { dbReady, users, setUsers, setMessage, setAuthResolved, aplicarLogin,
 *   servicos: { usandoSupabaseAuth, getSessionEmail, logoutSupabaseAuth,
 *     verificarSessaoAuth, limparSessionToken, fetchUsuarioPorEmail,
 *     MSG_SESSAO_ENCERRADA, MSG_SESSAO_SEM_CONEXAO } }
 */
// Lê as marcas que a aba deixou no sessionStorage. O marcador de "reload logo após
// preencher as credenciais" é consumido aqui e manda o pouso para a home do perfil.
function lerMarcasDaAba() {
  const marcas = { sessaoAtiva: false, emailSalvo: "", pousoHomePosLogin: false };
  const lerMarca = (chave) => sessionStorage.getItem(chave);
  const apagarMarca = (chave) => sessionStorage.removeItem(chave);
  try {
    marcas.sessaoAtiva = lerMarca(CHAVE_SESSAO_ATIVA) === "1";
    marcas.emailSalvo = String(lerMarca(CHAVE_SESSAO_EMAIL) || "").trim().toLowerCase();
    if (lerMarca(CHAVE_RESTORE_ONCE) === "1") {
      apagarMarca(CHAVE_RESTORE_ONCE);
      Object.assign(marcas, { sessaoAtiva: true, pousoHomePosLogin: true });
    }
  } catch { /* sessionStorage indisponível */ }
  return marcas;
}

// Executa `acao` e ignora qualquer falha (síncrona ou assíncrona).
const ignorandoFalha = (acao) => Promise.resolve().then(acao).catch(() => {});

export async function restaurarSessaoDaAba(ctx) {
  const s = ctx.servicos;
  const { dbReady, users, setUsers, setMessage, setAuthResolved, aplicarLogin } = ctx;
  // Encerra o JWT só no modo Supabase Auth; a falha de rede aqui não atrapalha o resto.
  const sairDoAuth = (...argumentos) => (s.usandoSupabaseAuth()
    ? ignorandoFalha(() => s.logoutSupabaseAuth(...argumentos))
    : undefined);

  const apagarMarcasDaSessao = () => limparMarcadoresSessaoLocal();
  const irParaUrlLogin = () => forcarUrlLogin();
  // Volta ao login e libera a tela (authResolved) de uma vez.
  const voltarAoLoginResolvido = () => {
    forcarUrlLogin();
    setAuthResolved(true);
  };

  const executarRestauracao = async () => {
    const { sessaoAtiva, emailSalvo, pousoHomePosLogin } = lerMarcasDaAba();

    // Não depende de `dbReady`: uma sessão órfã (JWT sem `pp_sessao_ativa`)
    // nunca deixa dbReady virar true, mas precisa ser detectada aqui.
    const emailJwt = s.usandoSupabaseAuth()
      ? await Promise.resolve().then(() => s.getSessionEmail()).catch(() => null)
      : null;

    // Sem marcador da aba: fica no login. Se sobrou JWT de um logout
    // incompleto, encerra para não auto-entrar na tela anterior.
    if (!sessaoAtiva) {
      if (emailJwt && s.usandoSupabaseAuth()) await ignorandoFalha(() => s.logoutSupabaseAuth());
      apagarMarcasDaSessao();
      return voltarAoLoginResolvido();
    }

    // Falha de rede não desloga: marcadores e JWT ficam para o próximo
    // recarregamento; a tela de login só explica o que houve.
    const manterSessaoParaRecarregar = () => {
      forcarUrlLogin();
      setMessage({ type: "error", text: s.MSG_SESSAO_SEM_CONEXAO });
    };
    const estadoAuth = s.usandoSupabaseAuth() ? await s.verificarSessaoAuth() : null;
    if (estadoAuth === "ausente") {
      apagarMarcasDaSessao();
      s.limparSessionToken();
      forcarUrlLogin();
      setMessage({ type: "error", text: s.MSG_SESSAO_ENCERRADA });
      return;
    }
    // Sessão sem confirmação, ou confirmada mas sem os dados carregados.
    if (estadoAuth === "indefinida" || (estadoAuth === "presente" && !dbReady)) {
      manterSessaoParaRecarregar();
      return;
    }

    const emailDaSessao = emailJwt || emailSalvo || null;
    if (!emailDaSessao || !dbReady) {
      apagarMarcasDaSessao();
      await sairDoAuth();
      voltarAoLoginResolvido();
      return;
    }

    const emailMinusculo = emailDaSessao.toLowerCase();
    let usuario = users.find((candidato) => (candidato.email || "").toLowerCase() === emailMinusculo);
    if (!usuario) {
      let falhaNaLeitura = false;
      usuario = await Promise.resolve().then(() => s.fetchUsuarioPorEmail(emailDaSessao)).catch(() => {
        falhaNaLeitura = true;
        return null;
      });
      if (falhaNaLeitura && s.usandoSupabaseAuth()) {
        manterSessaoParaRecarregar();
        return;
      }
      if (usuario) setUsers((atuais) => (atuais.some((existente) => existente.id === usuario.id) ? atuais : [...atuais, usuario]));
    }

    if (usuarioSemModuloLiberado(usuario)) {
      // Sessão restaurada de quem não tem mais nenhuma tela liberada.
      apagarMarcasDaSessao();
      await sairDoAuth();
      forcarUrlLogin();
      setMessage({ type: "error", text: MSG_SEM_MODULO_LIBERADO });
      return;
    }
    if (!usuario || usuario.active === false) {
      apagarMarcasDaSessao();
      // Usuário inativado perde o acesso em todos os aparelhos.
      await sairDoAuth({ todosOsAparelhos: usuario?.active === false });
      forcarUrlLogin();
      return;
    }
    limparRedirectPosLogin(); // a restauração não reaproveita o redirect pendente
    if (pousoHomePosLogin) {
      irParaUrlLogin();
      try { marcarLoginRecente(); } catch { /* ignore */ }
    }
    aplicarLogin(usuario, { silencioso: true, forcarHome: pousoHomePosLogin });
  };

  await executarRestauracao().finally(() => setAuthResolved(true));
}

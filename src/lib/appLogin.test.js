// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OP_MODULOS } from "./modulosOperacionais.js";
import { aplicarEscritaHistorico, decidirHistoricoLogout } from "./historicoNavegacao";
import { hidratarLojaContextoPersistido, LOJA_PRINCIPAL_SUPER_ADMIN_ID, limparLojaContextoPersistido } from "./lojaContextoStorage";
import { montarContextoPlanoCozinha, resolverRotaAdminCozinha } from "./adminCozinhaNav";
import { criarAcoesLogin, restaurarSessaoDaAba } from "./appLogin";

// ── Referência: cópia textual do App.jsx antigo (HEAD d6a889c7) ──────────────
// (só os invólucros foram acrescentados; usa os mesmos imports do App)
function antigoHelpers() {
// Resolve as permissões operacionais do usuário (compatível com o legado:
// admin/superAdmin = acesso total; sem op_* específico → deriva de kitchen/cashier).
function acessosOperacionais(user) {
  const base = acessosOperacionaisBase(user);
  return { ...base, entregas: !!user?.active && (base.total || (user.accessIds || []).includes("op_entregas")) };
}
function acessosOperacionaisBase(user) {
  const vazio = { pedidos: false, cozinha: false, bar: false, caixa: false, total: false };
  if (!user || !user.active) return vazio;
  const has = (id) => (user.accessIds || []).includes(id);
  const total = !!user.superAdmin || has("admin") || OP_MODULOS.every((m) => has(m.acesso));
  if (total) return { pedidos: true, cozinha: true, bar: true, caixa: true, total: true };
  // "op_managed" = o admin já configurou os acessos operacionais deste usuário
  // explicitamente (mesmo que todos off) → não usa o fallback legado.
  const temOpEspecifico = has("op_managed") || OP_MODULOS.some((m) => has(m.acesso));
  if (temOpEspecifico) return { pedidos: has("op_pedidos"), cozinha: has("op_cozinha"), bar: has("op_bar"), caixa: has("op_caixa"), total: false };
  // Legado: quem tinha "kitchen" via Pedidos/Cozinha/Bar; "cashier" via Caixa.
  return { pedidos: has("kitchen"), cozinha: has("kitchen"), bar: has("kitchen"), caixa: has("cashier"), total: false };
}
const temAcessoOperacional = (user) => { const p = acessosOperacionais(user); return p.pedidos || p.cozinha || p.bar || p.caixa || p.entregas; };

// Abas do menu principal (fora da Central Operacional /operacional).
const MENU_PRINCIPAL_IDS = ["admin", "tablet", "kitchen", "panel", "cashier"];
function temAcessoMenuPrincipal(user) {
  if (!user || !user.active) return false;
  if (user.superAdmin) return true;
  const ids = user.accessIds || [];
  return MENU_PRINCIPAL_IDS.some((id) => ids.includes(id));
}
/**
 * Pouso natural pós-login.
 * Operação Mobile (/operacional) SÓ quando o perfil é exclusivamente
 * operacional — sem admin/tablet/cozinha/painel/caixa do menu principal.
 * (admin e kitchen também “herdam” flags op_* via legado; isso NÃO pode
 * forçar /operacional no login.)
 */
function abaInicialDoUsuario(user) {
  if (!user || !user.active) return "blocked";
  const ids = user.accessIds || [];
  const has = (id) => ids.includes(id);
  if (user.superAdmin || has("admin")) return "admin";
  for (const id of ["tablet", "kitchen", "panel", "cashier"]) {
    if (has(id)) return id;
  }
  if (temAcessoOperacional(user)) return "opmobile";
  return "blocked";
}
// Usuário ativo, mas sem nenhuma tela liberada no cargo: não pode entrar.
// (Inativo tem a própria mensagem — fica fora daqui.)
const MSG_SEM_MODULO_LIBERADO = "Seu acesso ainda não foi liberado. Peça ao administrador da empresa para liberar suas telas em Usuários → Controle de acessos.";
function usuarioSemModuloLiberado(user) {
  return !!user && user.active !== false && abaInicialDoUsuario(user) === "blocked";
}
function perfilExclusivoOperacional(user) {
  return !!user && temAcessoOperacional(user) && !temAcessoMenuPrincipal(user);
}

// ── Redirect pós-login (legado) ──────────────────────────────────────────
// Antes: rota protegida sem sessão era salva em sessionStorage e reaberta
// após o login. Regra atual: no login com credenciais NÃO se reabre a
// página anterior — o usuário preenche e-mail/senha e pousa na tela
// inicial do perfil (abaInicialDoUsuario). F5 com sessão ativa continua
// na URL atual. Mantemos só a limpeza da chave antiga (sessões legadas).
const CHAVE_REDIRECT_POS_LOGIN = "pp_pos_login_redirect";
const CHAVE_SESSAO_ATIVA = "pp_sessao_ativa";
const CHAVE_SESSAO_EMAIL = "pp_sessao_email";
const CHAVE_RESTORE_ONCE = "pp_restore_once";
// Login recém-digitado (não F5/restauração) nesta aba — só sinaliza a
// oportunidade do convite de biometria (ver BiometriaEnrollDialog); consumido
// (removido) assim que o diálogo decide mostrar ou não, nunca persiste.
const CHAVE_LOGIN_RECENTE = "pp_login_recente";
function limparRedirectPosLogin() {
  try { sessionStorage.removeItem(CHAVE_REDIRECT_POS_LOGIN); } catch { /* sessionStorage indisponível */ }
}
function limparMarcadoresSessaoLocal() {
  try {
    sessionStorage.removeItem(CHAVE_SESSAO_ATIVA);
    sessionStorage.removeItem(CHAVE_SESSAO_EMAIL);
    sessionStorage.removeItem(CHAVE_RESTORE_ONCE);
  } catch { /* sessionStorage indisponível */ }
  limparRedirectPosLogin();
  limparLojaContextoPersistido();
}
function forcarUrlLogin() {
  try {
    aplicarEscritaHistorico(window.history, decidirHistoricoLogout(window.location.pathname));
  } catch { /* ignore */ }
}

  return { acessosOperacionais, temAcessoOperacional, temAcessoMenuPrincipal, abaInicialDoUsuario, usuarioSemModuloLiberado, perfilExclusivoOperacional, limparRedirectPosLogin, limparMarcadoresSessaoLocal, forcarUrlLogin, MSG_SEM_MODULO_LIBERADO, CHAVE_REDIRECT_POS_LOGIN, CHAVE_SESSAO_ATIVA, CHAVE_SESSAO_EMAIL, CHAVE_RESTORE_ONCE, CHAVE_LOGIN_RECENTE };
}

function antigo(ctx) {
  const { canAccess, notify, auditar, lojas, assinaturas, planos, planoModulos, liberacoes, loginForm, tableNumber, lojaAtual,
    setUsers, setCurrentUser, setMessage, setActiveTab, setAdminSection, setOpmobileTab, setCozinhaSetorInicial, setCozinhaBloqueadaPlano,
    setLojaContexto, setLojaContextoHydrated, setSessaoDispositivoPronta, setTableNumber, setLoginForm,
    logoutEmAndamentoRef, primeiraSyncRef, rotaInicialRef, currentUserRef } = ctx;
  const { usandoSupabaseAuth, loginSupabaseAuth, logoutSupabaseAuth, resolverEmailDoUsuario, validarLoginNoBanco, fetchUsuarioPorEmail,
    registrarLoginNegado, verificarDispositivoBloqueado, obterDeviceId, liberarMesaDispositivoNoLogout, encerrarSessaoAcesso, sessaoEntreAbas,
    ACCESS_EVENT, MSG_DISPOSITIVO_BLOQUEADO, mensagemErroAcesso, mensagemPorCodigoAuth } = ctx.servicos;
  const { temAcessoOperacional, abaInicialDoUsuario, usuarioSemModuloLiberado, limparRedirectPosLogin, limparMarcadoresSessaoLocal, forcarUrlLogin,
    MSG_SEM_MODULO_LIBERADO, CHAVE_SESSAO_ATIVA, CHAVE_SESSAO_EMAIL, CHAVE_RESTORE_ONCE, CHAVE_LOGIN_RECENTE } = antigoHelpers();
  // (única adaptação: o import() dinâmico do PDV virou ctx.precarregarCaixa())
  function aplicarLogin(credOk, { silencioso = false, forcarHome = false } = {}) {
    // Pré-carrega o chunk do PDV JÁ AQUI, antes do primeiro render com
    // activeTab "cashier": o useEffect([currentUser]) que fazia isso só
    // dispara depois do commit — tarde demais para quem já pousa direto no
    // caixa (login/restauração), que via o fallback do Suspense piscar antes
    // do PDV de verdade. import() do mesmo módulo é cacheado, então chamar
    // aqui e de novo naquele efeito não baixa o chunk duas vezes.
    if (canAccess(credOk, "cashier")) ctx.precarregarCaixa();
    const lojaDoUser = lojas.find((l) => l.id === credOk.lojaId);
    if (!credOk.superAdmin && lojaDoUser && lojaDoUser.licencaBloqueada === true) {
      notify("error", "Licença suspensa, entre em contato com o administrador do sistema."); return false;
    }
    if (!credOk.active || (lojaDoUser && lojaDoUser.active === false)) {
      notify("error", "Usuário inativo, entre em contato com o administrador do sistema."); return false;
    }
    // Primeiro ponto em que coexistem usuário autenticado e lojas do bootstrap.
    // Restaura a empresa em foco só depois dessa validação — nunca do initializer.
    // Sem empresa válida já escolhida, o super admin entra na empresa principal
    // (Burger Station); pode trocar depois pelo seletor de empresa.
    const lojaContextoSessao = hidratarLojaContextoPersistido(credOk, lojas, { lojaPrincipalId: LOJA_PRINCIPAL_SUPER_ADMIN_ID });
    setLojaContexto(lojaContextoSessao);
    setLojaContextoHydrated(true);
    setCurrentUser(credOk);
    auditar("login", "usuario", credOk.id, { email: credOk.email }, credOk);
    // Credenciais / pós-reload de login: SEMPRE home do perfil.
    // F5 silencioso (sem forcarHome): respeita a URL atual (mesma tela).
    const usarUrlAtual = silencioso && !forcarHome;
    if (usarUrlAtual) {
      const pathnameAlvo = window.location.pathname;
      const deepAdmin = pathnameAlvo.match(/^\/admin\/([^/?]+)/);
      const redirectOperacional = /^\/operacional(\/|$)/.test(pathnameAlvo);
      if (deepAdmin && deepAdmin[1] === "cozinha") {
        const rotaCozinha = resolverRotaAdminCozinha({
          user: credOk,
          search: window.location.search,
          planoCtx: montarContextoPlanoCozinha(credOk, { lojaContexto: lojaContextoSessao, assinaturas, planos, planoModulos, liberacoes }),
          temAcessoAdmin: canAccess(credOk, "admin"),
        });
        if (rotaCozinha.acao === "abrir") {
          setCozinhaBloqueadaPlano(false);
          setActiveTab("kitchen");
        } else if (rotaCozinha.acao === "admin_bloqueado") {
          setCozinhaBloqueadaPlano(true);
          setActiveTab("admin");
        } else if (rotaCozinha.acao === "painel_bloqueado") {
          setCozinhaBloqueadaPlano(true);
          setActiveTab("kitchen");
        } else {
          const home = abaInicialDoUsuario(credOk);
          if (home === "admin") setAdminSection("dashboard");
          setActiveTab(home);
        }
      } else if (deepAdmin && deepAdmin[1] !== "cozinha" && canAccess(credOk, "admin")) {
        setActiveTab("admin");
        setAdminSection(deepAdmin[1]);
      } else if (redirectOperacional && temAcessoOperacional(credOk)) {
        setActiveTab("opmobile");
      } else if (/^\/app\/([^/?]+)/.test(pathnameAlvo)) {
        // Deep-link / F5 em /app/<seg> (ex.: /app/caixa): resolve a aba de
        // destino JÁ no commit do restore — sem isso, o primeiro render usava
        // o pouso padrão do perfil (ex.: admin) e só depois do efeito de
        // rota (useEffect de deep-link abaixo) corrigia para a aba pedida,
        // o que piscava a tela errada por um frame antes do PDV/tela certa.
        const seg = pathnameAlvo.match(/^\/app\/([^/?]+)/)[1];
        const alvo = seg === "painel" ? "panel" : seg === "caixa" ? "cashier" : seg === "operacao" ? "opmobile" : "tablet";
        const liberado = alvo === "opmobile" ? temAcessoOperacional(credOk)
          : alvo === "tablet" ? (canAccess(credOk, "tablet") && !canAccess(credOk, "admin"))
          : canAccess(credOk, alvo);
        if (liberado) {
          setActiveTab(alvo);
        } else {
          const home = abaInicialDoUsuario(credOk);
          if (home === "admin") setAdminSection("dashboard");
          setActiveTab(home);
        }
      } else {
        const home = abaInicialDoUsuario(credOk);
        if (home === "admin") setAdminSection("dashboard");
        setActiveTab(home);
      }
    } else {
      limparRedirectPosLogin();
      setAdminSection("dashboard");
      setOpmobileTab("central");
      setCozinhaSetorInicial(null);
      const home = abaInicialDoUsuario(credOk);
      setActiveTab(home);
    }
    if (!silencioso) notify("success", `Acesso liberado para ${credOk.name}.`);
    return true;
  }

  async function login(credsOverride) {
    const creds = (credsOverride && credsOverride.usuario) ? credsOverride : loginForm;
    const usuario = String(creds.usuario || "").trim();
    const senha = creds.password != null ? String(creds.password) : "";
    if (!usuario || !senha) return notify("error", "Informe usuário e senha.");

    // Bloqueio de dispositivo (site/PWA) — antes de validar credenciais
    try {
      const blk = await verificarDispositivoBloqueado(obterDeviceId());
      if (blk?.blocked) {
        registrarLoginNegado({ email: usuario, motivo: "Dispositivo bloqueado" });
        return notify("error", blk.mensagem || MSG_DISPOSITIVO_BLOQUEADO);
      }
    } catch { /* best-effort — segue para validação normal */ }

    // Login por USUÁRIO (migration 298): o banco confere empresa + usuário +
    // senha e só então devolve o e-mail interno; o login no Supabase Auth
    // continua sendo feito por este navegador com esse e-mail. A tentativa
    // errada já fica registrada pelo próprio banco (LOGIN_DENIED).
    const resolvido = await resolverEmailDoUsuario({ lojaId: loginForm.empresaId ?? null, usuario, senha });
    if (!resolvido.ok) {
      return notify("error", resolvido.code === "NETWORK"
        ? mensagemErroAcesso("network")
        : mensagemPorCodigoAuth(resolvido.code));
    }
    const email = resolvido.email;
    // O banco diz qual forma da senha conferiu (como digitada, ou em caixa
    // alta/minúscula para quem cadastrou na fase da migration 300).
    const senhaAuth = resolvido.senhaForma === "MAIUSCULA" ? senha.toUpperCase()
      : resolvido.senhaForma === "MINUSCULA" ? senha.toLowerCase() : senha;

    // Modo Supabase Auth endurecido: autentica no Auth PRIMEIRO — nenhuma
    // leitura protegida por RLS é tentada antes de existir um JWT, e o
    // perfil só é resolvido (autenticado) depois do signIn confirmar.
    // validarLoginNoBanco() é EXCLUSIVA do modo legacy: no HML endurecido,
    // app_validar_login não é exposta para `anon` e /api/login-banco não
    // roda localmente, então chamá-la antes do Auth sempre resulta DB_ERROR.
    if (usandoSupabaseAuth()) {
      return loginComSupabaseAuth(email, senhaAuth);
    }

    // ── Modo legacy: fonte da verdade é tab_usuarios (e-mail + senha),
    // validada SEMPRE no servidor (RPC app_validar_login ou API
    // /api/login-banco). Fase 7.2: sem comparação de senha no cliente e
    // sem fallback em memória.
    let credOk;
    try {
      const v = await validarLoginNoBanco(email, senha);
      credOk = v?.usuario || null;
    } catch (e) {
      const code = e?.code || "";
      if (code === "INACTIVE") {
        registrarLoginNegado({ email, motivo: "Usuário inativo" });
        return notify("error", e.message || "Usuário inativo, entre em contato com o administrador do sistema.");
      }
      if (code === "INVALID_CREDENTIALS" || e?.status === 401) {
        registrarLoginNegado({ email, motivo: "Credenciais inválidas" });
        return notify("error", "Usuário ou senha incorretos.");
      }
      if (code === "TOO_MANY_ATTEMPTS") {
        registrarLoginNegado({ email, motivo: "Muitas tentativas" });
        return notify("error", e.message);
      }
      // Qualquer outra falha (rede/banco) é genérica — nunca cai para uma
      // comparação local de senha.
      registrarLoginNegado({ email, motivo: "Falha ao validar acesso" });
      return notify("error", mensagemErroAcesso(e?.message));
    }

    if (!credOk) {
      registrarLoginNegado({ email, motivo: "Credenciais inválidas" });
      return notify("error", "Usuário ou senha incorretos.");
    }
    if (credOk.active === false) {
      registrarLoginNegado({ email, motivo: "Usuário inativo" });
      return notify("error", "Usuário inativo, entre em contato com o administrador do sistema.");
    }
    // Etapa de identificação por CNPJ/CPF (ver LoginEmpresaStep/LoginPage):
    // credenciais válidas, mas de outra empresa, não entram — super admin
    // não tem loja fixa, então fica de fora desta conferência.
    if (!credOk.superAdmin && loginForm.empresaId && credOk.lojaId !== loginForm.empresaId) {
      registrarLoginNegado({ email, motivo: "Credenciais de outra empresa" });
      return notify("error", "Essas credenciais não pertencem à empresa informada. Confira o CNPJ/CPF ou troque a empresa.");
    }

    if (usuarioSemModuloLiberado(credOk)) {
      registrarLoginNegado({ email, motivo: "Sem telas liberadas" });
      return notify("error", MSG_SEM_MODULO_LIBERADO);
    }

    // A lista global de usuários NUNCA guarda senha.
    const credLista = credOk;
    setUsers((cur) => (cur.some((u) => u.id === credLista.id) ? cur : [credLista, ...cur]));

    // A senha digitada permanece SOMENTE em memória, no usuário da sessão,
    // para autorizar as RPCs administrativas (app_admin_*). Nunca é lida de
    // uma resposta, nem persistida, nem exibida, nem registrada em log.
    const credSessao = { ...credOk, password: senha };

    // Persiste sessão da aba. Prende URL em /login para o histórico da tela
    // anterior NÃO virar destino do restore silencioso.
    try {
      sessionStorage.setItem(CHAVE_SESSAO_ATIVA, "1");
      sessionStorage.setItem(CHAVE_SESSAO_EMAIL, email);
      sessionStorage.setItem(CHAVE_LOGIN_RECENTE, "1");
    } catch { /* ignore */ }
    forcarUrlLogin();

    if (!aplicarLogin(credSessao, { forcarHome: true })) return;
  }

  // ── Login Supabase Auth (modo endurecido) ───────────────────────
  // Ordem obrigatória: signInWithPassword no Auth → só com JWT confirmado
  // é que o perfil é resolvido (fetchUsuarioPorEmail, autenticado — mesmo
  // caminho já usado pelo restore de sessão no F5, ver linha ~865). Sem
  // sessão, NENHUMA leitura de tab_usuarios é tentada como `anon`. Falha de
  // credencial NUNCA cai para validarLoginNoBanco nem para /api/login-banco
  // (o self-healing dessa rota permanece só dentro de validarLoginNoBanco,
  // fora deste caminho, e não é chamado no modo Supabase Auth).
  async function loginComSupabaseAuth(email, senha) {
    const r = await loginSupabaseAuth(email, senha);
    if (!r.ok) {
      const raw = String(r.error || "").toLowerCase();
      const infra = /fetch|network|timeout|conex|offline|service_role|não configurada/.test(raw);
      registrarLoginNegado({ email, motivo: infra ? "Falha ao autenticar (infra)" : "Credenciais inválidas" });
      return notify("error", mensagemErroAcesso(r.error));
    }

    // JWT confirmado: prende a sessão da aba ANTES de resolver o perfil,
    // para um F5 no meio do caminho não reabrir a tela de login "deslogada".
    try {
      sessionStorage.setItem(CHAVE_SESSAO_ATIVA, "1");
      sessionStorage.setItem(CHAVE_SESSAO_EMAIL, email);
    } catch { /* ignore */ }
    forcarUrlLogin();

    // Perfil resolvido SOMENTE com a sessão Auth ativa (RPC/SELECT sob RLS
    // autenticado) — nunca com a chave anon e nunca com dado mockado.
    let credOk = null;
    try { credOk = await fetchUsuarioPorEmail(email); } catch { credOk = null; }

    // Fail-closed: sem perfil, perfil inativo ou leitura autenticada que
    // falhou → desfaz a sessão Auth recém-criada e não libera acesso.
    if (!credOk || credOk.active === false) {
      registrarLoginNegado({ email, motivo: credOk ? "Usuário inativo" : "Perfil não encontrado/validável" });
      limparMarcadoresSessaoLocal();
      try { await logoutSupabaseAuth({ todosOsAparelhos: credOk?.active === false }); } catch { /* ignore */ }
      return notify("error", credOk
        ? "Usuário inativo, entre em contato com o administrador do sistema."
        : "Usuário ou senha incorretos.");
    }
    // Etapa de identificação por CNPJ/CPF (ver LoginEmpresaStep/LoginPage):
    // credenciais válidas, mas de outra empresa, não entram — mesmo
    // fail-closed do bloco acima, desfaz a sessão Auth já criada. Super
    // admin não tem loja fixa, então fica de fora desta conferência.
    if (!credOk.superAdmin && loginForm.empresaId && credOk.lojaId !== loginForm.empresaId) {
      registrarLoginNegado({ email, motivo: "Credenciais de outra empresa" });
      limparMarcadoresSessaoLocal();
      try { await logoutSupabaseAuth(); } catch { /* ignore */ }
      return notify("error", "Essas credenciais não pertencem à empresa informada. Confira o CNPJ/CPF ou troque a empresa.");
    }
    // Senha certa, mas o cargo não tem nenhuma tela liberada: não entra.
    if (usuarioSemModuloLiberado(credOk)) {
      registrarLoginNegado({ email, motivo: "Sem telas liberadas" });
      limparMarcadoresSessaoLocal();
      try { await logoutSupabaseAuth(); } catch { /* ignore */ }
      return notify("error", MSG_SEM_MODULO_LIBERADO);
    }

    // A lista global de usuários NUNCA guarda senha (fetchUsuarioPorEmail já
    // não a retorna).
    setUsers((cur) => (cur.some((u) => u.id === credOk.id) ? cur : [credOk, ...cur]));

    // Reload existente restaura a sessão: o bootstrap autenticado assume
    // dbReady=true e aplicarLogin roda no restore silencioso pós-credenciais
    // (mesmo fluxo de sempre, ver useEffect de restauração ~linha 817).
    try { sessionStorage.setItem(CHAVE_RESTORE_ONCE, "1"); } catch { /* falha aqui não impede o restante */ }
    forcarUrlLogin();
    window.location.replace(`${window.location.origin}/login`);
  }

  async function logout() {
    // Idempotência: uma segunda chamada concorrente (ex.: popstate +
    // revogação remota quase simultâneas) não deve reexecutar o lifecycle.
    if (logoutEmAndamentoRef.current) return;
    // Trava o heartbeat de dispositivo ANTES de tudo — impede que ele
    // reenvie mesa:"<atual>" concorrentemente enquanto o cleanup explícito
    // abaixo tenta liberar a mesa (ver reportar() no efeito de heartbeat).
    logoutEmAndamentoRef.current = true;
    // Bloqueia a sessão do dispositivo IMEDIATAMENTE, antes de qualquer
    // await — só volta a true depois de um novo app_sessao_iniciar
    // bem-sucedido (onSessionStarted do useUserSessionHeartbeat, acima).
    setSessaoDispositivoPronta(false);
    try {
      // Libera a mesa deste aparelho ANTES de encerrar a sessão de acesso e o
      // JWT — app_dispositivo_registrar (migration 125) exige session_token
      // (sessionStorage) + JWT válidos para provar ownership; depois de
      // encerrarSessaoAcesso()/logoutSupabaseAuth() essa prova não existe mais
      // e o cleanup falharia sempre com device_session_mismatch.
      await liberarMesaDispositivoNoLogout({ tableNumber, lojaId: lojaAtual ?? null });

      // Ao sair, libera a mesa fixa deste aparelho para que o próximo login
      // peça a seleção da mesa novamente (e libere a mesa para outros).
      // Encerra a sessão de acesso ANTES do signOut (precisa do JWT ainda válido).
      try { await encerrarSessaoAcesso({ eventType: ACCESS_EVENT.LOGOUT }); } catch { /* best-effort */ }
      try { localStorage.removeItem("pp_tablet_mesa"); } catch { /* falha aqui não impede o restante */ }
      limparMarcadoresSessaoLocal();
      forcarUrlLogin();
      primeiraSyncRef.current = true; // próxima sessão recomeça normalizando a URL
      rotaInicialRef.current = false; // permite reaplicar rota no próximo login/F5
      // Aguarda signOut: JWT residual auto-restaurava a tela anterior no 2º login.
      if (usandoSupabaseAuth()) {
        try { await logoutSupabaseAuth(); } catch { /* ignore */ }
      }
      // Sair numa aba desloga todas as abas do sistema neste navegador.
      sessaoEntreAbas().avisarSaida();
      setTableNumber("");
      setLoginForm({ usuario: "", password: "" });
      setAdminSection("dashboard");
      setLojaContexto(null);
      setLojaContextoHydrated(false);
      setOpmobileTab("central");
      setCozinhaSetorInicial(null);
      currentUserRef.current = null; // já vale antes do próximo render
      setCurrentUser(null);
      setActiveTab("tablet");
      setMessage({ type: "", text: "" });
    } finally {
      // Guard de reentrância APENAS: reseta assim que esta execução termina
      // (sucesso ou falha inesperada), para não bloquear uma chamada de
      // logout() futura legítima. Quem continua impedindo heartbeat/
      // revogação fora de uma execução de logout é sessaoDispositivoPronta
      // (permanece false até o próximo app_sessao_iniciar bem-sucedido) —
      // não este ref.
      logoutEmAndamentoRef.current = false;
    }
  }
  return { aplicarLogin, login, loginComSupabaseAuth, logout };
}

function antigoRestaurar(ctx) {
  const { dbReady, users, setUsers, setMessage, setAuthResolved, aplicarLogin } = ctx;
  const { usandoSupabaseAuth, getSessionEmail, logoutSupabaseAuth, verificarSessaoAuth, limparSessionToken, fetchUsuarioPorEmail, MSG_SESSAO_ENCERRADA, MSG_SESSAO_SEM_CONEXAO } = ctx.servicos;
  const { usuarioSemModuloLiberado, limparRedirectPosLogin, limparMarcadoresSessaoLocal, forcarUrlLogin, MSG_SEM_MODULO_LIBERADO,
    CHAVE_SESSAO_ATIVA, CHAVE_SESSAO_EMAIL, CHAVE_RESTORE_ONCE, CHAVE_LOGIN_RECENTE } = antigoHelpers();
  return (async () => {
      try {
        let sessaoAtiva = false;
        let emailSalvo = "";
        let pousoHomePosLogin = false;
        try {
          sessaoAtiva = sessionStorage.getItem(CHAVE_SESSAO_ATIVA) === "1";
          emailSalvo = String(sessionStorage.getItem(CHAVE_SESSAO_EMAIL) || "").trim().toLowerCase();
          if (sessionStorage.getItem(CHAVE_RESTORE_ONCE) === "1") {
            sessionStorage.removeItem(CHAVE_RESTORE_ONCE);
            sessaoAtiva = true;
            // Reload imediatamente após preencher credenciais → home do perfil,
            // nunca a URL/histórico da tela anterior.
            pousoHomePosLogin = true;
          }
        } catch { /* sessionStorage indisponível */ }

        // Não depende de `dbReady`: o bootstrap protegido agora só roda com
        // o marcador da aba presente (ver efeito de carregamento inicial),
        // então uma sessão órfã (JWT sem `pp_sessao_ativa`) nunca deixa
        // `dbReady` virar true — mas ainda precisa ser detectada aqui para
        // ser encerrada corretamente logo abaixo.
        let emailJwt = null;
        if (usandoSupabaseAuth()) {
          try { emailJwt = await getSessionEmail(); } catch { emailJwt = null; }
        }

        // Sem marcador de sessão da aba: fica no login. Se sobrou JWT de um
        // logout incompleto, encerra para não auto-entrar na tela anterior.
        if (!sessaoAtiva) {
          if (emailJwt && usandoSupabaseAuth()) {
            try { await logoutSupabaseAuth(); } catch { /* ignore */ }
          }
          limparMarcadoresSessaoLocal();
          forcarUrlLogin();
          setAuthResolved(true);
          return;
        }

        // Falha de rede não desloga: marcadores e JWT ficam para o próximo
        // recarregamento; a tela de login só explica o que houve.
        const manterSessaoParaRecarregar = () => {
          forcarUrlLogin();
          setMessage({ type: "error", text: MSG_SESSAO_SEM_CONEXAO });
        };
        const estadoAuth = usandoSupabaseAuth() ? await verificarSessaoAuth() : null;
        if (estadoAuth === "ausente") {
          limparMarcadoresSessaoLocal();
          limparSessionToken();
          forcarUrlLogin();
          setMessage({ type: "error", text: MSG_SESSAO_ENCERRADA });
          return;
        }
        // Sessão sem confirmação, ou confirmada mas sem os dados carregados.
        if (estadoAuth === "indefinida" || (estadoAuth === "presente" && !dbReady)) {
          manterSessaoParaRecarregar();
          return;
        }

        const email = emailJwt || emailSalvo || null;
        if (!email || !dbReady) {
          limparMarcadoresSessaoLocal();
          if (usandoSupabaseAuth()) try { await logoutSupabaseAuth(); } catch { /* ignore */ }
          forcarUrlLogin();
          setAuthResolved(true);
          return;
        }

        let u = users.find((x) => (x.email || "").toLowerCase() === email.toLowerCase());
        if (!u) {
          let falhaNaLeitura = false;
          try { u = await fetchUsuarioPorEmail(email); } catch { u = null; falhaNaLeitura = true; }
          if (falhaNaLeitura && usandoSupabaseAuth()) {
            manterSessaoParaRecarregar();
            return;
          }
          if (u) setUsers((cur) => (cur.some((x) => x.id === u.id) ? cur : [...cur, u]));
        }
        if (usuarioSemModuloLiberado(u)) {
          // Sessão restaurada de quem não tem mais nenhuma tela liberada.
          limparMarcadoresSessaoLocal();
          if (usandoSupabaseAuth()) try { await logoutSupabaseAuth(); } catch { /* ignore */ }
          forcarUrlLogin();
          setMessage({ type: "error", text: MSG_SEM_MODULO_LIBERADO });
        } else if (u && u.active !== false) {
          limparRedirectPosLogin();
          if (pousoHomePosLogin) {
            forcarUrlLogin();
            try { sessionStorage.setItem(CHAVE_LOGIN_RECENTE, "1"); } catch { /* ignore */ }
          }
          aplicarLogin(u, { silencioso: true, forcarHome: pousoHomePosLogin });
        } else {
          limparMarcadoresSessaoLocal();
          // Usuário inativado perde o acesso em todos os aparelhos.
          if (usandoSupabaseAuth()) try { await logoutSupabaseAuth({ todosOsAparelhos: u?.active === false }); } catch { /* ignore */ }
          forcarUrlLogin();
        }
      } finally {
        setAuthResolved(true);
      }
    })();
}

// ── Harness ──────────────────────────────────────────────────────────────────
const clonar = (v) => (v === undefined ? "__undefined__" : JSON.parse(JSON.stringify(v)));
const BASE = { active: true, accessIds: [] };
const USERS = {
  admin: { ...BASE, id: 1, name: "Ana", email: "a@x.com", lojaId: 7, accessIds: ["admin"] },
  sup: { ...BASE, id: 2, name: "Super", email: "s@x.com", lojaId: null, superAdmin: true },
  caixa: { ...BASE, id: 3, name: "Caixa", email: "c@x.com", lojaId: 7, accessIds: ["cashier"] },
  cozinha: { ...BASE, id: 4, name: "Coz", email: "k@x.com", lojaId: 7, accessIds: ["kitchen"] },
  op: { ...BASE, id: 5, name: "Op", email: "o@x.com", lojaId: 7, accessIds: ["op_managed", "op_pedidos"] },
  semModulo: { ...BASE, id: 6, name: "Zero", email: "z@x.com", lojaId: 7 },
  inativo: { ...BASE, id: 7, name: "Off", email: "i@x.com", lojaId: 7, active: false, accessIds: ["admin"] },
  tablet: { ...BASE, id: 8, name: "Tab", email: "t@x.com", lojaId: 7, accessIds: ["tablet"] },
  licenca: { ...BASE, id: 9, name: "Lic", email: "l@x.com", lojaId: 8, accessIds: ["admin"] },
  lojaInativa: { ...BASE, id: 10, name: "Inat", email: "li@x.com", lojaId: 9, accessIds: ["admin"] },
  painel: { ...BASE, id: 11, name: "Pn", email: "p@x.com", lojaId: 7, accessIds: ["panel", "cashier", "tablet"] },
  adminTablet: { ...BASE, id: 12, name: "AT", email: "at@x.com", lojaId: 7, accessIds: ["admin", "tablet", "cashier"] },
  ativoUndef: { id: 13, name: "Und", email: "u@x.com", lojaId: 7, accessIds: ["admin"] },
};
const LOJAS = [{ id: 7, active: true }, { id: 8, active: true, licencaBloqueada: true }, { id: 9, active: false }, { id: 10, active: true }];
const PLANOS = {
  vazio: { assinaturas: [], planos: [], planoModulos: [], liberacoes: [] },
  cheio: { assinaturas: [{ lojaId: 7, planoId: 1 }], planos: [{ id: 1, slug: "basico" }], planoModulos: [{ planoId: 1, podeAcessar: true, moduloSlug: "dashboard" }], liberacoes: [{ lojaId: 7, tela: "cozinha", modo: "removido" }] },
};

function canAccess(user, id) { return Boolean(user && user.active && user.accessIds.includes(id)); }

function montar(cen) {
  const log = [];
  const reg = (nome, ...args) => log.push([nome, clonar(args)]);
  const refs = {
    logoutEmAndamentoRef: { current: !!cen.emAndamento },
    primeiraSyncRef: { current: false },
    rotaInicialRef: { current: true },
    currentUserRef: { current: { id: 1 } },
  };
  const lanca = (nome) => { if (cen.lanca === nome) throw cen.erro ?? new Error("boom " + nome); };
  const plano = PLANOS[cen.plano || "vazio"];
  const ctx = {
    canAccess: (u, id) => canAccess(u, id),
    notify: (t, x) => { reg("notify", t, x); return "ret-notify"; },
    auditar: (...a) => reg("auditar", ...a),
    lojas: cen.lojas ?? LOJAS,
    ...plano,
    loginForm: cen.loginForm ?? { usuario: "form", password: "fp" },
    tableNumber: cen.tableNumber ?? "5",
    lojaAtual: cen.lojaAtual ?? 7,
    dbReady: cen.dbReady,
    users: cen.users ?? [],
    setUsers: (f) => reg("setUsers", typeof f === "function" ? f(cen.users ?? []) : f),
    setCurrentUser: (f) => reg("setCurrentUser", typeof f === "function" ? f(null) : f),
    setMessage: (m) => reg("setMessage", m),
    setActiveTab: (v) => reg("setActiveTab", v),
    setAdminSection: (v) => reg("setAdminSection", v),
    setOpmobileTab: (v) => reg("setOpmobileTab", v),
    setCozinhaSetorInicial: (v) => reg("setCozinhaSetorInicial", v),
    setCozinhaBloqueadaPlano: (v) => reg("setCozinhaBloqueadaPlano", v),
    setLojaContexto: (v) => reg("setLojaContexto", v),
    setLojaContextoHydrated: (v) => reg("setLojaContextoHydrated", v),
    setSessaoDispositivoPronta: (v) => reg("setSessaoDispositivoPronta", v),
    setTableNumber: (v) => reg("setTableNumber", v),
    setLoginForm: (v) => reg("setLoginForm", v),
    setAuthResolved: (v) => reg("setAuthResolved", v),
    aplicarLogin: (...a) => { reg("aplicarLogin", ...a); return "ret-aplicar"; },
    precarregarCaixa: () => reg("precarregarCaixa"),
    ...refs,
    logoutEmAndamento: () => refs.logoutEmAndamentoRef.current,
    setLogoutEmAndamento: (v) => { refs.logoutEmAndamentoRef.current = v; },
    prepararProximaSessao: () => { refs.primeiraSyncRef.current = true; refs.rotaInicialRef.current = false; },
    zerarUsuarioAtualRef: () => { refs.currentUserRef.current = null; },
    servicos: {
      usandoSupabaseAuth: () => { reg("usandoSupabaseAuth"); return !!cen.auth; },
      loginSupabaseAuth: async (e, s) => { reg("loginSupabaseAuth", e, s); lanca("loginSupabaseAuth"); return cen.loginAuth ?? { ok: true }; },
      logoutSupabaseAuth: async (...a) => { reg("logoutSupabaseAuth", ...a); lanca("logoutSupabaseAuth"); },
      resolverEmailDoUsuario: async (p) => { reg("resolverEmailDoUsuario", p); lanca("resolverEmail"); return cen.resolvido ?? { ok: true, email: "a@x.com" }; },
      validarLoginNoBanco: async (e, s) => {
        reg("validarLoginNoBanco", e, s);
        if (cen.validarErro) throw cen.validarErro;
        return cen.validado === undefined ? { usuario: USERS.admin } : cen.validado;
      },
      fetchUsuarioPorEmail: async (e) => { reg("fetchUsuarioPorEmail", e); lanca("fetchUsuario"); return cen.perfil === undefined ? USERS.admin : cen.perfil; },
      getSessionEmail: async () => { reg("getSessionEmail"); lanca("getSessionEmail"); return cen.emailJwt ?? null; },
      verificarSessaoAuth: async () => { reg("verificarSessaoAuth"); return cen.estadoAuth ?? "presente"; },
      limparSessionToken: () => reg("limparSessionToken"),
      registrarLoginNegado: (p) => reg("registrarLoginNegado", p),
      verificarDispositivoBloqueado: async (id) => { reg("verificarDispositivoBloqueado", id); lanca("verificarDispositivo"); return cen.bloqueio ?? null; },
      obterDeviceId: () => "dev-1",
      liberarMesaDispositivoNoLogout: async (p) => { reg("liberarMesa", p); lanca("liberarMesa"); },
      encerrarSessaoAcesso: async (p) => { reg("encerrarSessaoAcesso", p); lanca("encerrarSessao"); },
      sessaoEntreAbas: () => ({ avisarSaida: () => { reg("avisarSaida"); lanca("avisarSaida"); } }),
      ACCESS_EVENT: { LOGOUT: "LOGOUT" },
      MSG_DISPOSITIVO_BLOQUEADO: "Dispositivo bloqueado (padrão)",
      MSG_SESSAO_ENCERRADA: "Sessão encerrada",
      MSG_SESSAO_SEM_CONEXAO: "Sem conexão",
      mensagemErroAcesso: (m) => `erroAcesso(${m})`,
      mensagemPorCodigoAuth: (c) => `codigo(${c})`,
    },
  };
  return { ctx, log, refs };
}

function preparar(cen) {
  sessionStorage.clear(); localStorage.clear();
  for (const [k, v] of Object.entries(cen.sessao || {})) sessionStorage.setItem(k, v);
  for (const [k, v] of Object.entries(cen.local || {})) localStorage.setItem(k, v);
  window.history.replaceState({ ini: 1 }, "", cen.url || "/login");
}

async function rodar(fabrica, cen, chamada) {
  preparar(cen);
  const erros = vi.spyOn(console, "error").mockImplementation(() => {});
  const { ctx, log, refs } = montar(cen);
  const alvo = fabrica(ctx);
  let retorno; let erro = null;
  try { retorno = await chamada(alvo, ctx); } catch (e) { erro = e === null ? "NULO" : (typeof e === "string" ? e : `${e.message}|${e.code ?? ""}`); }
  const navegacoes = erros.mock.calls.filter((c) => String(c[0]?.message ?? c[0]).includes("navigation")).length;
  erros.mockRestore();
  return {
    retorno: clonar(retorno), erro, log, navegacoes,
    refs: clonar(Object.fromEntries(Object.entries(refs).map(([k, v]) => [k, v.current]))),
    sessao: Object.fromEntries(Object.keys(sessionStorage).sort().map((k) => [k, sessionStorage.getItem(k)])),
    local: Object.fromEntries(Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)])),
    url: window.location.pathname + window.location.search,
    hist: window.history.state,
  };
}

const fabNova = (ctx) => criarAcoesLogin(ctx);
const fabVelha = (ctx) => antigo(ctx);

async function comparar(cen, chamada, rotulo) {
  const velho = await rodar(fabVelha, cen, chamada);
  const novo = await rodar(fabNova, cen, chamada);
  expect(novo, `${rotulo} ${JSON.stringify(cen)}`).toEqual(velho);
  return velho;
}

beforeEach(() => { vi.spyOn(Date, "now").mockReturnValue(1700000000000); });
afterEach(() => { vi.restoreAllMocks(); });

describe("appLogin — aplicarLogin igual ao antigo", () => {
  it("todas as combinações de perfil, URL e opções", async () => {
    const URLS = ["/login", "/", "/admin/produtos", "/admin/cozinha?setor=3", "/admin/cozinha", "/operacional/pedidos", "/operacional", "/app/caixa", "/app/painel", "/app/operacao", "/app/mesa", "/app/", "/outra"];
    const vistos = new Set();
    let n = 0;
    for (const chave of Object.keys(USERS)) {
      for (const url of URLS) {
        for (const [silencioso, forcarHome] of [[false, false], [true, false], [true, true], [false, true]]) {
          for (const plano of ["vazio", "cheio"]) {
            for (const local of [undefined, { "pedidoPrime:lojaContexto": JSON.stringify({ userId: 2, lojaId: 10 }) }]) {
              const cen = { url, plano, local };
              const r = await comparar(cen, (a) => a.aplicarLogin(USERS[chave], { silencioso, forcarHome }), `aplicar ${chave} ${url} ${silencioso} ${forcarHome}`);
              r.log.filter(([nome]) => nome === "setCozinhaBloqueadaPlano").forEach(([, a]) => vistos.add(JSON.stringify(a)));
              n++;
            }
          }
        }
      }
    }
    expect(n).toBeGreaterThan(2000);
    expect(vistos.size).toBeGreaterThan(0);
  }, 120000);

  it("sem segundo argumento e com loja da empresa em foco", async () => {
    for (const chave of Object.keys(USERS)) {
      await comparar({ url: "/admin/x" }, (a) => a.aplicarLogin(USERS[chave]), "aplicar sem opções");
      await comparar({ url: "/admin/x", lojas: [] }, (a) => a.aplicarLogin(USERS[chave], { silencioso: true }), "aplicar sem lojas");
    }
  });
});

describe("appLogin — login igual ao antigo", () => {
  it("caminhos antes do Auth (credenciais, dispositivo, resolução do e-mail)", async () => {
    const CREDS = [{ usuario: " joao ", password: "Senha1 " }, { usuario: "joao", password: "" }, { usuario: "", password: "x" }, { usuario: "j", password: 0 }, undefined, { usuario: "x" }, { password: "p" }];
    const BLOQ = [null, { blocked: true, mensagem: "Aparelho bloqueado" }, { blocked: true }, { blocked: false }];
    const RES = [
      { ok: false, code: "NETWORK" }, { ok: false, code: "BAD" }, { ok: false }, { ok: true, email: "e@x.com" },
      { ok: true, email: "e@x.com", senhaForma: "MAIUSCULA" }, { ok: true, email: "e@x.com", senhaForma: "MINUSCULA" }, { ok: true, email: "e@x.com", senhaForma: "OUTRA" },
    ];
    for (const creds of CREDS) for (const bloqueio of BLOQ) for (const lanca of [null, "verificarDispositivo"]) for (const resolvido of RES) {
      for (const auth of [true, false]) for (const loginForm of [{ usuario: "form", password: "fp" }, { usuario: "f", password: "p", empresaId: 7 }]) {
        await comparar({ bloqueio, lanca, resolvido, auth, loginForm, sessao: {}, loginAuth: { ok: false, error: "x" }, validado: null }, (a) => a.login(creds), "login pré-auth");
      }
    }
  }, 120000);

  it("modo legacy: resposta do banco", async () => {
    const ERROS = [
      { code: "INACTIVE", message: "Conta parada" }, { code: "INACTIVE" }, { code: "INVALID_CREDENTIALS" }, { status: 401 }, { code: "TOO_MANY_ATTEMPTS", message: "Muitas" },
      { code: "OUTRO", message: "falha de rede" }, { message: "so mensagem" }, null, new Error("net"),
    ];
    const RESPOSTAS = [
      ...Object.values(USERS).map((usuario) => ({ usuario })), null, undefined, {}, { usuario: null },
    ];
    for (const empresaId of [undefined, null, 7, 8]) for (const resolvido of [{ ok: true, email: "e@x.com" }, { ok: true, email: "e@x.com", senhaForma: "MAIUSCULA" }]) {
      const base = { auth: false, resolvido, loginForm: { usuario: "form", password: "fp", empresaId } };
      for (const validarErro of ERROS) await comparar({ ...base, validarErro }, (a) => a.login({ usuario: "u", password: "Abc" }), "legacy erro");
      for (const validado of RESPOSTAS) for (const url of ["/login", "/admin/produtos"]) await comparar({ ...base, validado, url }, (a) => a.login({ usuario: "u", password: "Abc" }), "legacy ok");
    }
  }, 120000);

  it("modo Supabase Auth", async () => {
    const AUTH = [{ ok: true }, { ok: false, error: "Failed to fetch" }, { ok: false, error: "network timeout" }, { ok: false, error: "Invalid login" }, { ok: false }, { ok: false, error: "service_role não configurada" }];
    const PERFIS = [...Object.values(USERS), null, undefined];
    for (const empresaId of [undefined, 7, 8]) for (const loginAuth of AUTH) {
      const base = { auth: true, loginAuth, loginForm: { usuario: "form", password: "fp", empresaId }, resolvido: { ok: true, email: "e@x.com", senhaForma: "MAIUSCULA" } };
      if (!loginAuth.ok) { await comparar(base, (a) => a.login({ usuario: "u", password: "Abc" }), "auth falha"); continue; }
      for (const perfil of PERFIS) {
        await comparar({ ...base, perfil }, (a) => a.login({ usuario: "u", password: "Abc" }), "auth perfil");
        await comparar({ ...base, perfil, lanca: "logoutSupabaseAuth" }, (a) => a.login({ usuario: "u", password: "Abc" }), "auth perfil logout falha");
      }
      await comparar({ ...base, lanca: "fetchUsuario" }, (a) => a.login({ usuario: "u", password: "Abc" }), "auth leitura falha");
    }
  }, 120000);

  it("a senha digitada só vai ao Auth e ao usuário da sessão (memória), nunca ao storage", async () => {
    const cen = { auth: false, validado: { usuario: USERS.admin }, resolvido: { ok: true, email: "a@x.com" } };
    const r = await rodar(fabNova, cen, (a) => a.login({ usuario: "u", password: "SenhaSecreta9" }));
    expect(JSON.stringify(r.sessao)).not.toContain("SenhaSecreta9");
    expect(JSON.stringify(r.local)).not.toContain("SenhaSecreta9");
    expect(JSON.stringify(r.log.filter(([n]) => n !== "setCurrentUser" && n !== "auditar" && n !== "validarLoginNoBanco" && n !== "resolverEmailDoUsuario"))).not.toContain("SenhaSecreta9");
  });
});

describe("appLogin — logout igual ao antigo", () => {
  it("combinações de falhas e modos", async () => {
    const LANCA = [null, "liberarMesa", "encerrarSessao", "logoutSupabaseAuth", "avisarSaida"];
    for (const emAndamento of [false, true]) for (const auth of [true, false]) for (const lanca of LANCA) for (const erro of [undefined, "texto"]) {
      for (const tableNumber of ["5", ""]) for (const lojaAtual of [7, null, undefined]) {
        const cen = { emAndamento, auth, lanca, erro, tableNumber, lojaAtual, sessao: { pp_sessao_ativa: "1", pp_sessao_email: "a@x.com", pp_restore_once: "1", pp_login_recente: "1" }, local: { pp_tablet_mesa: "5", "pedidoPrime:lojaContexto": "{}", outra: "fica" }, url: "/admin/produtos" };
        await comparar(cen, (a) => a.logout(), "logout");
      }
    }
  });
});

async function compararRestaurar(cen) {
  const velho = await rodar(() => ({}), cen, (_a, ctx) => antigoRestaurar(ctx));
  const novo = await rodar(() => ({}), cen, (_a, ctx) => restaurarSessaoDaAba(ctx));
  expect(novo, JSON.stringify(cen)).toEqual(velho);
}

describe("restaurarSessaoDaAba — igual ao efeito antigo", () => {
  it("todas as combinações de marcas, Auth, banco e usuário", async () => {
    const MARCAS = [
      {}, { pp_sessao_ativa: "1" }, { pp_sessao_ativa: "1", pp_sessao_email: " A@X.com " }, { pp_sessao_ativa: "0", pp_sessao_email: "a@x.com" },
      { pp_restore_once: "1" }, { pp_restore_once: "1", pp_sessao_email: "a@x.com" }, { pp_sessao_ativa: "1", pp_restore_once: "1", pp_sessao_email: "s@x.com" }, { pp_sessao_email: "a@x.com" },
    ];
    const USUARIOS_LISTA = { nenhum: [], ativo: [USERS.admin], inativo: [USERS.inativo], semModulo: [USERS.semModulo], sup: [USERS.sup], caixa: [USERS.caixa] };
    let n = 0;
    for (const sessao of MARCAS) for (const auth of [true, false]) for (const emailJwt of [null, "a@x.com", "S@X.COM", "novo@x.com"]) for (const estadoAuth of ["ausente", "indefinida", "presente", null, undefined]) {
      for (const dbReady of [true, false]) for (const [nome, users] of Object.entries(USUARIOS_LISTA)) for (const perfil of [USERS.admin, USERS.inativo, USERS.semModulo, null]) for (const lanca of [null, "fetchUsuario", "getSessionEmail", "logoutSupabaseAuth"]) {
        const cen = { sessao, auth, emailJwt, estadoAuth, dbReady, users, perfil, lanca, url: "/admin/produtos", nome };
        await compararRestaurar(cen);
        n++;
      }
    }
    expect(n).toBeGreaterThan(10000);
  }, 240000);
});



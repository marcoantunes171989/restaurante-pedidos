/** @vitest-environment jsdom */
//
// Caracterização de appLogin (aplicarLogin, login, logout e a restauração de
// sessão da aba). A "referência" abaixo reproduz o fluxo como era no App.jsx
// (HEAD d6a889c7); cada cenário roda nela e no módulo real, cada um com um
// contexto novo, e o resultado completo precisa ser igual: retorno, erro,
// diário de chamadas, refs, sessionStorage, localStorage, URL e histórico.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hidratarLojaContextoPersistido, LOJA_PRINCIPAL_SUPER_ADMIN_ID } from './lojaContextoStorage'
import { montarContextoPlanoCozinha, resolverRotaAdminCozinha } from './adminCozinhaNav'
import { criarAcoesLogin, restaurarSessaoDaAba } from './appLogin'
import { montarReferencia } from './appSessaoLogin.referencia'

const MSG_EMPRESA_DIFERENTE =
  'Essas credenciais não pertencem à empresa informada. Confira o CNPJ/CPF ou troque a empresa.'
const MSG_INATIVO = 'Usuário inativo, entre em contato com o administrador do sistema.'
const MSG_LICENCA = 'Licença suspensa, entre em contato com o administrador do sistema.'

// ── Referência: aplicarLogin / login / loginComSupabaseAuth / logout ─────────
function criarAcoesReferencia(ctx) {
  const sv = ctx.servicos
  const h = montarReferencia()
  const { notify } = ctx
  const ehAdmin = (user) => ctx.canAccess(user, 'admin')

  /** Home do perfil: zera a seção do admin quando o pouso é o admin. */
  function pousarNaHome(credOk) {
    const home = h.abaInicialDoUsuario(credOk)
    if (home === 'admin') ctx.setAdminSection('dashboard');
    ctx.setActiveTab(home)
  }

  function pousarNaCozinha(credOk, lojaContextoSessao) {
    const rota = resolverRotaAdminCozinha({
      user: credOk,
      search: window.location.search,
      planoCtx: montarContextoPlanoCozinha(credOk, {
        lojaContexto: lojaContextoSessao,
        assinaturas: ctx.assinaturas,
        planos: ctx.planos,
        planoModulos: ctx.planoModulos,
        liberacoes: ctx.liberacoes,
      }),
      temAcessoAdmin: ehAdmin(credOk),
    })
    if (rota.acao === 'abrir') {
      ctx.setCozinhaBloqueadaPlano(false)
      ctx.setActiveTab('kitchen')
    } else if (rota.acao === 'admin_bloqueado') {
      ctx.setCozinhaBloqueadaPlano(true)
      ctx.setActiveTab('admin')
    } else if (rota.acao === 'painel_bloqueado') {
      ctx.setCozinhaBloqueadaPlano(true)
      ctx.setActiveTab('kitchen')
    } else {
      pousarNaHome(credOk)
    }
  }

  function pousarEmDeepLinkApp(credOk, segmento) {
    const destinos = { painel: 'panel', caixa: 'cashier', operacao: 'opmobile' }
    const alvo = destinos[segmento] || 'tablet'
    let liberado
    if (alvo === 'opmobile') liberado = h.temAcessoOperacional(credOk);
    else if (alvo === 'tablet') liberado = ctx.canAccess(credOk, 'tablet') && !ehAdmin(credOk);
    else liberado = ctx.canAccess(credOk, alvo);
    if (liberado) ctx.setActiveTab(alvo);
    else pousarNaHome(credOk);
  }

  /** F5 silencioso: respeita a URL atual quando ela aponta para uma tela. */
  function pousarNaUrlAtual(credOk, lojaContextoSessao) {
    const caminho = window.location.pathname
    const deepAdmin = caminho.match(/^\/admin\/([^/?]+)/)
    const ehOperacional = /^\/operacional(\/|$)/.test(caminho)
    if (deepAdmin && deepAdmin[1] === 'cozinha') return pousarNaCozinha(credOk, lojaContextoSessao);
    if (deepAdmin && ehAdmin(credOk)) {
      ctx.setActiveTab('admin')
      ctx.setAdminSection(deepAdmin[1])
      return undefined
    }
    if (ehOperacional && h.temAcessoOperacional(credOk)) {
      ctx.setActiveTab('opmobile')
      return undefined
    }
    const deepApp = caminho.match(/^\/app\/([^/?]+)/)
    if (deepApp) return pousarEmDeepLinkApp(credOk, deepApp[1]);
    return pousarNaHome(credOk)
  }

  function aplicarLogin(credOk, { forcarHome = false, silencioso = false } = {}) {
    // O chunk do PDV é pré-carregado já aqui, antes do primeiro render no caixa.
    if (ctx.canAccess(credOk, 'cashier')) ctx.precarregarCaixa();
    const lojaDoUser = ctx.lojas.find((l) => l.id === credOk.lojaId)
    if (!credOk.superAdmin && lojaDoUser && lojaDoUser.licencaBloqueada === true) {
      notify('error', MSG_LICENCA)
      return false
    }
    if (!credOk.active || lojaDoUser?.active === false) {
      notify('error', MSG_INATIVO)
      return false
    }
    const lojaContextoSessao = hidratarLojaContextoPersistido(credOk, ctx.lojas, { lojaPrincipalId: LOJA_PRINCIPAL_SUPER_ADMIN_ID })
    ctx.setLojaContexto(lojaContextoSessao)
    ctx.setLojaContextoHydrated(true)
    ctx.setCurrentUser(credOk)
    ctx.auditar('login', 'usuario', credOk.id, { email: credOk.email }, credOk)

    if (silencioso && !forcarHome) {
      pousarNaUrlAtual(credOk, lojaContextoSessao)
    } else {
      h.limparRedirectPosLogin()
      ctx.setAdminSection('dashboard')
      ctx.setOpmobileTab('central')
      ctx.setCozinhaSetorInicial(null)
      ctx.setActiveTab(h.abaInicialDoUsuario(credOk))
    }
    if (!silencioso) notify('success', `Acesso liberado para ${credOk.name}.`);
    return true
  }

  const marcarSessao = (email, { recente }) => {
    try {
      sessionStorage.setItem('pp_sessao_ativa', '1')
      sessionStorage.setItem('pp_sessao_email', email)
      if (recente) sessionStorage.setItem('pp_login_recente', '1');
    } catch { /* ignora */ }
  }
  const incluirNaLista = (usuario) => ctx.setUsers((lista) => (lista.some((u) => u.id === usuario.id) ? lista : [usuario, ...lista]))

  async function login(credsOverride) {
    const creds = credsOverride && credsOverride.usuario ? credsOverride : ctx.loginForm
    const usuario = String(creds.usuario || '').trim()
    const senha = String(creds.password ?? '')
    if (!usuario || !senha) return notify('error', 'Informe usuário e senha.');

    try {
      const bloqueio = await sv.verificarDispositivoBloqueado(sv.obterDeviceId())
      if (bloqueio?.blocked) {
        sv.registrarLoginNegado({ email: usuario, motivo: 'Dispositivo bloqueado' })
        return notify('error', bloqueio.mensagem || sv.MSG_DISPOSITIVO_BLOQUEADO)
      }
    } catch { /* melhor esforço: segue para a validação normal */ }

    const resolvido = await sv.resolverEmailDoUsuario({ lojaId: ctx.loginForm.empresaId ?? null, usuario, senha })
    if (!resolvido.ok) {
      return notify('error', resolvido.code === 'NETWORK' ? sv.mensagemErroAcesso('network') : sv.mensagemPorCodigoAuth(resolvido.code))
    }
    const email = resolvido.email
    let senhaAuth = senha
    if (resolvido.senhaForma === 'MAIUSCULA') senhaAuth = senha.toUpperCase();
    else if (resolvido.senhaForma === 'MINUSCULA') senhaAuth = senha.toLowerCase();

    if (sv.usandoSupabaseAuth()) return autenticarComSupabase(email, senhaAuth);

    // Modo legado: o banco valida sempre; nada de comparar senha no cliente.
    let credOk
    try {
      const validacao = await sv.validarLoginNoBanco(email, senha)
      credOk = validacao?.usuario || null
    } catch (e) {
      const code = e?.code || ''
      if (code === 'INACTIVE') {
        sv.registrarLoginNegado({ email, motivo: 'Usuário inativo' })
        return notify('error', e.message || MSG_INATIVO)
      }
      if (code === 'INVALID_CREDENTIALS' || e?.status === 401) {
        sv.registrarLoginNegado({ email, motivo: 'Credenciais inválidas' })
        return notify('error', 'Usuário ou senha incorretos.')
      }
      if (code === 'TOO_MANY_ATTEMPTS') {
        sv.registrarLoginNegado({ email, motivo: 'Muitas tentativas' })
        return notify('error', e.message)
      }
      sv.registrarLoginNegado({ email, motivo: 'Falha ao validar acesso' })
      return notify('error', sv.mensagemErroAcesso(e?.message))
    }

    if (!credOk) {
      sv.registrarLoginNegado({ email, motivo: 'Credenciais inválidas' })
      return notify('error', 'Usuário ou senha incorretos.')
    }
    const usuarioInativo = credOk.active === false
    if (usuarioInativo) {
      sv.registrarLoginNegado({ motivo: 'Usuário inativo', email })
      return notify('error', MSG_INATIVO)
    }
    if (!credOk.superAdmin && ctx.loginForm.empresaId && credOk.lojaId !== ctx.loginForm.empresaId) {
      sv.registrarLoginNegado({ email, motivo: 'Credenciais de outra empresa' })
      return notify('error', MSG_EMPRESA_DIFERENTE)
    }
    if (h.usuarioSemModuloLiberado(credOk)) {
      sv.registrarLoginNegado({ email, motivo: 'Sem telas liberadas' })
      return notify('error', h.MENSAGEM)
    }

    incluirNaLista(credOk)
    // A senha digitada fica só em memória, no usuário da sessão.
    const credSessao = { ...credOk, password: senha }
    marcarSessao(email, { recente: true })
    h.forcarUrlLogin()
    aplicarLogin(credSessao, { forcarHome: true })
    return undefined
  }

  /** Fail-closed do modo Auth: registra a negativa, limpa a aba e desfaz o JWT. */
  async function desfazerAuth(email, motivo, ...argsDoLogout) {
    sv.registrarLoginNegado({ email, motivo })
    h.limparMarcadoresSessaoLocal()
    try { await sv.logoutSupabaseAuth(...argsDoLogout) } catch { /* ignora */ }
  }

  async function autenticarComSupabase(email, senha) {
    const r = await sv.loginSupabaseAuth(email, senha) // resposta do login no Supabase Auth
    if (!r.ok) {
      const bruto = String(r.error || '').toLowerCase()
      const infra = /fetch|network|timeout|conex|offline|service_role|não configurada/.test(bruto)
      sv.registrarLoginNegado({ email, motivo: infra ? 'Falha ao autenticar (infra)' : 'Credenciais inválidas' })
      return notify('error', sv.mensagemErroAcesso(r.error))
    }
    marcarSessao(email, { recente: false })
    h.forcarUrlLogin()

    let credOk
    try { credOk = await sv.fetchUsuarioPorEmail(email) } catch { credOk = null }

    if (!credOk || credOk.active === false) {
      await desfazerAuth(email, credOk ? 'Usuário inativo' : 'Perfil não encontrado/validável', { todosOsAparelhos: credOk?.active === false })
      return notify('error', credOk ? MSG_INATIVO : 'Usuário ou senha incorretos.')
    }
    if (!credOk.superAdmin && ctx.loginForm.empresaId && credOk.lojaId !== ctx.loginForm.empresaId) {
      await desfazerAuth(email, 'Credenciais de outra empresa')
      return notify('error', MSG_EMPRESA_DIFERENTE)
    }
    if (h.usuarioSemModuloLiberado(credOk)) {
      await desfazerAuth(email, 'Sem telas liberadas')
      return notify('error', h.MENSAGEM)
    }

    incluirNaLista(credOk)
    try { sessionStorage.setItem('pp_restore_once', '1') } catch { /* ignora */ }
    h.forcarUrlLogin()
    window.location.replace(window.location.origin + '/login')
    return undefined
  }

  async function logout() {
    if (ctx.logoutEmAndamentoRef.current) return;
    ctx.logoutEmAndamentoRef.current = true
    ctx.setSessaoDispositivoPronta(false)
    try {
      await sv.liberarMesaDispositivoNoLogout({ tableNumber: ctx.tableNumber, lojaId: ctx.lojaAtual ?? null })
      try { await sv.encerrarSessaoAcesso({ eventType: sv.ACCESS_EVENT.LOGOUT }) } catch { /* melhor esforço */ }
      try { localStorage.removeItem('pp_tablet_mesa') } catch { /* ignora */ }
      h.limparMarcadoresSessaoLocal()
      h.forcarUrlLogin()
      ctx.primeiraSyncRef.current = true
      ctx.rotaInicialRef.current = false
      if (sv.usandoSupabaseAuth()) {
        try { await sv.logoutSupabaseAuth() } catch { /* ignora */ }
      }
      sv.sessaoEntreAbas().avisarSaida()
      ctx.setTableNumber('')
      ctx.setLoginForm({ usuario: '', password: '' })
      ctx.setAdminSection('dashboard')
      ctx.setLojaContexto(null)
      ctx.setLojaContextoHydrated(false)
      ctx.setOpmobileTab('central')
      ctx.setCozinhaSetorInicial(null)
      ctx.currentUserRef.current = null
      ctx.setCurrentUser(null)
      ctx.setActiveTab('tablet')
      ctx.setMessage({ type: '', text: '' })
    } finally {
      ctx.logoutEmAndamentoRef.current = false
    }
  }

  return { aplicarLogin, login, loginComSupabaseAuth: autenticarComSupabase, logout }
}

// ── Referência: restauração da sessão da aba (F5 / reload pós-login) ─────────
function restaurarSessaoReferencia(ctx) {
  const sv = ctx.servicos
  const h = montarReferencia()
  const comAuth = () => sv.usandoSupabaseAuth()
  /** Só encerra o JWT quando o modo Auth está ligado. */
  const sairDoAuth = async (...args) => {
    if (!comAuth()) return;
    try { await sv.logoutSupabaseAuth(...args) } catch { /* ignora */ }
  }

  async function restaurar() {
    let emailSalvo = ''
    let sessaoAtiva = false
    let pousoHomePosLogin = false
    try {
      sessaoAtiva = sessionStorage.getItem('pp_sessao_ativa') === '1'
      emailSalvo = String(sessionStorage.getItem('pp_sessao_email') || '').trim().toLowerCase()
      if (sessionStorage.getItem('pp_restore_once') === '1') {
        sessionStorage.removeItem('pp_restore_once')
        sessaoAtiva = true
        pousoHomePosLogin = true // reload logo após as credenciais: home do perfil
      }
    } catch { /* sessionStorage indisponível */ }

    let emailJwt = null
    if (comAuth()) {
      try { emailJwt = await sv.getSessionEmail() } catch { emailJwt = null }
    }

    if (!sessaoAtiva) {
      if (emailJwt && comAuth()) {
        try { await sv.logoutSupabaseAuth() } catch { /* ignora */ }
      }
      h.limparMarcadoresSessaoLocal()
      h.forcarUrlLogin()
      ctx.setAuthResolved(true)
      return
    }

    const manterSessaoParaRecarregar = () => {
      h.forcarUrlLogin()
      ctx.setMessage({ type: 'error', text: sv.MSG_SESSAO_SEM_CONEXAO })
    }
    const estadoAuth = comAuth() ? await sv.verificarSessaoAuth() : null
    if (estadoAuth === 'ausente') {
      h.limparMarcadoresSessaoLocal()
      sv.limparSessionToken()
      h.forcarUrlLogin()
      ctx.setMessage({ type: 'error', text: sv.MSG_SESSAO_ENCERRADA })
      return
    }
    if (estadoAuth === 'indefinida' || (estadoAuth === 'presente' && !ctx.dbReady)) {
      manterSessaoParaRecarregar()
      return
    }

    const email = emailJwt || emailSalvo || null // prefere o e-mail do JWT ao salvo na aba
    if (!email || !ctx.dbReady) {
      h.limparMarcadoresSessaoLocal()
      await sairDoAuth()
      h.forcarUrlLogin()
      ctx.setAuthResolved(true)
      return
    }

    let u = ctx.users.find((x) => (x.email || '').toLowerCase() === email.toLowerCase())
    if (!u) {
      let falhaNaLeitura = false
      try { u = await sv.fetchUsuarioPorEmail(email) } catch { u = null; falhaNaLeitura = true }
      if (falhaNaLeitura && comAuth()) {
        manterSessaoParaRecarregar()
        return
      }
      if (u) ctx.setUsers((lista) => (lista.some((x) => x.id === u.id) ? lista : [...lista, u]));
    }

    if (h.usuarioSemModuloLiberado(u)) {
      h.limparMarcadoresSessaoLocal()
      await sairDoAuth()
      h.forcarUrlLogin()
      ctx.setMessage({ type: 'error', text: h.MENSAGEM })
    } else if (u && u.active !== false) {
      h.limparRedirectPosLogin()
      if (pousoHomePosLogin) {
        h.forcarUrlLogin()
        try { sessionStorage.setItem('pp_login_recente', '1') } catch { /* ignora */ }
      }
      ctx.aplicarLogin(u, { silencioso: true, forcarHome: pousoHomePosLogin })
    } else {
      h.limparMarcadoresSessaoLocal()
      await sairDoAuth({ todosOsAparelhos: u?.active === false })
      h.forcarUrlLogin()
    }
  }

  return restaurar().finally(() => ctx.setAuthResolved(true))
}

// ── Massa de dados ───────────────────────────────────────────────────────────
const clonar = (valor) => (valor === undefined ? '__undefined__' : JSON.parse(JSON.stringify(valor)))
const BASE = { active: true, accessIds: [] }
const USERS = {
  admin: { ...BASE, id: 1, name: 'Ana', email: 'a@x.com', lojaId: 7, accessIds: ['admin'] },
  sup: { ...BASE, id: 2, name: 'Super', email: 's@x.com', lojaId: null, superAdmin: true },
  caixa: { ...BASE, id: 3, name: 'Caixa', email: 'c@x.com', lojaId: 7, accessIds: ['cashier'] },
  cozinha: { ...BASE, id: 4, name: 'Coz', email: 'k@x.com', lojaId: 7, accessIds: ['kitchen'] },
  op: { ...BASE, id: 5, name: 'Op', email: 'o@x.com', lojaId: 7, accessIds: ['op_managed', 'op_pedidos'] },
  semModulo: { ...BASE, id: 6, name: 'Zero', email: 'z@x.com', lojaId: 7 },
  inativo: { ...BASE, id: 7, name: 'Off', email: 'i@x.com', lojaId: 7, active: false, accessIds: ['admin'] },
  tablet: { ...BASE, id: 8, name: 'Tab', email: 't@x.com', lojaId: 7, accessIds: ['tablet'] },
  licenca: { ...BASE, id: 9, name: 'Lic', email: 'l@x.com', lojaId: 8, accessIds: ['admin'] },
  lojaInativa: { ...BASE, id: 10, name: 'Inat', email: 'li@x.com', lojaId: 9, accessIds: ['admin'] },
  painel: { ...BASE, id: 11, name: 'Pn', email: 'p@x.com', lojaId: 7, accessIds: ['panel', 'cashier', 'tablet'] },
  adminTablet: { ...BASE, id: 12, name: 'AT', email: 'at@x.com', lojaId: 7, accessIds: ['admin', 'tablet', 'cashier'] },
  ativoUndef: { id: 13, name: 'Und', email: 'u@x.com', lojaId: 7, accessIds: ['admin'] },
}
const CHAVES_DE_USUARIO = Object.keys(USERS)
const TODOS_OS_USUARIOS = Object.values(USERS)
const LOJAS = [
  { id: 7, active: true },
  { id: 8, active: true, licencaBloqueada: true },
  { id: 9, active: false },
  { id: 10, active: true },
]
const PLANOS = {
  vazio: { assinaturas: [], planos: [], planoModulos: [], liberacoes: [] },
  cheio: {
    assinaturas: [{ lojaId: 7, planoId: 1 }],
    planos: [{ id: 1, slug: 'basico' }],
    planoModulos: [{ planoId: 1, podeAcessar: true, moduloSlug: 'dashboard' }],
    liberacoes: [{ lojaId: 7, tela: 'cozinha', modo: 'removido' }],
  },
}

function canAccess(user, id) {
  return Boolean(user && user.active && user.accessIds.includes(id))
}

// ── Contexto instrumentado ───────────────────────────────────────────────────
/** Monta o contexto: toda chamada vai para o diário; `cen` controla as respostas. */
function montarContexto(cen) {
  const diario = []
  const anotar = (nome, ...args) => diario.push([nome, clonar(args)])
  const refs = {
    logoutEmAndamentoRef: { current: !!cen.emAndamento },
    primeiraSyncRef: { current: false },
    rotaInicialRef: { current: true },
    currentUserRef: { current: { id: 1 } },
  }
  const falharSe = (nome) => {
    if (cen.lanca === nome) throw cen.erro ?? new Error(`boom ${nome}`);
  }
  const setter = (nome) => (valor) => anotar(nome, valor)

  const servicos = {
    usandoSupabaseAuth: () => { anotar('usandoSupabaseAuth'); return !!cen.auth },
    loginSupabaseAuth: async (email, senha) => {
      anotar('loginSupabaseAuth', email, senha)
      falharSe('loginSupabaseAuth')
      return cen.loginAuth ?? { ok: true }
    },
    logoutSupabaseAuth: async (...args) => { anotar('logoutSupabaseAuth', ...args); falharSe('logoutSupabaseAuth') },
    resolverEmailDoUsuario: async (p) => {
      anotar('resolverEmailDoUsuario', p)
      falharSe('resolverEmail')
      return cen.resolvido ?? { ok: true, email: 'a@x.com' }
    },
    validarLoginNoBanco: async (email, senha) => {
      anotar('validarLoginNoBanco', email, senha)
      if (cen.validarErro) throw cen.validarErro;
      return cen.validado === undefined ? { usuario: USERS.admin } : cen.validado
    },
    fetchUsuarioPorEmail: async (email) => {
      anotar('fetchUsuarioPorEmail', email)
      falharSe('fetchUsuario')
      return cen.perfil === undefined ? USERS.admin : cen.perfil
    },
    getSessionEmail: async () => { anotar('getSessionEmail'); falharSe('getSessionEmail'); return cen.emailJwt ?? null },
    verificarSessaoAuth: async () => { anotar('verificarSessaoAuth'); return cen.estadoAuth ?? 'presente' },
    limparSessionToken: () => anotar('limparSessionToken'),
    registrarLoginNegado: (p) => anotar('registrarLoginNegado', p),
    verificarDispositivoBloqueado: async (id) => {
      anotar('verificarDispositivoBloqueado', id)
      falharSe('verificarDispositivo')
      return cen.bloqueio ?? null
    },
    obterDeviceId: () => 'dev-1',
    liberarMesaDispositivoNoLogout: async (p) => { anotar('liberarMesa', p); falharSe('liberarMesa') },
    encerrarSessaoAcesso: async (p) => { anotar('encerrarSessaoAcesso', p); falharSe('encerrarSessao') },
    sessaoEntreAbas: () => ({ avisarSaida: () => { anotar('avisarSaida'); falharSe('avisarSaida') } }),
    ACCESS_EVENT: { LOGOUT: 'LOGOUT' },
    MSG_DISPOSITIVO_BLOQUEADO: 'Dispositivo bloqueado (padrão)',
    MSG_SESSAO_ENCERRADA: 'Sessão encerrada',
    MSG_SESSAO_SEM_CONEXAO: 'Sem conexão',
    mensagemErroAcesso: (m) => `erroAcesso(${m})`,
    mensagemPorCodigoAuth: (c) => `codigo(${c})`,
  }

  const ctx = {
    canAccess: (user, id) => canAccess(user, id),
    notify: (tipo, texto) => { anotar('notify', tipo, texto); return 'ret-notify' },
    auditar: (...args) => anotar('auditar', ...args),
    lojas: cen.lojas ?? LOJAS,
    ...PLANOS[cen.plano || 'vazio'],
    loginForm: cen.loginForm ?? { usuario: 'form', password: 'fp' },
    tableNumber: cen.tableNumber ?? '5',
    lojaAtual: cen.lojaAtual ?? 7,
    dbReady: cen.dbReady,
    users: cen.users ?? [],
    setUsers: (f) => anotar('setUsers', typeof f === 'function' ? f(cen.users ?? []) : f),
    setCurrentUser: (f) => anotar('setCurrentUser', typeof f === 'function' ? f(null) : f),
    setMessage: setter('setMessage'),
    setActiveTab: setter('setActiveTab'),
    setAdminSection: setter('setAdminSection'),
    setOpmobileTab: setter('setOpmobileTab'),
    setCozinhaSetorInicial: setter('setCozinhaSetorInicial'),
    setCozinhaBloqueadaPlano: setter('setCozinhaBloqueadaPlano'),
    setLojaContexto: setter('setLojaContexto'),
    setLojaContextoHydrated: setter('setLojaContextoHydrated'),
    setSessaoDispositivoPronta: setter('setSessaoDispositivoPronta'),
    setTableNumber: setter('setTableNumber'),
    setLoginForm: setter('setLoginForm'),
    setAuthResolved: setter('setAuthResolved'),
    aplicarLogin: (...args) => { anotar('aplicarLogin', ...args); return 'ret-aplicar' },
    precarregarCaixa: () => anotar('precarregarCaixa'),
    ...refs,
    logoutEmAndamento: () => refs.logoutEmAndamentoRef.current,
    setLogoutEmAndamento: (v) => { refs.logoutEmAndamentoRef.current = v },
    prepararProximaSessao: () => { refs.primeiraSyncRef.current = true; refs.rotaInicialRef.current = false },
    zerarUsuarioAtualRef: () => { refs.currentUserRef.current = null },
    servicos,
  }
  return { ctx, diario, refs }
}

function prepararNavegador({ sessao = {}, local = {}, url = '/login' }) {
  sessionStorage.clear()
  localStorage.clear()
  Object.entries(sessao).forEach(([k, v]) => sessionStorage.setItem(k, v))
  Object.entries(local).forEach(([k, v]) => localStorage.setItem(k, v))
  window.history.replaceState({ ini: 1 }, '', url)
}

const lerStorage = (storage) => Object.fromEntries(Object.keys(storage).sort().map((k) => [k, storage.getItem(k)]))

/** Roda um cenário e devolve tudo o que dá para observar depois dele. */
async function rodarCenario(fabrica, cen, chamada) {
  prepararNavegador(cen)
  const errosDoConsole = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  const { ctx, diario, refs } = montarContexto(cen)
  const alvo = fabrica(ctx)
  let retorno
  let erro = null
  try {
    retorno = await chamada(alvo, ctx)
  } catch (e) {
    erro = e === null ? 'NULO' : (typeof e === 'string' ? e : `${e.message}|${e.code ?? ''}`)
  }
  const navegacoes = errosDoConsole.mock.calls.filter((c) => String(c[0]?.message ?? c[0]).includes('navigation')).length
  errosDoConsole.mockRestore()
  return {
    retorno: clonar(retorno),
    erro,
    diario,
    navegacoes,
    refs: clonar(Object.fromEntries(Object.entries(refs).map(([k, v]) => [k, v.current]))),
    sessao: lerStorage(sessionStorage),
    local: lerStorage(localStorage),
    url: window.location.pathname + window.location.search,
    historico: window.history.state,
  }
}

const comReferencia = (ctx) => criarAcoesReferencia(ctx)
const comModuloReal = (ctx) => criarAcoesLogin(ctx)

/** Roda na referência e no módulo real e exige resultados idênticos. */
async function compararAcoes(cen, chamada, rotulo) {
  const esperado = await rodarCenario(comReferencia, cen, chamada)
  const obtido = await rodarCenario(comModuloReal, cen, chamada)
  expect(obtido, `${rotulo} ${JSON.stringify(cen)}`).toEqual(esperado)
  return esperado
}

async function compararRestauracao(cen) {
  const esperado = await rodarCenario(() => ({}), cen, (_a, ctx) => restaurarSessaoReferencia(ctx))
  const obtido = await rodarCenario(() => ({}), cen, (_a, ctx) => restaurarSessaoDaAba(ctx))
  expect(obtido, JSON.stringify(cen)).toEqual(esperado)
}

const digitar = (usuario = 'u', password = 'Abc') => (acoes) => acoes.login({ usuario, password })

beforeEach(() => { vi.spyOn(Date, 'now').mockReturnValue(1700000000000) })
afterEach(() => { vi.restoreAllMocks() })

// ── aplicarLogin ─────────────────────────────────────────────────────────────
describe('aplicarLogin contra o fluxo original', () => {
  const URLS = [
    '/login', '/', '/admin/produtos', '/admin/cozinha?setor=3', '/admin/cozinha', '/operacional/pedidos', '/operacional',
    '/app/caixa', '/app/painel', '/app/operacao', '/app/mesa', '/app/', '/outra',
  ]
  const MODOS = [
    { silencioso: false, forcarHome: false },
    { silencioso: true, forcarHome: false },
    { silencioso: true, forcarHome: true },
    { silencioso: false, forcarHome: true },
  ]
  const PLANOS_DO_CENARIO = ['vazio', 'cheio']
  const LOCAIS = [undefined, { 'pedidoPrime:lojaContexto': JSON.stringify({ userId: 2, lojaId: 10 }) }]

  // Acumulados para a conferência de cobertura no último teste do bloco.
  let cenariosRodados = 0
  const decisoesDePlanoDaCozinha = new Set()

  it.each(CHAVES_DE_USUARIO)('perfil %s em todas as URLs, modos, planos e storages', async (chave) => {
    for (const url of URLS) {
      for (const modo of MODOS) {
        for (const plano of PLANOS_DO_CENARIO) {
          for (const local of LOCAIS) {
            const esperado = await compararAcoes(
              { url, plano, local },
              (acoes) => acoes.aplicarLogin(USERS[chave], modo),
              `aplicar ${chave} ${url} ${modo.silencioso} ${modo.forcarHome}`,
            )
            esperado.diario
              .filter(([nome]) => nome === 'setCozinhaBloqueadaPlano')
              .forEach(([, args]) => decisoesDePlanoDaCozinha.add(JSON.stringify(args)))
            cenariosRodados++
          }
        }
      }
    }
  }, 120000)

  it('a combinação completa passou de 2 mil cenários e exercitou a decisão de plano da cozinha', () => {
    expect(cenariosRodados).toBeGreaterThan(2000)
    expect(decisoesDePlanoDaCozinha.size).toBeGreaterThan(0)
  })

  it('sem o segundo argumento e com lista de empresas vazia', async () => {
    for (const chave of CHAVES_DE_USUARIO) {
      await compararAcoes({ url: '/admin/x' }, (a) => a.aplicarLogin(USERS[chave]), 'aplicar sem opções')
      await compararAcoes({ url: '/admin/x', lojas: [] }, (a) => a.aplicarLogin(USERS[chave], { silencioso: true }), 'aplicar sem lojas')
    }
  })
})

// ── login ────────────────────────────────────────────────────────────────────
describe('login contra o fluxo original', () => {
  const CREDENCIAIS = [
    { usuario: ' joao ', password: 'Senha1 ' }, { usuario: 'joao', password: '' }, { usuario: '', password: 'x' },
    { usuario: 'j', password: 0 }, undefined, { usuario: 'x' }, { password: 'p' },
  ]
  const BLOQUEIOS = [null, { blocked: true, mensagem: 'Aparelho bloqueado' }, { blocked: true }, { blocked: false }]
  const RESOLUCOES = [
    { ok: false, code: 'NETWORK' }, { ok: false, code: 'BAD' }, { ok: false }, { ok: true, email: 'e@x.com' },
    { ok: true, email: 'e@x.com', senhaForma: 'MAIUSCULA' }, { ok: true, email: 'e@x.com', senhaForma: 'MINUSCULA' },
    { ok: true, email: 'e@x.com', senhaForma: 'OUTRA' },
  ]
  const FORMULARIOS = [{ usuario: 'form', password: 'fp' }, { usuario: 'f', password: 'p', empresaId: 7 }]

  it.each(CREDENCIAIS.map((c, i) => [i, JSON.stringify(c)]))(
    'antes do Auth, credencial #%i %s: dispositivo, e-mail resolvido e forma da senha',
    async (indice) => {
      const creds = CREDENCIAIS[indice]
      for (const bloqueio of BLOQUEIOS) {
        for (const lanca of [null, 'verificarDispositivo']) {
          for (const resolvido of RESOLUCOES) {
            for (const auth of [true, false]) {
              for (const loginForm of FORMULARIOS) {
                const cen = { bloqueio, lanca, resolvido, auth, loginForm, sessao: {}, loginAuth: { ok: false, error: 'x' }, validado: null }
                await compararAcoes(cen, (acoes) => acoes.login(creds), 'login pré-auth')
              }
            }
          }
        }
      }
    },
    120000,
  )

  describe('modo legado (validação no banco)', () => {
    const ERROS_DO_BANCO = [
      { code: 'INACTIVE', message: 'Conta parada' }, { code: 'INACTIVE' }, { code: 'INVALID_CREDENTIALS' }, { status: 401 },
      { code: 'TOO_MANY_ATTEMPTS', message: 'Muitas' }, { code: 'OUTRO', message: 'falha de rede' }, { message: 'so mensagem' },
      null, new Error('net'),
    ]
    const RESPOSTAS = [...TODOS_OS_USUARIOS.map((usuario) => ({ usuario })), null, undefined, {}, { usuario: null }]
    const EMAILS = [{ ok: true, email: 'e@x.com' }, { ok: true, email: 'e@x.com', senhaForma: 'MAIUSCULA' }]
    const baseLegado = (resolvido, empresaId) => ({ auth: false, resolvido, loginForm: { usuario: 'form', password: 'fp', empresaId } })

    it.each([undefined, null, 7, 8])('erros do banco com empresaId %s', async (empresaId) => {
      for (const resolvido of EMAILS) {
        for (const validarErro of ERROS_DO_BANCO) {
          await compararAcoes({ ...baseLegado(resolvido, empresaId), validarErro }, digitar(), 'legacy erro')
        }
      }
    }, 120000)

    it.each([undefined, null, 7, 8])('respostas do banco com empresaId %s', async (empresaId) => {
      for (const resolvido of EMAILS) {
        for (const validado of RESPOSTAS) {
          for (const url of ['/login', '/admin/produtos']) {
            await compararAcoes({ ...baseLegado(resolvido, empresaId), validado, url }, digitar(), 'legacy ok')
          }
        }
      }
    }, 120000)
  })

  describe('modo Supabase Auth', () => {
    const RESPOSTAS_DO_AUTH = [
      { ok: true }, { ok: false, error: 'Failed to fetch' }, { ok: false, error: 'network timeout' },
      { ok: false, error: 'Invalid login' }, { ok: false }, { ok: false, error: 'service_role não configurada' },
    ]
    const PERFIS = [...TODOS_OS_USUARIOS, null, undefined]

    it.each([undefined, 7, 8])('empresaId %s: falhas do Auth e perfis resolvidos', async (empresaId) => {
      for (const loginAuth of RESPOSTAS_DO_AUTH) {
        const base = {
          auth: true, loginAuth, loginForm: { usuario: 'form', password: 'fp', empresaId },
          resolvido: { ok: true, email: 'e@x.com', senhaForma: 'MAIUSCULA' },
        }
        if (!loginAuth.ok) {
          await compararAcoes(base, digitar(), 'auth falha')
          continue
        }
        for (const perfil of PERFIS) {
          await compararAcoes({ ...base, perfil }, digitar(), 'auth perfil')
          await compararAcoes({ ...base, perfil, lanca: 'logoutSupabaseAuth' }, digitar(), 'auth perfil logout falha')
        }
        await compararAcoes({ ...base, lanca: 'fetchUsuario' }, digitar(), 'auth leitura falha')
      }
    }, 120000)
  })

  it('a senha digitada só vai ao Auth e ao usuário da sessão (memória), nunca ao storage', async () => {
    const cen = { auth: false, validado: { usuario: USERS.admin }, resolvido: { ok: true, email: 'a@x.com' } }
    const r = await rodarCenario(comModuloReal, cen, (acoes) => acoes.login({ usuario: 'u', password: 'SenhaSecreta9' }))
    expect(JSON.stringify(r.sessao)).not.toContain('SenhaSecreta9')
    expect(JSON.stringify(r.local)).not.toContain('SenhaSecreta9')
    const naoSensiveis = new Set(['setCurrentUser', 'auditar', 'validarLoginNoBanco', 'resolverEmailDoUsuario'])
    expect(JSON.stringify(r.diario.filter(([nome]) => !naoSensiveis.has(nome)))).not.toContain('SenhaSecreta9')
  })
})

// ── logout ───────────────────────────────────────────────────────────────────
describe('logout contra o fluxo original', () => {
  const FALHAS = [null, 'liberarMesa', 'encerrarSessao', 'logoutSupabaseAuth', 'avisarSaida']

  it.each(FALHAS.map((falha) => [String(falha), falha]))('com falha em %s, em todos os modos', async (_nome, lanca) => {
    for (const emAndamento of [false, true]) {
      for (const auth of [true, false]) {
        for (const erro of [undefined, 'texto']) {
          for (const tableNumber of ['5', '']) {
            for (const lojaAtual of [7, null, undefined]) {
              const cen = {
                emAndamento, auth, lanca, erro, tableNumber, lojaAtual,
                sessao: { pp_sessao_ativa: '1', pp_sessao_email: 'a@x.com', pp_restore_once: '1', pp_login_recente: '1' },
                local: { pp_tablet_mesa: '5', 'pedidoPrime:lojaContexto': '{}', outra: 'fica' },
                url: '/admin/produtos',
              }
              await compararAcoes(cen, (acoes) => acoes.logout(), 'logout')
            }
          }
        }
      }
    }
  })
})

// ── restaurarSessaoDaAba ─────────────────────────────────────────────────────
describe('restaurarSessaoDaAba contra o efeito original', () => {
  const MARCAS = [
    {}, { pp_sessao_ativa: '1' }, { pp_sessao_ativa: '1', pp_sessao_email: ' A@X.com ' },
    { pp_sessao_ativa: '0', pp_sessao_email: 'a@x.com' }, { pp_restore_once: '1' },
    { pp_restore_once: '1', pp_sessao_email: 'a@x.com' },
    { pp_sessao_ativa: '1', pp_restore_once: '1', pp_sessao_email: 's@x.com' }, { pp_sessao_email: 'a@x.com' },
  ]
  const LISTAS_DE_USUARIOS = {
    nenhum: [], ativo: [USERS.admin], inativo: [USERS.inativo], semModulo: [USERS.semModulo], sup: [USERS.sup], caixa: [USERS.caixa],
  }
  const PERFIS_DO_BANCO = [USERS.admin, USERS.inativo, USERS.semModulo, null]
  const FALHAS = [null, 'fetchUsuario', 'getSessionEmail', 'logoutSupabaseAuth']
  const EMAILS_DO_JWT = [null, 'a@x.com', 'S@X.COM', 'novo@x.com']
  const ESTADOS_DO_AUTH = ['ausente', 'indefinida', 'presente', null, undefined]

  it.each(MARCAS.map((marcas, i) => [i, JSON.stringify(marcas)]))(
    'marcas da aba #%i %s em todas as combinações de Auth, banco e usuário',
    async (indice) => {
      const sessao = MARCAS[indice]
      for (const auth of [true, false]) {
        for (const emailJwt of EMAILS_DO_JWT) {
          for (const estadoAuth of ESTADOS_DO_AUTH) {
            for (const dbReady of [true, false]) {
              for (const [nome, users] of Object.entries(LISTAS_DE_USUARIOS)) {
                for (const perfil of PERFIS_DO_BANCO) {
                  for (const lanca of FALHAS) {
                    await compararRestauracao({ sessao, auth, emailJwt, estadoAuth, dbReady, users, perfil, lanca, url: '/admin/produtos', nome })
                  }
                }
              }
            }
          }
        }
      }
    },
    240000,
  )

  it('o conjunto de combinações passa de 10 mil cenários', () => {
    const total = MARCAS.length * 2 * EMAILS_DO_JWT.length * ESTADOS_DO_AUTH.length * 2
      * Object.keys(LISTAS_DE_USUARIOS).length * PERFIS_DO_BANCO.length * FALHAS.length
    expect(total).toBeGreaterThan(10000)
  })
})

describe('restauração pós-login — aviso ao convite de biometria', () => {
  const restaurar = async (marcas) => {
    sessionStorage.clear()
    for (const [chave, valor] of Object.entries(marcas)) sessionStorage.setItem(chave, valor)
    const { ctx } = montarContexto({ auth: true, emailJwt: 'a@x.com', dbReady: true, users: [USERS.admin] })
    const ouvinte = vi.fn(() => sessionStorage.getItem('pp_login_recente'))
    window.addEventListener('pp:login-recente', ouvinte)
    await restaurarSessaoDaAba(ctx)
    window.removeEventListener('pp:login-recente', ouvinte)
    return ouvinte
  }

  it('reload logo após as credenciais: avisa, já com a marca gravada', async () => {
    const ouvinte = await restaurar({ pp_restore_once: '1', pp_sessao_email: 'a@x.com' })
    expect(ouvinte).toHaveBeenCalledTimes(1)
    expect(ouvinte.mock.results[0].value).toBe('1')
  })

  it('F5 comum: não avisa', async () => {
    const ouvinte = await restaurar({ pp_sessao_ativa: '1', pp_sessao_email: 'a@x.com' })
    expect(ouvinte).not.toHaveBeenCalled()
  })
})

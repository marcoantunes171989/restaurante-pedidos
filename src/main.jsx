import { StrictMode as ModoEstrito, Component, Suspense, lazy, useState, useEffect, useCallback } from 'react'
import * as ReactDOMClient from 'react-dom/client'
import "./index.css"
import "./styles/tipografia.css"
import "./styles/contraste.css"
import { solicitarNavegacaoInterna } from './lib/historicoNavegacao'
import { guardarPromptInstalacao, limparPromptInstalacao } from './lib/pwaInstallBridge'
import { linkWhatsappDaUrl, abrirLinkWhatsapp } from './lib/linkWhatsapp.js'
import BiometriaEnrollDialog from './components/BiometriaEnrollDialog.jsx'
import AvisoVersaoNova, { AvisoAtualizado } from './components/AvisoVersaoNova.jsx'
import ConfirmacaoGlobal from './components/ConfirmacaoGlobal.jsx'
import { sessaoEntreAbas } from './lib/sessaoEntreAbas'

// Cada porta de entrada baixa só o que usa: site, sistema ou cardápio.
const App = lazy(() => import('./App.jsx'))
const LandingPage = lazy(() => import('./landing/LandingPage.jsx'))
const CardapioPublico = lazy(() => import('./CardapioPublico.jsx'))
// Link de acompanhamento do WhatsApp (migration 309): página própria, sem montar o cardápio.
const CardapioAcompanharLink = lazy(() => import('./pages/cardapio/CardapioAcompanharLink.jsx'))
// Formulário público de captação do CRM (migration 333): página própria, sem montar o sistema.
const CrmFormularioPublico = lazy(() => import('./pages/CrmFormularioPublico.jsx'))

// Espera leve enquanto o código da tela é baixado (sem depender de outros módulos).
function Abrindo() {
  return (
    <div role="status" aria-label="Carregando" style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#FFFFFF' }}>
      <span className="pp-load-ring" style={{ width: 44, height: 44, borderRadius: '50%', border: '3px solid rgba(1,46,70,0.12)', borderTopColor: '#012E46' }} />
    </div>
  )
}

// ══════════════════════════════════════════════════════════════
//  SW Manager
// ══════════════════════════════════════════════════════════════

const CHECK_INTERVAL_MS = 20 * 1000 // verifica atualização a cada 20s (rápido p/ PWA instalado)
const RETRY_INTERVAL_MS = 30 * 1000
const MAX_RETRIES       = 5

let swReg       = null
let retryCount  = 0
let retryTimer  = null
let recarregando = false // evita loop de reload quando o novo SW assume (após confirmação manual)

function ehStandaloneLocal() {
  if (window.matchMedia?.("(display-mode: standalone)")?.matches) return true;
  if (window.matchMedia?.("(display-mode: fullscreen)")?.matches) return true;
  if (typeof navigator.standalone === "boolean") return navigator.standalone;
  return false;
}

async function checkUpdate(reg) {
  if (!reg) return
  try { await reg.update(); retryCount = 0; clearTimeout(retryTimer) }
  catch {
    reagendarTentativa(() => checkUpdate(reg))
  }
}

// Roda a tarefa e engole qualquer falha: os recursos de sincronização em segundo
// plano são opcionais e muitos navegadores não os suportam ou não os permitem.
async function tentarSemFalhar(tarefa) {
  try { await tarefa() } catch { /* recurso opcional indisponível */ }
}

const registrarSyncUnico = (reg) => tentarSemFalhar(async () => {
  if ('SyncManager' in window) await reg.sync.register('check-update')
})

const registrarSyncPeriodico = (reg) => tentarSemFalhar(async () => {
  if (!('periodicSync' in reg)) return
  const permissao = await navigator.permissions.query({ name: 'periodic-background-sync' }).catch(() => ({ state: 'denied' }))
  if (permissao.state === 'granted') await reg.periodicSync.register('hourly-update', { minInterval: 3_600_000 })
})

async function registrarBgSync(reg) {
  await registrarSyncUnico(reg)
  await registrarSyncPeriodico(reg)
}

const ROTA_DO_SISTEMA = /^\/(login|app|sistema|admin|operacional)(\/|$)/
const ROTA_DO_CARDAPIO = /^\/cardapio(\/|$)/

// Clique numa notificação push: dentro do sistema navega sem recarregar; fora dele abre a rota.
function abrirRotaDaNotificacao(mensagem) {
  const { type, rota } = mensagem
  if (type !== 'NOTIFICACAO_CLICADA' || typeof rota !== 'string' || !rota.startsWith('/')) return
  if (ROTA_DO_SISTEMA.test(window.location.pathname)) solicitarNavegacaoInterna(rota)
  else window.location.assign(rota)
}

// controllerchange: outro SW assumiu o controle (acontece sozinho quando as abas da
// versão antiga fecham). Só recarrega, uma vez, para já servir a versão nova.
function recarregarQuandoSwAssumir() {
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (recarregando) return
    recarregando = true
    window.location.reload()
  })
}

function ouvirMensagensDoSw() {
  navigator.serviceWorker.addEventListener('message', (evento) => {
    if (evento.data) abrirRotaDaNotificacao(evento.data)
  })
}

// Oportunidades de checar atualização: intervalo, voltar a ficar online, aba visível,
// foco da janela e navegação (pageshow).
function agendarVerificacoes(verificar) {
  setInterval(verificar, CHECK_INTERVAL_MS)

  window.addEventListener('online', () => {
    navigator.serviceWorker.controller?.postMessage({ type: 'CHECK_UPDATE' })
    verificar()
    registrarBgSync(swReg)
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') verificar()
  })
  window.addEventListener('focus', verificar)
  window.addEventListener('pageshow', verificar)
}

function reagendarTentativa(acao) {
  if (retryCount >= MAX_RETRIES) return
  retryCount++
  clearTimeout(retryTimer)
  retryTimer = setTimeout(acao, RETRY_INTERVAL_MS)
}

async function iniciarSW() {
  if (!('serviceWorker' in navigator)) return
  try {
    swReg = await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' })
    const verificarAtualizacao = () => checkUpdate(swReg)

    recarregarQuandoSwAssumir()
    ouvirMensagensDoSw()
    await checkUpdate(swReg)
    agendarVerificacoes(verificarAtualizacao)
    await registrarBgSync(swReg)
  } catch {
    reagendarTentativa(() => iniciarSW())
  }
}

// ── Efeitos da raiz, um por responsabilidade ──────────────────

function lerSessaoAtiva() {
  try { return sessionStorage.getItem('pp_sessao_ativa') === '1' } catch { return false }
}

// Cardápio público (cliente externo via link/QR): NÃO registra service worker.
// Seguir um link de divulgação não deve instalar PWA/cache — isso fazia o navegador
// normal servir uma versão antiga, enquanto o modo anônimo (sem SW) funcionava.
// Aqui remove qualquer SW/cache já preso e, se a aba estava presa, recarrega UMA vez.
function removerSwPresoDoCardapio() {
  if (!('serviceWorker' in navigator && navigator.serviceWorker.getRegistrations)) return

  const apagarCaches = () => {
    if (window.caches?.keys) caches.keys().then((chaves) => Promise.all(chaves.map((chave) => caches.delete(chave)))).catch(() => {})
  }
  const recarregarUmaVez = () => {
    try {
      if (!sessionStorage.getItem('pp_cardapio_sw_limpo')) {
        sessionStorage.setItem('pp_cardapio_sw_limpo', '1')
        window.location.reload()
      }
    } catch { /* recarregar uma vez é só tentativa: se falhar, a limpeza do SW já foi feita */ }
  }

  navigator.serviceWorker.getRegistrations().then((registros) => {
    const estavaPreso = registros.length > 0 && !!navigator.serviceWorker.controller
    return Promise.all(registros.map((registro) => registro.unregister())).then(() => {
      apagarCaches()
      if (estavaPreso) recarregarUmaVez()
    })
  }).catch(() => {})
}

function useRegistroDoServiceWorker(ehCardapio) {
  useEffect(() => {
    if (!import.meta.env.PROD) return
    if (ehCardapio) return removerSwPresoDoCardapio()
    iniciarSW()
  }, [])
}

// Só guarda o evento do prompt nativo de instalação (beforeinstallprompt), sem diálogo
// em tela nenhuma: o botão "Instalar o Pedido Prime" das Configurações de notificação
// (NotificationSettings.jsx, via pwaInstallBridge) o usa quando o push exige app instalado.
function usePonteDeInstalacao() {
  useEffect(() => {
    const aoOferecer = (evento) => { evento.preventDefault(); guardarPromptInstalacao(evento) }
    const aoInstalar = () => limparPromptInstalacao()
    window.addEventListener('beforeinstallprompt', aoOferecer)
    window.addEventListener('appinstalled', aoInstalar)
    return () => {
      window.removeEventListener('beforeinstallprompt', aoOferecer)
      window.removeEventListener('appinstalled', aoInstalar)
    }
  }, [])
}

const ATRASO_ROLAGEM_CAMPO_MS = 280

// Ao focar input/textarea/select, centraliza o campo na área visível para o teclado do
// celular não escondê-lo (campos com data-no-scroll="1" ficam de fora).
function useCampoFocadoVisivel() {
  useEffect(() => {
    const aoFocar = (evento) => {
      const campo = evento.target
      if (!campo || typeof campo.matches !== 'function' || !campo.matches('input, textarea, select')) return
      if (campo.dataset && campo.dataset.noScroll === '1') return
      setTimeout(() => {
        try { campo.scrollIntoView({ block: 'center', behavior: 'smooth' }) } catch { /* scrollIntoView pode falhar em navegadores sem suporte às opções usadas */ }
      }, ATRASO_ROLAGEM_CAMPO_MS)
    }
    window.addEventListener('focusin', aoFocar)
    return () => window.removeEventListener('focusin', aoFocar)
  }, [])
}

const CHAVE_SAIU_DA_TELA_CHEIA = 'pp_fs_usuario_saiu' // '1' = usuário saiu (Esc) → não reentrar

function usuarioSaiuDaTelaCheia() {
  try { return sessionStorage.getItem(CHAVE_SAIU_DA_TELA_CHEIA) === '1' } catch { return false }
}

function registrarSaidaDaTelaCheia(saiu) {
  try {
    if (saiu) sessionStorage.setItem(CHAVE_SAIU_DA_TELA_CHEIA, '1')
    else sessionStorage.removeItem(CHAVE_SAIU_DA_TELA_CHEIA)
  } catch { /* sessionStorage pode estar indisponível (modo privado/bloqueio) */ }
}

// Pede tela cheia (no-op se já estiver, ou se o usuário tiver saído com Esc).
function pedirTelaCheia() {
  if (document.fullscreenElement || usuarioSaiuDaTelaCheia()) return
  const raiz = document.documentElement
  const pedido = raiz.requestFullscreen || raiz.webkitRequestFullscreen || raiz.mozRequestFullScreen || raiz.msRequestFullscreen
  try { pedido?.call(raiz)?.catch?.(() => {}) } catch { /* Fullscreen pode ser negado ou indisponível */ }
}

// App instalado no desktop abre e permanece em tela cheia em TODAS as telas, reentrando
// no próximo gesto após navegações/recarregamentos (sem oscilar: já em tela cheia, nada
// acontece). Esc sai e pára de reentrar até a tela cheia voltar manualmente (F11).
// O aviso "pressione Esc para sair" é UI nativa do navegador, não removível por código.
function useTelaCheiaPersistente() {
  useEffect(() => {
    if (!ehStandaloneLocal()) return
    if (/Android|iPhone|iPad|iPod/.test(navigator.userAgent)) return // mobile já é tela cheia

    const aoGesto = () => pedirTelaCheia()
    const aoApertarTecla = (evento) => {
      if (evento.key === 'Escape' && document.fullscreenElement) registrarSaidaDaTelaCheia(true)
    }
    const aoMudarTelaCheia = () => { if (document.fullscreenElement) registrarSaidaDaTelaCheia(false) }

    pedirTelaCheia() // alguns navegadores aceitam logo após abrir o PWA

    window.addEventListener('pointerdown', aoGesto)
    window.addEventListener('keydown', aoGesto)
    window.addEventListener('keydown', aoApertarTecla, true)
    document.addEventListener('fullscreenchange', aoMudarTelaCheia)
    document.addEventListener('webkitfullscreenchange', aoMudarTelaCheia)

    return () => {
      window.removeEventListener('pointerdown', aoGesto)
      window.removeEventListener('keydown', aoGesto)
      window.removeEventListener('keydown', aoApertarTecla, true)
      document.removeEventListener('fullscreenchange', aoMudarTelaCheia)
      document.removeEventListener('webkitfullscreenchange', aoMudarTelaCheia)
    }
  }, [])
}

function Root() {
  const [path, setPath] = useState(window.location.pathname)
  const ehSistema = ROTA_DO_SISTEMA.test(path)
  const ehCardapio = ROTA_DO_CARDAPIO.test(path)
  // Usuário autenticado nunca cai na landing pelo "voltar": qualquer rota
  // (inclusive "/") com sessão ativa renderiza o App (que mantém a tela atual).
  const sessaoAtiva = lerSessaoAtiva()
  const mostraSistema = ehSistema || sessaoAtiva

  useEffect(() => {
    const aoVoltar = () => setPath(window.location.pathname)
    window.addEventListener('popstate', aoVoltar)
    return () => window.removeEventListener('popstate', aoVoltar)
  }, [])

  useRegistroDoServiceWorker(ehCardapio)
  usePonteDeInstalacao()
  useCampoFocadoVisivel()
  useTelaCheiaPersistente()

  const navigate = useCallback((to) => {
    if (to === window.location.pathname) return
    window.history.pushState({}, '', to)
    setPath(to)
    window.scrollTo(0, 0)
  }, [])

  // Páginas públicas, sem banner PWA/instância. O badge de versão aparece só na tela de
  // login (dentro de <App/>), nunca na landing nem nas demais telas.
  const publica = paginaPublicaDaRota(path, ehCardapio)
  if (publica) return <Suspense fallback={<Abrindo />}>{publica}</Suspense>

  return (
    <>
      <Suspense fallback={<Abrindo />}>
        {mostraSistema ? <App /> : <LandingPage navigate={navigate} />}
      </Suspense>
      {mostraSistema && <BiometriaEnrollDialog />}
      {mostraSistema && import.meta.env.PROD && <AvisoVersaoNova />}
      {mostraSistema && <AvisoAtualizado />}
      {mostraSistema && <ConfirmacaoGlobal />}
    </>
  )
}

// Formulário do CRM, acompanhamento por link e cardápio: páginas que não montam o sistema.
function paginaPublicaDaRota(path, ehCardapio) {
  if (/^\/contato\/[a-f0-9]{32}\/?$/i.test(path)) return <CrmFormularioPublico />
  if (/^\/cardapio\/acompanhar\/?$/.test(path)) return <CardapioAcompanharLink />
  if (ehCardapio) return <CardapioPublico />
  return null
}

// Descarta SW em espera e caches do navegador (melhor esforço): o recarregamento ainda
// funciona sem cache/SW.
async function esvaziarCachesEAtivarSw() {
  const registro = await navigator.serviceWorker?.getRegistration?.()
  if (registro?.waiting) registro.waiting.postMessage({ type: 'SKIP_WAITING' })
  if (!('caches' in window)) return
  const chaves = await caches.keys()
  await Promise.all(chaves.map((chave) => caches.delete(chave)))
}

async function limparCacheEAtivarSwNovo() {
  try { await esvaziarCachesEAtivarSw() } catch { /* sem cache/SW o recarregamento funciona igual */ }
}

async function recarregarVersaoAtual() {
  await limparCacheEAtivarSwNovo()
  const destino = new URL(window.location.href)
  destino.searchParams.set('recuperar', Date.now().toString())
  window.location.replace(destino.toString())
}

const ESTILO_ERRO_FUNDO = {
  minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center',
  background: '#012E46', color: '#e2e8f0', padding: 24, fontFamily: 'system-ui, sans-serif',
}

function telaDeErroFatal(erro, aoRecarregar) {
  return (
    <div style={ESTILO_ERRO_FUNDO}>
      <div style={{ maxWidth: 520, width: '100%', border: '1px solid rgba(248,113,113,.3)', background: 'rgba(239,68,68,.08)', borderRadius: 24, padding: 28, textAlign: 'center' }}>
        <div style={{ fontSize: 34 }}>⚠️</div>
        <h1 style={{ fontSize: 20, fontWeight: 800, color: '#fff', margin: '8px 0' }}>Ops! Algo deu errado ao abrir esta tela</h1>
        <p style={{ fontSize: 14, color: '#cbd5e1' }}>Tente recarregar. Se continuar, envie a mensagem abaixo ao suporte.</p>
        <pre style={{ marginTop: 12, textAlign: 'left', whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: 12, color: '#fca5a5', background: 'rgba(0,0,0,.3)', borderRadius: 12, padding: 12, maxHeight: 200, overflow: 'auto' }}>{String(erro?.stack || erro?.message || erro)}</pre>
        <button onClick={aoRecarregar} style={{ marginTop: 16, background: '#F38525', color: '#0A1424', fontWeight: 800, border: 'none', borderRadius: 16, padding: '12px 20px', cursor: 'pointer' }}>Recarregar versão atual</button>
      </div>
    </div>
  )
}

// ErrorBoundary RAIZ: qualquer erro de render do app (inclusive no <App/>) mostra
// uma mensagem com o erro + botão de recarregar — em vez de uma tela preta.
class RootErrorBoundary extends Component {
  constructor(p) { super(p); this.state = { erro: null } }
  static getDerivedStateFromError(erro) { return { erro } }
  componentDidCatch(erro, info) { console.error('Erro fatal de render:', erro, info) }
  render() {
    const { erro } = this.state
    if (erro) return telaDeErroFatal(erro, recarregarVersaoAtual)
    return this.props.children
  }
}

function montarApp() {
  const elementoRaiz = document.getElementById('root')
  ReactDOMClient.createRoot(elementoRaiz).render(
    <ModoEstrito>
      <RootErrorBoundary>
        <Root />
      </RootErrorBoundary>
    </ModoEstrito>,
  )
}

// Login compartilhado entre abas (ver lib/sessaoEntreAbas.js): esta aba passa a
// responder às abas novas e, se ela mesma for nova (sem marcador), pede a sessão às
// outras antes de montar o app — espera curta e só quando há JWT guardado.
// O cardápio público não participa.
function iniciarAplicacao() {
  if (ROTA_DO_CARDAPIO.test(window.location.pathname)) {
    montarApp()
    return
  }
  sessaoEntreAbas().recuperarSessao().catch(() => false).finally(montarApp)
}

// Link curto do cardápio que vai por WhatsApp (/c/<PREFIXO>/<código>): grava
// a abertura e segue direto ao cardápio, sem montar o app.
const linkCurtoWhatsapp = linkWhatsappDaUrl(window.location.pathname)
if (linkCurtoWhatsapp) abrirLinkWhatsapp(linkCurtoWhatsapp)
else iniciarAplicacao()

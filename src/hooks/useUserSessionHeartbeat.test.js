/** @vitest-environment jsdom -- DOM simulado */
/*
 * Especificação do hook useUserSessionHeartbeat (pulso da sessão de acesso).
 *
 * Pontos cobertos por esta suíte:
 *  1. onSessionStarted: o chamador é avisado só quando a abertura da sessão
 *     (boot novo, e não uma troca de empresa) termina com sucesso.
 *  2. shouldSuppressRevocation: é uma função consultada ANTES de qualquer
 *     revogação. Se devolver true (logout local em curso ou sessão do
 *     dispositivo ainda não pronta) a revogação remota recua, evitando logout
 *     duplicado e a perda do token que o logout local ainda precisa ler.
 *  3. Admissão canônica: manutenção e aparelho bloqueado revogam a sessão, e o
 *     pulso de 45s continua mesmo com a aba em segundo plano.
 *
 * Sem @testing-library (fora das dependências): mesmo estilo de
 * src/lib/usePwaPromptTimer.test.js, com react-dom/client + act.
 */
import { act, createElement } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

// ---------------------------------------------------------------------------
// Dublês da camada de API (o vi.mock é hoistado, por isso o vi.hoisted)
// ---------------------------------------------------------------------------
const dubles = vi.hoisted(() => ({
  iniciarSessaoAcesso: vi.fn(), trocarContextoSessaoAcesso: vi.fn(), heartbeatSessaoAcesso: vi.fn(),
  limparSessionToken: vi.fn(), escutarSessaoPropria: vi.fn(),
}))

vi.mock("../lib/accessControl/api.js", () => ({
  iniciarSessaoAcesso: dubles.iniciarSessaoAcesso,
  trocarContextoSessaoAcesso: dubles.trocarContextoSessaoAcesso,
  heartbeatSessaoAcesso: dubles.heartbeatSessaoAcesso,
  limparSessionToken: dubles.limparSessionToken,
  escutarSessaoPropria: dubles.escutarSessaoPropria,
}))

// O aviso de saída tem testes próprios (avisoSaida.test.js); aqui só confere a ligação com o ciclo.
const avisoDeSaida = vi.hoisted(() => ({ iniciar: vi.fn(), desligar: vi.fn() }))
vi.mock("../lib/accessControl/avisoSaida.js", () => ({
  iniciarAvisoDeSaidaDaSessao: (...args) => { avisoDeSaida.iniciar(...args); return avisoDeSaida.desligar },
}))

const { useUserSessionHeartbeat } = await import("./useUserSessionHeartbeat.js")

// ---------------------------------------------------------------------------
// Infraestrutura de montagem
// ---------------------------------------------------------------------------
const PULSO_MS = 45_000

function ComponenteDeTeste({ user, options }) {
  useUserSessionHeartbeat(user, options)
  return null
}

let areaDeMontagem = null
let raiz = null

function montarHook(usuario, opcoes) {
  areaDeMontagem = document.createElement("div")
  document.body.appendChild(areaDeMontagem)
  raiz = createRoot(areaDeMontagem)
  act(function () {
    raiz.render(createElement(ComponenteDeTeste, { user: usuario, options: opcoes }))
  })
}

function desmontarHook() {
  act(function () {
    raiz.unmount()
  })
  areaDeMontagem.remove()
}

/** Dá tempo para as microtasks do boot assíncrono (await da abertura) se resolverem. */
async function aguardarAbertura() {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
  })
}

/** Avança `ms` do relógio falso dentro de um act. */
async function passarTempo(ms) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

/** Simula o retorno da aba ao foco, o que provoca um pulso imediato. */
async function devolverFoco() {
  act(function () {
    window.dispatchEvent(new Event("focus"))
  })
  await aguardarAbertura()
}

function criarErro(codigo, mensagem = "falha") {
  const erro = new Error(mensagem)
  erro.code = codigo
  return erro
}

// Função que o hook entrega a escutarSessaoPropria para ser avisado do fechamento remoto.
let notificarFechamentoRemoto = null

beforeEach(function () {
  vi.clearAllMocks()
  notificarFechamentoRemoto = null
  dubles.iniciarSessaoAcesso.mockResolvedValue("sess-1")
  dubles.trocarContextoSessaoAcesso.mockResolvedValue(null)
  dubles.heartbeatSessaoAcesso.mockResolvedValue({ status: "active", alive: true })
  dubles.escutarSessaoPropria.mockImplementation((_idSessao, aoFechar) => {
    notificarFechamentoRemoto = aoFechar
    return () => undefined
  })
})

afterEach(() => {
  if (raiz) desmontarHook();
  raiz = null
})

/** Monta, espera a abertura e faz o servidor declarar a sessão fechada. */
async function abrirEDerrubarPeloServidor(opcoes) {
  montarHook({ id: 1 }, opcoes)
  await aguardarAbertura()
  act(function () {
    notificarFechamentoRemoto({ status: "closed" })
  })
}

// ---------------------------------------------------------------------------
// 1. onSessionStarted
// ---------------------------------------------------------------------------
describe("Heartbeat de sessão: callback onSessionStarted", () => {
  it("notifica o chamador quando a abertura da sessão dá certo", async () => {
    const aoIniciar = vi.fn()

    montarHook({ id: 1 }, { onSessionStarted: aoIniciar })
    await aguardarAbertura()

    expect(dubles.iniciarSessaoAcesso).toHaveBeenCalledTimes(1)
    expect(aoIniciar).toHaveBeenCalledTimes(1)
  })

  it("fica quieto se a abertura falhar e devolver null", async () => {
    dubles.iniciarSessaoAcesso.mockResolvedValue(null)
    const aoIniciar = vi.fn()

    montarHook({ id: 1 }, { onSessionStarted: aoIniciar })
    await aguardarAbertura()

    expect(aoIniciar).not.toHaveBeenCalled()
  })

  it("fica quieto quando o super admin só muda de loja (troca de contexto)", async () => {
    const aoIniciar = vi.fn()
    const opcoesParaLoja = (idLoja) => ({
      onSessionStarted: aoIniciar,
      trackCompanyContext: true,
      lojaId: idLoja,
    })
    montarHook({ id: 1 }, opcoesParaLoja(10))
    await aguardarAbertura()
    aoIniciar.mockClear()
    dubles.trocarContextoSessaoAcesso.mockResolvedValue("sess-2")

    act(function () {
      raiz.render(
        createElement(ComponenteDeTeste, { user: { id: 1 }, options: opcoesParaLoja(20) }),
      )
    })
    await aguardarAbertura()

    expect(dubles.trocarContextoSessaoAcesso).toHaveBeenCalled()
    expect(aoIniciar).not.toHaveBeenCalled()
  })
})

// ---------------------------------------------------------------------------
// 2. Super admin com empresa em foco já na abertura
// ---------------------------------------------------------------------------
describe("Heartbeat de sessão: super admin com empresa em foco desde o início", () => {
  it("abre a sessão, amarra à empresa e passa a ouvir a sessão nova", async () => {
    dubles.trocarContextoSessaoAcesso.mockResolvedValue("sess-loja")

    montarHook({ id: 1 }, { trackCompanyContext: true, lojaId: 9 })
    await aguardarAbertura()

    expect(dubles.iniciarSessaoAcesso).toHaveBeenCalledTimes(1)
    expect(dubles.trocarContextoSessaoAcesso).toHaveBeenCalledTimes(1)
    expect(dubles.trocarContextoSessaoAcesso).toHaveBeenCalledWith(9)
    expect(dubles.escutarSessaoPropria).toHaveBeenCalledWith("sess-loja", expect.any(Function))
  })

  it("continua com a sessão recém-aberta quando a amarração devolve null", async () => {
    dubles.trocarContextoSessaoAcesso.mockResolvedValue(null)

    montarHook({ id: 1 }, { trackCompanyContext: true, lojaId: 9 })
    await aguardarAbertura()

    expect(dubles.escutarSessaoPropria).toHaveBeenCalledWith("sess-1", expect.any(Function))
  })

  it("não troca de contexto quando não há empresa em foco", async () => {
    montarHook({ id: 1 }, { trackCompanyContext: true, lojaId: null })
    await aguardarAbertura()

    expect(dubles.trocarContextoSessaoAcesso).not.toHaveBeenCalled()
  })

  it("não troca de contexto para usuário comum, sem trackCompanyContext", async () => {
    montarHook({ id: 2 }, { lojaId: 9 })
    await aguardarAbertura()

    expect(dubles.trocarContextoSessaoAcesso).not.toHaveBeenCalled()
  })

  it("não tenta amarrar se a abertura da sessão falhou", async () => {
    dubles.iniciarSessaoAcesso.mockResolvedValue(null)

    montarHook({ id: 1 }, { trackCompanyContext: true, lojaId: 9 })
    await aguardarAbertura()

    expect(dubles.trocarContextoSessaoAcesso).not.toHaveBeenCalled()
  })

  it("mantém o aviso onSessionStarted uma única vez na abertura", async () => {
    const aoIniciar = vi.fn()

    montarHook({ id: 1 }, { trackCompanyContext: true, lojaId: 9, onSessionStarted: aoIniciar })
    await aguardarAbertura()

    expect(aoIniciar).toHaveBeenCalledTimes(1)
  })
})

// ---------------------------------------------------------------------------
// 3. shouldSuppressRevocation
// ---------------------------------------------------------------------------
describe("Heartbeat de sessão: shouldSuppressRevocation e a revogação remota", () => {
  it("durante logout local não apaga o token nem aciona onSessionRevoked", async () => {
    const aoRevogar = vi.fn()
    montarHook({ id: 1 }, { onSessionRevoked: aoRevogar, shouldSuppressRevocation: () => true })
    await aguardarAbertura()
    expect(notificarFechamentoRemoto).toBeTypeOf("function")

    act(function () {
      notificarFechamentoRemoto({ status: "closed" })
    })

    expect(dubles.limparSessionToken).not.toHaveBeenCalled()
    expect(aoRevogar).not.toHaveBeenCalled()
  })

  it("com a sessão do dispositivo ainda não pronta (sem logout local) também recua", async () => {
    // O chamador real (App.jsx) responde true enquanto sessaoDispositivoPronta=false,
    // ou seja, quando o login ainda não terminou de abrir a sessão.
    const aoRevogar = vi.fn()

    await abrirEDerrubarPeloServidor({
      onSessionRevoked: aoRevogar,
      shouldSuppressRevocation: () => true,
    })

    expect(dubles.limparSessionToken).not.toHaveBeenCalled()
    expect(aoRevogar).not.toHaveBeenCalled()
  })

  it.each([
    ["sessão pronta e sem logout local", { shouldSuppressRevocation: () => false }],
    ["sem shouldSuppressRevocation definido (compatibilidade)", {}],
  ])("%s: o fechamento remoto apaga o token e aciona onSessionRevoked", async (_rotulo, extras) => {
    const aoRevogar = vi.fn()

    await abrirEDerrubarPeloServidor({ onSessionRevoked: aoRevogar, ...extras })

    expect(dubles.limparSessionToken).toHaveBeenCalledTimes(1)
    expect(aoRevogar).toHaveBeenCalledTimes(1)
  })
})

// ---------------------------------------------------------------------------
// 4. Admissão canônica
// ---------------------------------------------------------------------------
describe("Heartbeat de sessão: admissão canônica", () => {
  it(`revoga com o motivo "maintenance" quando a abertura lança MAINTENANCE_LOGIN_LOCKED`, async () => {
    dubles.iniciarSessaoAcesso.mockRejectedValue(
      criarErro("MAINTENANCE_LOGIN_LOCKED", "manutenção"),
    )
    const aoRevogar = vi.fn()

    montarHook({ id: 1 }, { onSessionRevoked: aoRevogar, shouldSuppressRevocation: () => false })
    await aguardarAbertura()

    expect(aoRevogar).toHaveBeenCalledWith("maintenance")
  })

  it("revoga por manutenção no pulso de 45s quando o heartbeat responde maintenance", async () => {
    vi.useFakeTimers()
    dubles.heartbeatSessaoAcesso.mockResolvedValue({ status: "maintenance", alive: false })
    const aoRevogar = vi.fn()
    montarHook({ id: 1 }, { onSessionRevoked: aoRevogar, shouldSuppressRevocation: () => false })
    await aguardarAbertura()

    await passarTempo(PULSO_MS)

    expect(aoRevogar).toHaveBeenCalledWith("maintenance")
    vi.useRealTimers()
  })
})

// ---------------------------------------------------------------------------
// 5. Aba em segundo plano
// ---------------------------------------------------------------------------
describe("Heartbeat de sessão: aba em segundo plano não deixa a sessão expirar", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it(`o pulso chama heartbeatSessaoAcesso mesmo com visibilityState "hidden"`, async () => {
    vi.useFakeTimers()
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden")
    montarHook({ id: 1 }, { shouldSuppressRevocation: () => false })
    await aguardarAbertura()
    dubles.heartbeatSessaoAcesso.mockClear()

    await passarTempo(PULSO_MS)

    expect(dubles.heartbeatSessaoAcesso).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })
})

// ---------------------------------------------------------------------------
// 6. Ciclo de vida
// ---------------------------------------------------------------------------
describe("Heartbeat de sessão: ciclo de vida", () => {
  it("abre com loginMethod password e, ao desmontar, encerra realtime, intervalo e listeners", async () => {
    vi.useFakeTimers()
    const encerrarRealtime = vi.fn()
    dubles.escutarSessaoPropria.mockImplementation(() => encerrarRealtime)
    montarHook({ id: 1 }, {})
    await aguardarAbertura()
    expect(dubles.iniciarSessaoAcesso).toHaveBeenCalledWith({ loginMethod: "password" })
    await devolverFoco()
    expect(dubles.heartbeatSessaoAcesso).toHaveBeenCalledTimes(1)

    desmontarHook()
    raiz = null

    expect(encerrarRealtime).toHaveBeenCalledTimes(1)
    dubles.heartbeatSessaoAcesso.mockClear()
    window.dispatchEvent(new Event("focus"))
    document.dispatchEvent(new Event("visibilitychange"))
    await vi.advanceTimersByTimeAsync(2 * PULSO_MS)
    expect(dubles.heartbeatSessaoAcesso).not.toHaveBeenCalled()
    vi.useRealTimers()
  })

  it.each(["closed", "expired"])(
    "heartbeat com status %s revoga só uma vez, ainda que haja dois pulsos",
    async (statusDoServidor) => {
      dubles.heartbeatSessaoAcesso.mockResolvedValue({ status: statusDoServidor, alive: false })
      const aoRevogar = vi.fn()
      montarHook({ id: 1 }, { onSessionRevoked: aoRevogar })
      await aguardarAbertura()

      await devolverFoco()
      await devolverFoco()

      expect(aoRevogar.mock.calls).toEqual([["heartbeat"]])
    },
  )

  it(`aparelho bloqueado no login revoga com o motivo "blocked"`, async () => {
    dubles.iniciarSessaoAcesso.mockRejectedValue(criarErro("DEVICE_BLOCKED", "x"))
    const aoRevogar = vi.fn()

    montarHook({ id: 1 }, { onSessionRevoked: aoRevogar })
    await aguardarAbertura()

    expect(aoRevogar).toHaveBeenCalledWith("blocked")
  })
})

// ---------------------------------------------------------------------------
// Aviso de saída da sessão (fechar a aba): ligado enquanto há usuário logado
// ---------------------------------------------------------------------------
describe("Heartbeat de sessão: aviso de saída", () => {
  it("liga o aviso de saída com o usuário logado e desliga junto com o ciclo", async () => {
    montarHook({ id: 1 }, {})
    await aguardarAbertura()
    expect(avisoDeSaida.iniciar).toHaveBeenCalledTimes(1)
    expect(avisoDeSaida.desligar).not.toHaveBeenCalled()

    desmontarHook()
    raiz = null
    expect(avisoDeSaida.desligar).toHaveBeenCalledTimes(1)
  })

  it("sem usuário logado não liga o aviso", async () => {
    montarHook(null, {})
    await aguardarAbertura()
    expect(avisoDeSaida.iniciar).not.toHaveBeenCalled()
  })
})

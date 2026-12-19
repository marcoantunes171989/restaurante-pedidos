/** @vitest-environment jsdom */
import { vi, it, expect, describe, beforeEach, afterEach } from 'vitest'

// Versão assíncrona: espera o corpo terminar antes da limpeza.
const executarComLimpezaAsync = async (corpo, limpeza) => {
  try {
    return await corpo()
  } finally {
    limpeza()
  }
}

// Contexto: a tabela tab_dispositivos foi fechada para clientes na migration 125
// (HTTP 403 real em HML: "permission denied for table tab_dispositivos").
// As funções de dispositivo do front passaram a usar RPCs SECURITY DEFINER:
//   registrar -> app_dispositivo_registrar     listar  -> app_dispositivos_listar
//   renomear  -> app_dispositivo_renomear      remover -> app_dispositivo_remover
//
// O que este arquivo garante:
//   1. nenhuma dessas funções volta a tocar a tabela por `.from(...)`;
//   2. loja_id e user_email nunca valem como autoridade vinda do navegador
//      (o servidor resolve tenant e identidade);
//   3. o session_token enviado é o real (ACCESS_SESSION_KEY no sessionStorage,
//      o mesmo mecanismo de app_sessao_*), e erros de posse do aparelho ou de
//      exclusividade da mesa vindos do servidor não são engolidos.
//
// O cliente Supabase inteiro é simulado: nenhuma chamada de rede acontece.

const RPC_REGISTRAR = 'app_dispositivo_registrar'
const RPC_LISTAR = 'app_dispositivos_listar'
const RPC_RENOMEAR = 'app_dispositivo_renomear'
const RPC_REMOVER = 'app_dispositivo_remover'

const MENSAGEM_TABELA_FECHADA = 'tab_dispositivos fechada — não deveria ser chamada'
const respostaTabelaFechada = () => Promise.resolve({ data: null, error: { message: MENSAGEM_TABELA_FECHADA } })

const DISPOSITIVO_LISTADO = {
  device_id: 'dev-1',
  nome: 'Tablet 1',
  versao: '1.0',
  user_email: 'a@x.com',
  loja_id: 9,
  plataforma: 'ua',
  standalone: false,
  ultima_atividade: '2026-01-01T00:00:00Z',
  criado_em: '2026-01-01T00:00:00Z',
  mesa: '3',
}

// RPC simulada: devolve uma resposta de sucesso coerente com cada função.
const rpcSimulada = vi.fn(async (nome, params) => {
  switch (nome) {
    case RPC_REGISTRAR:
      return { data: { device_id: params.p_device_id, mesa: params.p_mesa }, error: null }
    case RPC_LISTAR:
      return { data: [DISPOSITIVO_LISTADO], error: null }
    case RPC_RENOMEAR:
      return { data: { device_id: params.p_device_id, nome: params.p_nome }, error: null }
    case RPC_REMOVER:
      return { data: { ok: true, device_id: params.p_device_id, removido: true }, error: null }
    default:
      return { data: null, error: null }
  }
})

// Qualquer acesso direto à tabela responde com erro (e é rastreado pelo espião).
const fromMock = vi.fn(() => ({ upsert: respostaTabelaFechada, select: respostaTabelaFechada, delete: () => ({ eq: respostaTabelaFechada }) }))

vi.mock('@supabase/supabase-js', () => {
  const montarClienteFalso = () => ({
    rpc: rpcSimulada, from: fromMock, storage: { from: () => ({}) },
    channel: () => ({ on: () => ({ subscribe: () => undefined }) }), removeChannel: () => undefined,
  })
  return { createClient: montarClienteFalso }
})

const moduloSupabase = await import('./supabase.js')
const { registrarDispositivo, fetchDispositivos, renomearDispositivo } = moduloSupabase
const { removerDispositivo, escutarDispositivos } = moduloSupabase
const { ACCESS_SESSION_KEY } = await import('./accessControl/constants.js')

// --- helpers de cenário ---

const limparSessao = () => {
  try { sessionStorage.clear() } catch { /* ignore */ }
}

/** Registra um dispositivo com valores padrão (sobrescreva só o que importa no caso). */
const registrar = (sobrescritas = {}) =>
  registrarDispositivo({ deviceId: 'dev-1', versao: '1.0', lojaId: 9, mesa: '3', ...sobrescritas })

/** Parâmetros enviados na chamada da RPC de registro. */
const parametrosDoRegistro = () => {
  const [, params] = rpcSimulada.mock.calls.find(([nome]) => nome === RPC_REGISTRAR)
  return params
}

/** Faz a próxima chamada de RPC falhar com a mensagem informada. */
const proximaRpcFalha = (message) =>
  rpcSimulada.mockImplementationOnce(async () => ({ data: null, error: { message } }))

beforeEach(limparSessao)
afterEach(limparSessao)

describe('dispositivos via RPC segura (migration 125)', () => {
  it('registrar chama a RPC e nunca faz upsert direto na tabela', async () => {
    rpcSimulada.mockClear(); fromMock.mockClear()
    await registrar()
    expect(rpcSimulada).toHaveBeenCalledWith(RPC_REGISTRAR, expect.objectContaining({ p_device_id: 'dev-1', p_mesa: '3' }))
    expect(fromMock).not.toHaveBeenCalledWith('tab_dispositivos')
  })

  describe('session_token', () => {
    it('envia o token real guardado em sessionStorage, sem criar token paralelo', async () => {
      rpcSimulada.mockClear()
      sessionStorage.setItem(ACCESS_SESSION_KEY, 'sessao-ativa-do-tablet')
      await registrar()
      expect(parametrosDoRegistro().p_session_token).toBe('sessao-ativa-do-tablet')
    })

    it('sem token na sessão envia null (nunca inventa um) e o servidor falha fechado', async () => {
      rpcSimulada.mockClear()
      await registrar()
      expect(parametrosDoRegistro().p_session_token).toBeNull()
    })
  })

  describe('erros do servidor não são engolidos', () => {
    it('device_session_mismatch (device_id de outro aparelho do mesmo tenant) é rejeitado', async () => {
      rpcSimulada.mockClear()
      proximaRpcFalha('device_session_mismatch')
      await expect(registrar({ deviceId: 'dev-de-outro-tablet' })).rejects.toThrow(/device_session_mismatch/)
    })

    it('mesa_em_uso_outro_dispositivo (disputa pela mesma mesa) é propagado', async () => {
      rpcSimulada.mockClear()
      proximaRpcFalha('mesa_em_uso_outro_dispositivo')
      await expect(registrar()).rejects.toThrow(/mesa_em_uso_outro_dispositivo/)
    })

    it('qualquer erro da RPC de registro faz a função rejeitar', async () => {
      rpcSimulada.mockClear()
      proximaRpcFalha('device_loja_conflito')
      await expect(registrar({ deviceId: 'dev-2', mesa: '5' })).rejects.toThrow()
    })
  })

  describe('tenant e identidade são decididos pelo servidor', () => {
    it('loja_id é só repassado como proposta (sem SELECT nem checagem local) e não há p_user_email', async () => {
      rpcSimulada.mockClear()
      await registrar({ lojaId: 999, mesa: null })
      const params = parametrosDoRegistro()
      // Quem decide se p_loja_id vale é a RPC (para não-super ele é sempre ignorado).
      expect(params.p_loja_id).toBe(999)
      expect(params).not.toHaveProperty('p_user_email')
    })

    it('user_email não é parâmetro da RPC de escrita', async () => {
      rpcSimulada.mockClear()
      await registrar({ mesa: null })
      expect(Object.keys(parametrosDoRegistro())).not.toContain('p_user_email')
    })

    it('liberar a mesa (cleanup) manda mesa null com o device_id do aparelho atual', async () => {
      rpcSimulada.mockClear()
      await registrar({ mesa: null })
      const params = parametrosDoRegistro()
      expect(params.p_device_id).toBe('dev-1')
      expect(params.p_mesa).toBeNull()
    })
  })

  describe('leitura, renomeação, remoção e escuta', () => {
    it('fetchDispositivos lê pela RPC, mapeia os campos e não faz SELECT direto', async () => {
      fromMock.mockClear()
      const lista = await fetchDispositivos()
      expect(lista).toHaveLength(1)
      expect(lista[0]).toMatchObject({ deviceId: 'dev-1', mesa: '3' })
      expect(fromMock).not.toHaveBeenCalled()
    })

    it('renomear e remover usam as RPCs (nada de .from)', async () => {
      fromMock.mockClear()
      await renomearDispositivo('dev-1', 'Novo nome')
      await removerDispositivo('dev-1')
      expect(fromMock).not.toHaveBeenCalled()
      expect(rpcSimulada).toHaveBeenCalledWith(RPC_RENOMEAR, expect.objectContaining({ p_device_id: 'dev-1', p_nome: 'Novo nome' }))
      expect(rpcSimulada).toHaveBeenCalledWith(RPC_REMOVER, { p_device_id: 'dev-1' })
    })

    it('escutarDispositivos não usa Realtime: consulta pela RPC a cada 60 s e para ao limpar', async () => {
      const INTERVALO_MS = 60000
      vi.useFakeTimers()
      await executarComLimpezaAsync(async () => {
        const aoMudar = vi.fn()
        const parar = escutarDispositivos(aoMudar)
        await vi.advanceTimersByTimeAsync(0)
        expect(aoMudar).toHaveBeenCalledTimes(1)
        await vi.advanceTimersByTimeAsync(INTERVALO_MS)
        expect(aoMudar).toHaveBeenCalledTimes(2)
        parar()
        await vi.advanceTimersByTimeAsync(INTERVALO_MS)
        expect(aoMudar).toHaveBeenCalledTimes(2)
      }, () => {
        vi.useRealTimers()
      })
    })
  })
})

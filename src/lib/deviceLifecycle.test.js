/** @vitest-environment jsdom */
//
// Ciclo de vida do dispositivo: liberarMesaDispositivoNoLogout mora em
// src/lib/deviceLifecycle.js (fora do App.jsx) e aqui é testada de forma
// isolada, sem carregar a aplicação inteira.
import { describe as grupo, expect as esperar, it as caso, vi } from 'vitest'

const rpcSimulada = vi.fn(async () => ({ data: { ok: true }, error: null }))

vi.mock('@supabase/supabase-js', () => {
  const montarClienteFalso = () => ({
    rpc: (...argumentos) => rpcSimulada(...argumentos),
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: null, error: null }) }) }) }),
    storage: { from: () => ({}) }, channel: () => ({ on: () => ({ subscribe: () => undefined }) }),
    removeChannel: () => undefined,
  })
  return { createClient: montarClienteFalso }
})

const { liberarMesaDispositivoNoLogout: liberarMesa } = await import('./deviceLifecycle.js')

grupo('liberação da mesa do dispositivo ao sair', () => {
  caso('com mesa associada, chama a RPC com mesa nula', async () => {
    rpcSimulada.mockClear()
    await liberarMesa({ tableNumber: '3', lojaId: 9 })
    esperar(rpcSimulada).toHaveBeenCalledWith(
      'app_dispositivo_registrar',
      esperar.objectContaining({ p_mesa: null, p_loja_id: 9 }),
    )
  })

  caso('sem mesa associada (vazia, zero ou ausente) não chama nada', async () => {
    rpcSimulada.mockClear()
    await liberarMesa({ tableNumber: '', lojaId: 9 })
    await liberarMesa({ tableNumber: null, lojaId: 9 })
    await liberarMesa({ tableNumber: '0', lojaId: 9 })
    await liberarMesa({ tableNumber: undefined, lojaId: 9 })
    esperar(rpcSimulada).not.toHaveBeenCalled()
  })

  caso('falha na limpeza nunca lança: o logout de segurança não pode ser barrado', async () => {
    rpcSimulada.mockClear()
    rpcSimulada.mockImplementationOnce(async () => ({ data: null, error: { message: 'device_session_mismatch' } }))
    await esperar(liberarMesa({ tableNumber: '3', lojaId: 9 })).resolves.toBeUndefined()
  })
})

import { describe as grupo, expect as esperar, it as caso, vi } from 'vitest'
import { criarPedidosRealtimeGuard as criarGuarda } from './pedidosRealtimeGuard'

/** Cria uma promessa que só termina quando `liberar()` é chamado. */
function criarPortao() {
  let soltar
  const promessa = new Promise((resolver) => {
    soltar = resolver
  })
  return { promessa, liberar: () => soltar() }
}

grupo('guarda do Realtime de pedidos', () => {
  caso('descarta a leitura que começou antes da mutação', async () => {
    const guarda = criarGuarda()

    const leituraAnterior = guarda.snapshotLeitura()

    const portao = criarPortao()

    const mutacaoEmCurso = guarda.executarMutacao(async () => {
      await portao.promessa
      return 'ok'
    })

    esperar(guarda.emMutacao()).toBe(true)
    esperar(guarda.podeAplicarLeitura(leituraAnterior)).toBe(false)

    portao.liberar()
    await mutacaoEmCurso

    esperar(guarda.emMutacao()).toBe(false)
    esperar(guarda.podeAplicarLeitura(leituraAnterior)).toBe(false)
  })

  caso('aceita uma leitura feita depois da mutação', async () => {
    const guarda = criarGuarda()

    await guarda.executarMutacao(async () => 'ok')

    const leituraPosterior = guarda.snapshotLeitura()

    esperar(guarda.podeAplicarLeitura(leituraPosterior)).toBe(true)
  })

  caso('o flush só roda quando termina a última mutação concorrente', async () => {
    const guarda = criarGuarda()
    const descarga = vi.fn()

    guarda.registrarFlush(descarga)

    const portaoA = criarPortao()
    const portaoB = criarPortao()

    const mutacaoUm = guarda.executarMutacao(() => portaoA.promessa)
    const mutacaoDois = guarda.executarMutacao(() => portaoB.promessa)

    portaoA.liberar()
    await mutacaoUm

    esperar(descarga).not.toHaveBeenCalled()

    portaoB.liberar()
    await mutacaoDois

    esperar(descarga).toHaveBeenCalledTimes(1)
  })

  caso('o guard é liberado mesmo que a RPC falhe', async () => {
    const guarda = criarGuarda()

    await esperar(
      guarda.executarMutacao(async () => {
        throw new Error('falha simulada')
      }),
    ).rejects.toThrow('falha simulada')

    esperar(guarda.emMutacao()).toBe(false)

    const leituraPosterior = guarda.snapshotLeitura()

    esperar(guarda.podeAplicarLeitura(leituraPosterior)).toBe(true)
  })
})

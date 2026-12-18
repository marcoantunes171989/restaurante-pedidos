/**
 * Coordena as alterações de pedidos com as leituras em tempo real.
 *
 * Uma leitura que começou antes, ou durante, uma alteração não pode devolver
 * à tela um status antigo. O problema que isto evita é o pedido "pular" de
 * volta: recebido → preparando → recebido → preparando.
 *
 * Como funciona: cada alteração em curso e cada alteração concluída avança um
 * contador de versão. Quem lê tira uma foto da versão antes de começar e só
 * aplica o resultado se a versão não mudou e nenhuma alteração estiver em
 * andamento.
 */
export function criarPedidosRealtimeGuard() {
  let emAndamento = 0
  let versao = 0
  const aoLiberar = new Set()

  // Ao terminar a última alteração em andamento, avisa quem pediu para
  // sincronizar. Um assinante com defeito não impede os demais.
  function avisarAssinantes() {
    for (const sincronizar of [...aoLiberar]) {
      try {
        sincronizar()
      } catch {
        // ignora: os outros assinantes seguem
      }
    }
  }

  async function executarMutacao(operacao) {
    emAndamento += 1
    versao += 1 // invalida toda leitura iniciada antes

    try {
      return await operacao()
    } finally {
      emAndamento = Math.max(0, emAndamento - 1)
      versao += 1 // invalida também as leituras iniciadas durante a operação
      if (emAndamento === 0) avisarAssinantes()
    }
  }

  const emMutacao = () => emAndamento > 0

  const snapshotLeitura = () => ({ versao })

  function podeAplicarLeitura(foto) {
    if (emAndamento !== 0) return false
    return foto != null && foto.versao === versao
  }

  function registrarFlush(sincronizar) {
    aoLiberar.add(sincronizar)
    return () => {
      aoLiberar.delete(sincronizar)
    }
  }

  return {
    executarMutacao,
    emMutacao,
    snapshotLeitura,
    podeAplicarLeitura,
    registrarFlush,
  }
}

export const pedidosRealtimeGuard = criarPedidosRealtimeGuard()

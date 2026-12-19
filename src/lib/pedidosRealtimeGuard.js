/**
 * Coordena as alterações de pedidos com as leituras em tempo real.
 *
 * Uma leitura que começou antes (ou durante) uma alteração não pode devolver à
 * tela um status antigo. O defeito evitado é o pedido "pular" de volta:
 * recebido → preparando → recebido → preparando.
 *
 * Funcionamento: cada alteração que começa e cada uma que termina avança um
 * contador de versão. Quem lê tira uma foto da versão antes de começar e só
 * aplica o resultado se a versão não mudou e se não há alteração em andamento.
 */
export function criarPedidosRealtimeGuard() {
  // Alterações em curso e contador de versão das leituras.
  let emAndamento = 0
  let versao = 0
  // Quem pediu para sincronizar quando a última alteração terminar.
  const assinantes = new Set()

  // Avisa os assinantes; um com defeito não impede os demais.
  function avisarAssinantes() {
    for (const sincronizar of [...assinantes]) {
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

  // A leitura só vale se nada está em andamento e a versão é a da foto.
  function podeAplicarLeitura(foto) {
    if (emAndamento !== 0) return false
    return foto != null && foto.versao === versao
  }

  function registrarFlush(sincronizar) {
    assinantes.add(sincronizar)
    return () => {
      assinantes.delete(sincronizar)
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

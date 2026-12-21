// Sincroniza as alterações de pedidos com as leituras em tempo real.
//
// Problema evitado: uma leitura iniciada antes (ou durante) uma alteração devolver
// à tela um status velho, fazendo o pedido "pular" de volta
// (recebido → preparando → recebido → preparando).
//
// Como funciona: cada alteração que começa e cada uma que termina avança um número
// de versão. Quem lê guarda a versão antes de começar e só aplica o resultado se
// a versão continua a mesma e nenhuma alteração está em andamento.
export function criarPedidosRealtimeGuard() {
  const estado = {
    alteracoesAbertas: 0,
    versao: 0,
    // Quem pediu para sincronizar quando a última alteração terminar.
    ouvintes: new Set(),
  };

  // Chama os ouvintes; um que falhe não impede os demais.
  const notificarOuvintes = () => {
    Array.from(estado.ouvintes).forEach((ouvinte) => {
      try {
        ouvinte();
      } catch {
        // ignora: os outros ouvintes seguem
      }
    });
  };

  const executarMutacao = async (operacao) => {
    estado.alteracoesAbertas += 1;
    estado.versao += 1; // invalida toda leitura iniciada antes
    try {
      return await operacao();
    } finally {
      estado.alteracoesAbertas = Math.max(0, estado.alteracoesAbertas - 1);
      estado.versao += 1; // invalida também as leituras iniciadas durante a operação
      if (estado.alteracoesAbertas === 0) notificarOuvintes();
    }
  };

  // A leitura só vale se nada está em andamento e a versão é a da foto.
  const podeAplicarLeitura = (foto) => estado.alteracoesAbertas === 0 && foto != null && foto.versao === estado.versao;

  const registrarFlush = (sincronizar) => {
    estado.ouvintes.add(sincronizar);
    return () => {
      estado.ouvintes.delete(sincronizar);
    };
  };

  return {
    emMutacao: () => estado.alteracoesAbertas > 0,
    executarMutacao,
    podeAplicarLeitura,
    registrarFlush,
    snapshotLeitura: () => ({ versao: estado.versao }),
  };
}

export const pedidosRealtimeGuard = criarPedidosRealtimeGuard();

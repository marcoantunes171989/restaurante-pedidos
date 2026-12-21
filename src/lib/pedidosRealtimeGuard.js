// Sincroniza as alterações de pedidos com as leituras em tempo real.
//
// Problema evitado: uma leitura iniciada antes (ou durante) uma alteração devolver
// à tela um status velho, fazendo o pedido "pular" de volta
// (recebido → preparando → recebido → preparando).
//
// Como funciona: cada alteração que começa e cada uma que termina avança um número
// de versão. Quem lê guarda a versão antes de começar e só aplica o resultado se
// a versão continua a mesma e não há nenhuma alteração em curso.
export function criarPedidosRealtimeGuard() {
  const estado = {
    alteracoesAbertas: 0,
    versao: 0,
    // Quem pediu para sincronizar quando a última alteração terminar.
    ouvintes: new Set(),
  };

  // Chama os ouvintes; um que falhe não impede os demais.
  const notificarOuvintes = () => {
    for (const chamar of Array.from(estado.ouvintes)) {
      try {
        chamar();
      } catch {
        // ignora: os outros ouvintes seguem
      }
    }
  };

  const executarMutacao = async (tarefa) => {
    estado.alteracoesAbertas += 1;
    estado.versao += 1; // leituras iniciadas antes deixam de valer
    try {
      return await tarefa();
    } finally {
      estado.alteracoesAbertas = Math.max(0, estado.alteracoesAbertas - 1);
      estado.versao += 1; // invalida também as leituras iniciadas durante a operação
      if (estado.alteracoesAbertas === 0) notificarOuvintes();
    }
  };

  // A leitura só vale se nada está em andamento e a versão é a da foto.
  const podeAplicarLeitura = (foto) => estado.alteracoesAbertas === 0 && foto != null && foto.versao === estado.versao;

  const registrarFlush = (rotina) => {
    estado.ouvintes.add(rotina);
    return () => {
      estado.ouvintes.delete(rotina);
    };
  };

  const snapshotLeitura = () => ({ versao: estado.versao });
  const emMutacao = () => estado.alteracoesAbertas > 0;

  return {
    executarMutacao,
    registrarFlush,
    emMutacao,
    snapshotLeitura,
    podeAplicarLeitura,
  };
}

export const pedidosRealtimeGuard = criarPedidosRealtimeGuard();

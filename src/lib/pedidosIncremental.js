// Leitura de pedidos só com o que mudou (egress do Supabase).
// Antes, cada releitura baixava o histórico inteiro. Agora: a lista completa vem na primeira leitura
// e de tempos em tempos (é o que tira da tela um pedido apagado); no intervalo, só os pedidos com
// `atualizado_em` recente, juntados à lista guardada.

export const COMPLETA_MS = 10 * 60 * 1000;
// Recuo sobre a última alteração vista: cobre gravação que terminou depois da leitura anterior.
export const FOLGA_MS = 60 * 1000;

const instante = (valor) => Date.parse(valor || "") || 0;
const maisNovo = (a, b) => (instante(b.atualizado_em) >= instante(a.atualizado_em) ? b : a);
const porCriacao = (a, b) => instante(b.criado_em) - instante(a.criado_em);

export function criarLeitorPedidos({ lerTudo, lerAlterados, identidade, agora = Date.now }) {
  let cache = new Map();
  let dono = null;
  let completaEm = null;
  let geracao = 0;

  const invalidar = () => {
    completaEm = null;
    geracao += 1;
  };

  async function completa() {
    const antes = geracao;
    const linhas = await lerTudo();
    const nova = new Map();
    for (const linha of linhas) {
      const guardada = cache.get(linha.id);
      nova.set(linha.id, guardada ? maisNovo(guardada, linha) : linha);
    }
    cache = nova;
    // Invalidada enquanto lia: a próxima leitura volta a ser completa.
    if (antes === geracao) completaEm = agora();
    return linhas.map((linha) => nova.get(linha.id));
  }

  async function ler() {
    const quem = await identidade();
    if (quem !== dono) {
      dono = quem;
      cache = new Map();
      invalidar();
    }
    let ultima = 0;
    for (const linha of cache.values()) ultima = Math.max(ultima, instante(linha.atualizado_em));
    if (completaEm === null || !ultima || agora() - completaEm >= COMPLETA_MS) return completa();

    let alteradas;
    try {
      alteradas = await lerAlterados(new Date(ultima - FOLGA_MS).toISOString());
    } catch {
      return completa();
    }
    // Trocou de usuário durante a leitura: não mistura as listas.
    if (quem !== dono) return ler();
    for (const linha of alteradas) {
      const guardada = cache.get(linha.id);
      cache.set(linha.id, guardada ? maisNovo(guardada, linha) : linha);
    }
    return [...cache.values()].sort(porCriacao);
  }

  return { ler, invalidar };
}

// Fila de impressão das comandas da cozinha, fora do App.
//
// O ref `syncImpressaoRef` (Set de ids de pedidos já enfileirados ou em envio neste
// aparelho) e o useEffect continuam no App; aqui só a lógica. `ctx` é remontado a cada
// render e lido NO MOMENTO DA CHAMADA.
//
// ctx = {
//   dbReady, lojaAtual, orders, products, categoriasDb, setoresCozinha, impressoras, impressoesCozinha,
//   filtraLoja(lista), syncImpressaoRef, setImpressoesCozinha,
//   montarFilasImpressaoPedido(pedido, contexto, origem),
//   servicos: { inserirImpressoesCozinha, atualizarImpressaoCozinha },
// }

const TRES_HORAS = 3 * 60 * 60 * 1000;
const MAX_POR_VEZ = 8;

const mesmoPedido = (job, pedido) => String(job.pedidoId) === String(pedido.id);

// Pedidos recentes, ainda abertos, sem fila e fora do Set `jaEnviados` (no máx. 8 por vez).
export function pedidosSemFila({ orders, impressoesCozinha, jaEnviados, agora = Date.now() }) {
  const limite = agora - TRES_HORAS;
  return orders.filter((o) => {
    if (!o?.id || o.paymentStatus === "paid" || o.status === "cancelled") return false;
    const criado = new Date(o.createdAtISO || 0).getTime();
    if (criado && criado < limite) return false;
    if (impressoesCozinha.some((j) => mesmoPedido(j, o))) return false;
    if (jaEnviados.has(o.id)) return false;
    return true;
  }).slice(0, MAX_POR_VEZ);
}

export function criarAcoesFilaImpressao(ctx) {
  /** Enfileira comandas de produção por setor (produto > categoria). */
  async function enfileirarImpressaoPedido(pedido, origem = "sistema") {
    if (!pedido?.id || !Array.isArray(pedido.items) || !pedido.items.length) return [];
    try {
      const { filas } = ctx.montarFilasImpressaoPedido(
        pedido,
        {
          products: ctx.products,
          categories: ctx.categoriasDb,
          setores: ctx.filtraLoja(ctx.setoresCozinha),
          impressoras: ctx.filtraLoja(ctx.impressoras),
          lojaId: ctx.lojaAtual,
        },
        origem,
      );
      if (!filas.length) return [];
      // Evita duplicar fila se o pedido já tiver jobs.
      if (ctx.impressoesCozinha.some((j) => mesmoPedido(j, pedido))) return [];
      // Marca antes do insert: a sincronização roda enquanto ele ainda está em voo.
      ctx.syncImpressaoRef.current.add(pedido.id);
      if (ctx.dbReady) {
        const salvos = await ctx.servicos.inserirImpressoesCozinha(filas);
        ctx.setImpressoesCozinha((cur) => [...salvos, ...cur.filter((x) => !salvos.some((s) => s.id === x.id))]);
        return salvos;
      }
      const locais = filas.map((f, i) => ({ ...f, id: `local-${Date.now()}-${i}` }));
      ctx.setImpressoesCozinha((cur) => [...locais, ...cur]);
      return locais;
    } catch (e) {
      // Falhou no envio direto: libera para a sincronização tentar de novo.
      if (origem !== "sincronizacao") ctx.syncImpressaoRef.current.delete(pedido.id);
      console.warn("Fila de impressão da cozinha:", e?.message || e);
      return [];
    }
  }

  async function atualizarStatusImpressao(id, patch) {
    // O horário é tirado dentro do atualizador, como no código antigo.
    ctx.setImpressoesCozinha((cur) => cur.map((j) => (j.id === id ? { ...j, ...patch, atualizadoEmISO: new Date().toISOString() } : j)));
    if (!ctx.dbReady) return;
    try { await ctx.servicos.atualizarImpressaoCozinha(id, patch); }
    catch (e) { console.warn("Atualizar impressão:", e?.message || e); }
  }

  // Rede de segurança (chamada pelo efeito do App): pedidos recentes sem fila,
  // ex.: vieram do cardápio antes da estação abrir.
  function sincronizarFila() {
    if (!ctx.dbReady) return;
    pedidosSemFila({
      orders: ctx.orders,
      impressoesCozinha: ctx.impressoesCozinha,
      jaEnviados: ctx.syncImpressaoRef.current,
    }).forEach((o) => {
      ctx.syncImpressaoRef.current.add(o.id);
      enfileirarImpressaoPedido(o, "sincronizacao");
    });
  }

  return { enfileirarImpressaoPedido, atualizarStatusImpressao, sincronizarFila };
}

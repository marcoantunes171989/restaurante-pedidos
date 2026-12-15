// Releituras periódicas com menos tráfego (egress do Supabase).
// O Realtime avisa as mudanças; a releitura é só a reserva para quando ele falha ou atrasa.

const escondida = (doc) => !!doc && doc.visibilityState === "hidden";

// Pedidos: aba visível relê a cada 10 s (3 s sem Realtime). Escondida continua, mais devagar,
// porque a cozinha minimizada ainda precisa receber pedido novo.
export function intervaloPedidos({ oculto, conectado }) {
  if (oculto) return conectado ? 30000 : 10000;
  return conectado ? 10000 : 3000;
}

// Chama `ler` de tempos em tempos, uma leitura por vez, e de novo assim que a aba volta a aparecer.
// `intervalo(oculto)` devolve os milissegundos; `pausaOculto` não lê nada enquanto a aba está escondida.
export function repetirLeitura(ler, intervalo, { imediato = false, pausaOculto = false, doc = globalThis.document } = {}) {
  let vivo = true;
  let timer = null;
  let lendo = false;
  const agendar = () => {
    clearTimeout(timer);
    if (vivo) timer = setTimeout(ciclo, intervalo(escondida(doc)));
  };
  async function ciclo() {
    if (!vivo || lendo) return;
    lendo = true;
    try {
      if (!(pausaOculto && escondida(doc))) await ler();
    } catch { /* a próxima releitura cobre */ }
    lendo = false;
    agendar();
  }
  const aoMudarVisibilidade = () => {
    if (!escondida(doc)) ciclo();
    else if (!lendo) agendar();
  };
  doc?.addEventListener("visibilitychange", aoMudarVisibilidade);
  if (imediato) ciclo();
  else agendar();
  return () => {
    vivo = false;
    clearTimeout(timer);
    doc?.removeEventListener("visibilitychange", aoMudarVisibilidade);
  };
}

// Códigos fiscais (NCM) usados pelos produtos da empresa: é o que a venda precisa para emitir nota.
export function chaveNcmDosProdutos(products, lojaId) {
  const ids = new Set();
  for (const p of products || []) {
    if (p?.ncmId != null && Number(p.lojaId) === Number(lojaId)) ids.add(Number(p.ncmId));
  }
  return [...ids].sort((a, b) => a - b).join(",");
}

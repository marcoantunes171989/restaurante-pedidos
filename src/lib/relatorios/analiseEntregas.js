/**
 * Entregas por entregador (tela Entregadores do admin).
 *
 * Funções puras sobre os pedidos já carregados no app (o despacho e a
 * confirmação com o código vêm das migrations 289 e 292). Nada é gravado:
 * só leitura, por isso não mexe no write fence de tab_pedidos.
 */
import { totalPedido } from "./analiseVendas.js";

const MIN = 60000;

const minutos = (de, ate) => {
  if (!de || !ate) return null;
  const m = (new Date(ate) - new Date(de)) / MIN;
  return Number.isFinite(m) && m >= 0 ? m : null;
};

const mediaDe = (lista) => {
  const ok = lista.filter((n) => n != null);
  return ok.length ? ok.reduce((s, n) => s + n, 0) / ok.length : null;
};

/** Pedido que já saiu para entrega (tem hora de saída). */
export function foiDespachado(o) {
  return !!o?.saiuEntregaEmISO && o?.status !== "cancelled";
}

/** Entrega confirmada pelo entregador com o código do cliente. */
export function foiConfirmada(o) {
  return !!o?.entregueClienteEmISO;
}

/**
 * Pedidos que estão com um entregador AGORA: saíram, não foram confirmados,
 * não foram cancelados nem marcados como entregues pelo caixa. Só as últimas
 * 24 horas (mesma janela do aplicativo do entregador), para pedido esquecido
 * de dias atrás não poluir a lista.
 */
export function entregasEmRota(orders, agora = new Date()) {
  const limite = agora.getTime() - 24 * 60 * MIN;
  return (orders || [])
    .filter((o) => foiDespachado(o) && !foiConfirmada(o) && o.status !== "delivered"
      && new Date(o.saiuEntregaEmISO).getTime() >= limite)
    .sort((a, b) => new Date(a.saiuEntregaEmISO) - new Date(b.saiuEntregaEmISO));
}

/** Entregas despachadas dentro do intervalo [início, fim] (pela hora de saída). */
export function entregasNoIntervalo(orders, intervalo) {
  if (!intervalo) return [];
  const [a, b] = intervalo;
  return (orders || []).filter((o) => {
    if (!foiDespachado(o)) return false;
    const d = new Date(o.saiuEntregaEmISO);
    return d >= a && d <= b;
  });
}

/** Tempos de uma entrega, em minutos (null quando ainda não há o dado). */
export function temposDaEntrega(o, agora = new Date()) {
  return {
    saida: minutos(o.createdAtISO, o.saiuEntregaEmISO),
    rota: minutos(o.saiuEntregaEmISO, o.entregueClienteEmISO),
    total: minutos(o.createdAtISO, o.entregueClienteEmISO),
    emRotaHa: foiConfirmada(o) ? null : minutos(o.saiuEntregaEmISO, agora.toISOString()),
  };
}

/** Totais de um conjunto de entregas. Rota e total médios só das confirmadas (igual à migration 295). */
export function resumoEntregas(lista = []) {
  const confirmadas = lista.filter(foiConfirmada);
  return {
    entregas: lista.length,
    confirmadas: confirmadas.length,
    semConfirmar: lista.length - confirmadas.length,
    mediaSaidaMin: mediaDe(lista.map((o) => minutos(o.createdAtISO, o.saiuEntregaEmISO))),
    mediaRotaMin: mediaDe(confirmadas.map((o) => minutos(o.saiuEntregaEmISO, o.entregueClienteEmISO))),
    mediaTotalMin: mediaDe(confirmadas.map((o) => minutos(o.createdAtISO, o.entregueClienteEmISO))),
    valor: lista.reduce((s, o) => s + valorDaEntrega(o), 0),
    taxas: lista.reduce((s, o) => s + taxaDeEntrega(o), 0),
  };
}

/** Taxa de entrega do pedido: a gravada no pagamento; senão a guardada no pedido (migration 291). */
export function taxaDeEntrega(o) {
  if (o?.cobrado && o.cobrado.entrega != null) return Number(o.cobrado.entrega) || 0;
  return Number(o?.taxaEntrega) || 0;
}

/** Valor da entrega para o cliente: o total cobrado (já com a taxa) ou itens + taxa de entrega. */
export function valorDaEntrega(o) {
  if (o?.cobrado) return Number(o.cobrado.total) || 0;
  return totalPedido(o) + (Number(o?.taxaEntrega) || 0);
}

/** Chave estável do entregador: o id quando existe; senão o nome gravado no pedido. */
export function chaveEntregador(o) {
  if (o?.entregadorId != null) return `id:${o.entregadorId}`;
  return `nome:${String(o?.entregadorNome || "Sem nome").trim().toLowerCase()}`;
}

/** Agrupa as entregas por entregador, com o resumo de cada um. Mais entregas primeiro. */
export function entregasPorEntregador(lista = []) {
  const grupos = new Map();
  for (const o of lista) {
    const chave = chaveEntregador(o);
    if (!grupos.has(chave)) grupos.set(chave, { chave, entregadorId: o.entregadorId ?? null, nome: o.entregadorNome || "Sem nome", entregas: [] });
    grupos.get(chave).entregas.push(o);
  }
  return [...grupos.values()]
    .map((g) => ({
      ...g,
      entregas: [...g.entregas].sort((x, y) => new Date(y.saiuEntregaEmISO) - new Date(x.saiuEntregaEmISO)),
      resumo: resumoEntregas(g.entregas),
    }))
    .sort((x, y) => y.resumo.entregas - x.resumo.entregas || x.nome.localeCompare(y.nome, "pt-BR"));
}

/** Produtos somados de várias entregas (nome → quantidade e valor), mais pedidos primeiro. */
export function produtosAgrupados(lista = []) {
  const mapa = new Map();
  for (const o of lista) {
    for (const it of o.items || []) {
      const nome = String(it.name || "Item").trim();
      const atual = mapa.get(nome) || { nome, quantidade: 0, valor: 0 };
      const qtd = Number(it.quantity) || 0;
      atual.quantidade += qtd;
      atual.valor += qtd * (Number(it.price) || 0);
      mapa.set(nome, atual);
    }
  }
  return [...mapa.values()].sort((a, b) => b.quantidade - a.quantidade || a.nome.localeCompare(b.nome, "pt-BR"));
}

// ── Gráficos por entregador ───────────────────────────────────
const DIA_MS = 864e5;
const inicioDia = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const chaveDiaLocal = (d) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };

/**
 * Entregas por dia no intervalo (pela hora de saída), com o mesmo dia do
 * período anterior em `anterior` (para a linha tracejada). Formato do GraficoTendencia.
 */
export function serieEntregasPorDia(lista = [], intervalo, anteriores = null) {
  if (!intervalo) return [];
  const [a, b] = intervalo;
  const ini = inicioDia(lista.length && a.getTime() === 0 ? Math.min(...lista.map((o) => new Date(o.saiuEntregaEmISO))) : a);
  const fim = inicioDia(b);
  const dias = Math.max(1, Math.round((fim - ini) / DIA_MS) + 1);
  if (dias > 120) return []; // "Tudo" muito longo: o gráfico diário perde o sentido
  const conta = new Map();
  for (const o of lista) { const k = chaveDiaLocal(o.saiuEntregaEmISO); conta.set(k, (conta.get(k) || 0) + 1); }
  const contaAnt = new Map();
  for (const o of anteriores || []) {
    const desloc = Math.round((inicioDia(o.saiuEntregaEmISO) - (ini - dias * DIA_MS)) / DIA_MS);
    contaAnt.set(desloc, (contaAnt.get(desloc) || 0) + 1);
  }
  return Array.from({ length: dias }, (_, i) => {
    const d = new Date(ini.getTime() + i * DIA_MS);
    const k = chaveDiaLocal(d);
    const valor = conta.get(k) || 0;
    return { chave: k, rotulo: d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }), valor, qtd: valor, anterior: anteriores ? (contaAnt.get(i) || 0) : undefined };
  });
}

/** Faixas do tempo de rota (saída → entrega), só confirmadas. Formato do GraficoColunas. */
export const FAIXAS_ROTA = Object.freeze([[0, 15, "até 15"], [15, 30, "15–30"], [30, 45, "30–45"], [45, 60, "45–60"], [60, Infinity, "60+"]]);
export function distribuicaoRota(lista = []) {
  const valores = lista.filter(foiConfirmada).map((o) => minutos(o.saiuEntregaEmISO, o.entregueClienteEmISO)).filter((m) => m != null);
  return FAIXAS_ROTA.map(([de, ate, rotulo]) => ({ rotulo: `${rotulo} min`, valor: valores.filter((m) => m >= de && m < ate).length }));
}

/** % de entregas confirmadas dentro do prazo (pedido → entrega ≤ limite), por entregador. */
export function pontualidade(lista = [], limiteMin = 45) {
  const conf = lista.filter(foiConfirmada);
  if (!conf.length) return null;
  const noPrazo = conf.filter((o) => (minutos(o.createdAtISO, o.entregueClienteEmISO) ?? Infinity) <= limiteMin).length;
  return { noPrazo, total: conf.length, pct: (noPrazo / conf.length) * 100 };
}

/** Pedidos no formato que o mapaCalor da Visão geral espera, contando 1 por entrega (hora da saída). */
export function entregasParaMapaCalor(lista = []) {
  return lista.map((o) => ({ createdAtISO: o.saiuEntregaEmISO, cobrado: { total: 1, taxa: 0 } }));
}

/** Itens de um pedido para a lista de produtos da entrega (com a observação de cada item). */
export function itensDoPedido(o) {
  return (o?.items || []).map((it) => {
    const qtd = Number(it.quantity) || 0;
    const extras = [
      it.removedIngredients?.length ? `Sem: ${it.removedIngredients.join(", ")}` : "",
      it.extraIngredients?.length ? `Com: ${it.extraIngredients.join(", ")}` : "",
      it.observation || "",
    ].filter(Boolean).join(" · ");
    return { nome: it.name || "Item", quantidade: qtd, valor: qtd * (Number(it.price) || 0), obs: extras };
  });
}

export const hora = (iso) => (iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "—");
export const numeroDoPedido = (o) => o?.numero || String(o?.id || "").replace(/\D/g, "").slice(-4) || "—";

/** Quantidade em texto curto: 1 → "1", 0,5 kg → "0,5". */
export function formatarQuantidade(q) {
  return Number(q || 0).toLocaleString("pt-BR", { maximumFractionDigits: 3 });
}

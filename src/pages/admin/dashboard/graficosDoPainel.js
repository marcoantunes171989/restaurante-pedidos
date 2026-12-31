// Os gráficos de barras do Dashboard, todos no mesmo formato: cada ponto tem o valor de agora e o do período anterior.
// Funções puras. `anterior` null = não há com o que comparar (a barra fica sem o traço).
import { chaveDia, totalPedido, variacaoPct, vendasPorHoraDoDia } from "../../../lib/relatorios/analiseVendas.js";
import { inteiro } from "./formatos.js";

const DIAS = [["seg", "Segunda", 1], ["ter", "Terça", 2], ["qua", "Quarta", 3], ["qui", "Quinta", 4], ["sex", "Sexta", 5], ["sáb", "Sábado", 6], ["dom", "Domingo", 0]];
const DIAS_PARA_MEDIR_A_SEMANA = 14; // com menos, a média de cada dia da semana seria a de um dia só
const PRODUTOS_NO_GRAFICO = 5;

const maisDias = (d, n) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() + n); return x; };
const somar = (pedidos) => pedidos.reduce((s, o) => s + totalPedido(o), 0);
const quando = (o) => new Date(o.createdAtISO);
const temVenda = (pontos) => pontos.some((p) => p.valor > 0);

/**
 * Evolução por hora, dia ou mês. O ponto em andamento (hoje, ou a hora atual) é comparado só até esta mesma hora:
 * contra o dia inteiro, apareceria uma queda que não houve.
 */
function evolucao({ serie, chaves, granularidade, emAndamento, agora, pagosAntes, janelaAnterior }) {
  const porHora = granularidade === "hora";
  const atual = porHora ? String(agora.getHours()) : chaveDia(agora);
  const ateAgora = () => somar((pagosAntes || []).filter((o) => (porHora ? quando(o).getHours() === agora.getHours() : chaveDia(o.createdAtISO) === chaveDia(janelaAnterior[1]))));
  const pontos = serie.map((p, i) => ({
    id: chaves[i], rotulo: p.rotulo, nome: p.dica, valor: p.valor,
    anterior: p.anterior != null && emAndamento && chaves[i] === atual ? ateAgora() : p.anterior ?? null,
  }));
  const nomes = { hora: ["Vendas por hora", "horário de pico"], dia: ["Vendas por dia", "melhor dia"], mes: ["Vendas por mês", "melhor mês"] }[granularidade];
  return { id: "evolucao", titulo: nomes[0], melhor: nomes[1], pontos };
}

/** Quanto entra em cada horário, em média por dia do período. */
function porHorario({ pagos, pagosAntes, dias }) {
  const mapa = (lista) => new Map(vendasPorHoraDoDia(lista).map((h) => [h.rotulo, h.valor / dias]));
  const agora = mapa(pagos);
  const antes = pagosAntes && mapa(pagosAntes);
  const ordem = (rotulo) => (Number.parseInt(rotulo, 10) + 18) % 24; // o turno começa às 6h
  const horas = [...new Set([...agora.keys(), ...(antes ? antes.keys() : [])])].sort((a, b) => ordem(a) - ordem(b));
  return {
    id: "horario", titulo: "Vendas por horário", melhor: "horário de pico", sufixo: " por dia",
    pontos: horas.map((h) => ({ id: h, rotulo: h, nome: h, valor: agora.get(h) || 0, anterior: antes ? antes.get(h) || 0 : null })),
  };
}

/** Média de cada dia da semana, só com dias já fechados: o dia de hoje pela metade puxaria a média dele para baixo. */
function porDiaDaSemana({ pagos, pagosAntes, janela, janelaAnterior, dias, emAndamento }) {
  const fechados = emAndamento ? dias - 1 : dias;
  if (fechados < DIAS_PARA_MEDIR_A_SEMANA) return null;
  const medias = (lista, inicio) => {
    const vezes = Array(7).fill(0);
    const total = Array(7).fill(0);
    const contados = new Set();
    for (let i = 0; i < fechados; i += 1) { const d = maisDias(inicio, i); vezes[d.getDay()] += 1; contados.add(chaveDia(d)); }
    lista.forEach((o) => { if (contados.has(chaveDia(o.createdAtISO))) total[quando(o).getDay()] += totalPedido(o); });
    return total.map((t, i) => t / vezes[i]);
  };
  const agora = medias(pagos, janela[0]);
  const antes = pagosAntes && medias(pagosAntes, janelaAnterior[0]);
  return {
    id: "semana", titulo: "Média por dia da semana", melhor: "o mais forte",
    pontos: DIAS.map(([rotulo, nome, i]) => ({ id: rotulo, rotulo, nome, valor: agora[i], anterior: antes ? antes[i] : null })),
  };
}

function maisVendidos(produtos) {
  return {
    id: "produtos", titulo: "Mais vendidos",
    pontos: (produtos || []).slice(0, PRODUTOS_NO_GRAFICO).map((p) => ({
      id: p.rotulo, rotulo: p.rotulo, nome: p.rotulo, valor: p.valor, anterior: p.anterior,
      extra: p.margemPct != null ? `margem ${inteiro(p.margemPct)}%` : null,
    })),
  };
}

function porOndeVendeu(canais, faturamento) {
  return {
    id: "canais", titulo: "Por onde você vendeu",
    pontos: (canais || []).filter((c) => c.valor > 0 || c.anterior > 0).sort((a, b) => b.valor - a.valor).map((c) => ({
      id: c.rotulo, rotulo: c.rotulo, nome: c.rotulo, valor: c.valor, anterior: c.anterior,
      extra: faturamento > 0 ? `${inteiro((c.valor / faturamento) * 100)}% do total` : null,
    })),
  };
}

/** Na ordem da tela. Em um dia só, a evolução já é por hora: os gráficos de horário e de semana não aparecem. */
export function graficosDoPainel(dados) {
  const umDia = dados.granularidade === "hora";
  return [
    evolucao(dados),
    umDia ? null : porHorario(dados),
    umDia ? null : porDiaDaSemana(dados),
    maisVendidos(dados.produtos),
    porOndeVendeu(dados.canais, dados.faturamento),
  ].filter(Boolean).map((g) => ({ ...g, pontos: temVenda(g.pontos) ? g.pontos.map((p) => ({ ...p, variacao: variacaoPct(p.valor, p.anterior) })) : [] }));
}

/** Onde o destaque começa: a maior barra. */
export const maiorPonto = (pontos) => pontos.reduce((m, p, i) => ((p.valor ?? 0) > (pontos[m]?.valor ?? 0) ? i : m), 0);

// Os gráficos do Dashboard. Funções puras: cada ponto tem o valor, o nome por extenso e o rótulo do eixo.
import { chaveDia, totalPedido, vendasPorHoraDoDia } from "../../../lib/relatorios/analiseVendas.js";

const DIAS = [["Seg", "segunda", 1], ["Ter", "terça", 2], ["Qua", "quarta", 3], ["Qui", "quinta", 4], ["Sex", "sexta", 5], ["Sáb", "sábado", 6], ["Dom", "domingo", 0]];
const DIAS_PARA_MEDIR_A_SEMANA = 14; // com menos, o valor de cada dia da semana seria o de um dia só
const PRODUTOS_NA_LISTA = 5;

const maisDias = (d, n) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() + n); return x; };
const comVenda = (pontos) => (pontos.some((p) => p.valor > 0) ? pontos : []);

/** Vendas por hora, dia ou mês. A hora que ainda não chegou não entra. */
function evolucao({ serie, chaves, granularidade }) {
  const [titulo, melhor] = { hora: ["Vendas por hora", "Melhor horário"], dia: ["Vendas por dia", "Melhor dia"], mes: ["Vendas por mês", "Melhor mês"] }[granularidade];
  const pontos = serie.map((p, i) => ({ id: chaves[i], rotulo: granularidade === "hora" ? p.rotulo.replace(/h$/, "") : p.rotulo, nome: p.dica, valor: p.valor }));
  return { id: "evolucao", titulo, melhor, pontos: pontos.filter((p) => p.valor != null) };
}

/** Quanto entrou em cada horário, somando o período. */
function porHorario({ pagos }) {
  return {
    id: "horario", titulo: "Horários", melhor: "o horário mais forte",
    pontos: vendasPorHoraDoDia(pagos).map((h) => {
      const hora = Number.parseInt(h.rotulo, 10);
      return { id: h.rotulo, rotulo: String(hora).padStart(2, "0"), nome: `das ${hora}h às ${(hora + 1) % 24}h`, valor: h.valor };
    }),
  };
}

/**
 * Quanto a loja vende em cada segunda, terça… (média): somar daria vantagem ao dia que aparece mais vezes no período.
 * Só dias já fechados: o dia de hoje pela metade puxaria o valor dele para baixo.
 */
export function porDiaDaSemana({ pagos, janela, dias, emAndamento }) {
  const fechados = emAndamento ? dias - 1 : dias;
  if (fechados < DIAS_PARA_MEDIR_A_SEMANA) return null;
  const vezes = Array(7).fill(0);
  const total = Array(7).fill(0);
  const contados = new Set();
  for (let i = 0; i < fechados; i += 1) { const d = maisDias(janela[0], i); vezes[d.getDay()] += 1; contados.add(chaveDia(d)); }
  pagos.forEach((o) => { if (contados.has(chaveDia(o.createdAtISO))) total[new Date(o.createdAtISO).getDay()] += totalPedido(o); });
  return {
    id: "semana", titulo: "Dias da semana", melhor: "o dia mais forte",
    pontos: DIAS.map(([rotulo, nome, i]) => ({ id: rotulo, rotulo, nome: `por ${nome}`, valor: total[i] / vezes[i] })),
  };
}

/** Em um dia só, a evolução já é por hora: os quadros de horário e de semana não aparecem. */
export function graficosDoPainel(dados) {
  const umDia = dados.granularidade === "hora";
  const barras = (g) => g && { ...g, pontos: comVenda(g.pontos) };
  return { evolucao: barras(evolucao(dados)), ritmo: umDia ? [] : [porHorario(dados), porDiaDaSemana(dados)].filter(Boolean).map(barras) };
}

/** As listas com barra deitada, do maior para o menor. */
export function listasDoPainel({ produtos, canais }) {
  const itens = (lista) => (lista || []).filter((x) => x.valor > 0).sort((a, b) => b.valor - a.valor).map((x) => ({ nome: x.rotulo, valor: x.valor }));
  return [
    { id: "produtos", titulo: "Mais vendidos", itens: itens(produtos).slice(0, PRODUTOS_NA_LISTA) },
    { id: "canais", titulo: "Por onde você vendeu", itens: itens(canais) },
  ];
}

/** Onde o destaque começa: a maior barra. */
export const maiorPonto = (pontos) => pontos.reduce((m, p, i) => (p.valor > pontos[m].valor ? i : m), 0);

// "Ideias para vender mais": o que os últimos 30 dias mostram sem ninguém perguntar. Só entra o que os dados confirmam.
import { ehPago, rankingProdutos } from "../../../lib/relatorios/analiseVendas.js";
import { porDiaDaSemana } from "../dashboard/graficosDoPainel.js";
import { inteiro, pct, reais } from "../../../components/painel/valores.js";
import { montarContexto, novaMensagem } from "./contexto.js";
import { MARGEM_BAIXA, PERGUNTAS, responder } from "./motor.js";

const DIAS = 30;
const QUEDA_MINIMA = 25; // % abaixo dos outros dias para o dia fraco virar ideia
const MAIS_VENDIDOS = 10;
const IDEIAS_A_VISTA = 3;

/** O dia que vende bem menos que os outros. Dia sem nenhuma venda é dia fechado. */
function diaFraco({ pagos, janela, temHistorico }) {
  if (!temHistorico) return null;
  const semana = porDiaDaSemana({ pagos, janela: janela.map((d) => new Date(d)), dias: DIAS, emAndamento: true });
  const abertos = semana?.pontos.filter((p) => p.valor > 0) || [];
  if (abertos.length < 4) return null;
  const fraco = abertos.reduce((m, p) => (p.valor < m.valor ? p : m));
  const outros = abertos.filter((p) => p !== fraco);
  const media = outros.reduce((s, p) => s + p.valor, 0) / outros.length;
  const queda = (1 - fraco.valor / media) * 100;
  if (queda < QUEDA_MINIMA) return null;
  const dia = fraco.nome.replace("por ", "");
  return {
    id: "dia", titulo: `${dia[0].toUpperCase()}${dia.slice(1)} vende ${inteiro(queda)}% menos que os outros dias`,
    detalhe: `${reais(fraco.valor)} por ${dia}, ${reais(media)} nos outros`,
    semana: semana.pontos.map((p) => ({ ...p, fraco: p === fraco })),
    acao: "Criar promoção", destinos: ["promocoes", "cupons"],
  };
}

function clientesSumidos(ctx) {
  const { pessoas, titulo } = responder("clientes", ctx);
  if (!pessoas) return null;
  return {
    id: "clientes", titulo, detalhe: `Já gastaram ${reais(pessoas.reduce((s, c) => s + c.gasto, 0))} na sua loja`,
    nomes: pessoas.slice(0, 3).map((c) => ({ nome: c.nome, extra: `${inteiro(c.dias)} dias` })),
    acao: "Preparar mensagem", pergunta: PERGUNTAS.clientes,
  };
}

/** Entre os mais vendidos, o de maior venda que deixa pouco. */
function poucoLucro({ pagos }, produtos) {
  const p = rankingProdutos(pagos, produtos).slice(0, MAIS_VENDIDOS).find((x) => x.margemPct != null && x.margemPct < MARGEM_BAIXA);
  if (!p || !p.qtd) return null;
  const sobra = p.margem / p.qtd;
  return {
    id: "margem", titulo: `${p.nome} ${sobra < 0 ? "dá prejuízo" : "dá pouco lucro"}`,
    detalhe: sobra < 0 ? `Vendido a ${reais(p.precoMedio)}, custa ${reais(p.precoMedio - sobra)}` : `De cada ${reais(p.precoMedio)}, sobram ${reais(sobra)}`,
    margem: { custo: reais(p.precoMedio - sobra), sobra: p.margemPct, texto: sobra < 0 ? `Falta ${pct(-p.margemPct)}` : `Sobra ${pct(p.margemPct)}` },
    acao: "Rever preço", destinos: ["products"],
  };
}

function semSaida(ctx) {
  const { linhas, titulo } = responder("parados", ctx);
  if (!linhas || !ctx.pedidos.some(ehPago)) return null;
  return { id: "parados", titulo, detalhe: `Nenhuma unidade em ${DIAS} dias`, nomes: linhas.slice(0, 3).map((l) => ({ nome: l.nome, extra: l.valor })), acao: "Ver produtos", pergunta: PERGUNTAS.parados };
}

export function montarIdeias({ orders, products, agora = new Date() }) {
  const ctx = montarContexto({ orders, products, agora, mensagem: novaMensagem("", String(DIAS), agora) });
  const inicio = new Date(agora);
  inicio.setHours(0, 0, 0, 0);
  inicio.setDate(inicio.getDate() - DIAS + 1);
  const dados = {
    pagos: ctx.pedidos.filter((o) => ehPago(o) && o.createdAtISO), janela: [inicio, agora],
    temHistorico: orders.some((o) => o.createdAtISO && new Date(o.createdAtISO) <= inicio),
  };
  return [diaFraco(dados), clientesSumidos(ctx), poucoLucro(dados, products), semSaida(ctx)].filter(Boolean).slice(0, IDEIAS_A_VISTA);
}

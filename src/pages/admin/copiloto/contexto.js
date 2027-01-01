// O recorte da loja que o motor usa para responder, e as datas de cada pergunta.
import { chaveDia, intervaloPeriodo, pedidosNoIntervalo } from "../../../lib/relatorios/analiseVendas.js";
import { textoDoIntervalo } from "../../../lib/relatorios/comparativoVendas.js";
import { PERIODOS } from "../../../lib/periodos.js";
import { baseDeComparacao } from "../dashboard/dadosDoDashboard.js";
import { normalizar } from "./motor.js";

/** Os períodos da caixa de pergunta: todos, menos "Datas". */
export const PERIODOS_DO_COPILOTO = PERIODOS.filter((p) => p.id !== "periodo");

const SEMANA = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];

/** "Quanto vendi ontem?", "no sábado", "nos últimos 7 dias": o período escrito na pergunta. null = usar o escolhido na tela. */
export function periodoDaPergunta(texto, agora = new Date()) {
  const t = normalizar(texto);
  if (/\bhoje\b/.test(t)) return { periodo: "hoje" };
  if (/\bontem\b/.test(t)) return { periodo: "ontem" };
  const dias = /\b(7|15|30) dias\b/.exec(t);
  if (dias) return { periodo: dias[1] };
  if (/\b(este|neste|esse|nesse) mes\b/.test(t)) return { periodo: "mes" };
  const dia = /\b(?:no|na|neste|nesta|esse|essa|ultimo|ultima) (domingo|segunda|terca|quarta|quinta|sexta|sabado)\b/.exec(t);
  if (!dia) return null;
  const quando = new Date(agora);
  quando.setDate(quando.getDate() - ((agora.getDay() - SEMANA.indexOf(dia[1]) + 7) % 7 || 7));
  return { periodo: "periodo", ini: chaveDia(quando), fim: chaveDia(quando) };
}

/** A pergunta com as datas em que foi feita. */
export function novaMensagem(pergunta, periodoDaTela, agora = new Date()) {
  const { periodo, ini, fim } = periodoDaPergunta(pergunta, agora) || { periodo: periodoDaTela };
  const [de, ate] = intervaloPeriodo(periodo, ini, fim, agora);
  return { pergunta, periodo, de: chaveDia(de), ate: chaveDia(ate), em: agora.toISOString() };
}

/** Conversa de outro dia responde sobre as mesmas datas de antes: "ontem" não pode virar outro dia. */
function periodoDaMensagem({ periodo, de, ate, em }, agora) {
  const doMesmoDia = chaveDia(em) === chaveDia(agora);
  return doMesmoDia && periodo !== "periodo" ? { periodo } : { periodo: "periodo", ini: de, fim: ate };
}

export function montarContexto({ orders = [], products = [], pesquisas = [], mensagem, agora = new Date() }) {
  const { periodo, ini, fim } = periodoDaMensagem(mensagem, agora);
  const janela = intervaloPeriodo(periodo, ini, fim, agora);
  const base = baseDeComparacao({ orders, periodo, ini, fim, agora });
  const datas = textoDoIntervalo(janela);
  return {
    agora, datas,
    quando: chaveDia(janela[0]) === chaveDia(janela[1]) ? `em ${datas}` : `de ${datas}`,
    datasDeAntes: base.janela ? textoDoIntervalo(base.janela) : "",
    semComparacao: base.semHistorico ? "Ainda não há histórico completo para comparar." : "Não há vendas no período anterior para comparar.",
    historico: orders, produtos: products,
    pedidos: pedidosNoIntervalo(orders, janela), anteriores: base.pedidos,
    pesquisas: pesquisas.filter((q) => { const d = new Date(q.criadoEmISO); return d >= janela[0] && d <= janela[1]; }),
  };
}

// Cálculos da Análise Gerencial: o período escolhido contra o anterior. Funções puras.
import { clientesNoPeriodo } from "../../../lib/dashboard/analiseDashboard.js";
import { chaveDia, intervaloPeriodo, pedidosNoIntervalo, porCanal, porFormaPagamento, rankingProdutos, resumoVendas, serieTemporal, totalPedido } from "../../../lib/relatorios/analiseVendas.js";
import { altasEQuedas, comparar, compararGrupos, textoDoIntervalo } from "../../../lib/relatorios/comparativoVendas.js";
import { porTurno } from "../../../lib/turnosDoDia.js";
import { baseDeComparacao, janelaDoPeriodo, resultadoAnterior, resultadoDoPeriodo } from "../dashboard/dadosDoDashboard.js";
import { inteiro, quantidade, reais } from "../../../components/painel/valores.js";

const SEMANA = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const DIAS_DO_BLOCO = 7;
const FRASES_A_VISTA = 5;
const FORMAS_A_VISTA = 6;

/** Compara o que a tela mostra: 2,52 contra 2,50 é "Igual", não "0,8% a mais". */
const umaCasa = (v) => (v == null ? null : Math.round(v * 10) / 10);
const somarDias = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

/** Soma dos pedidos por chave, com a mesma conta do faturamento. */
function somarPor(pagos, chaveDe) {
  const mapa = new Map();
  pagos.forEach((o) => { const k = chaveDe(new Date(o.createdAtISO)); mapa.set(k, (mapa.get(k) || 0) + totalPedido(o)); });
  return mapa;
}

const somaDe = (lista, campo) => lista.reduce((t, x) => t + x[campo], 0);

/** Um dia só: cada hora contra a mesma hora. As horas que ainda não chegaram saem do fim. */
function porHora(pontos, antes) {
  const ant = somarPor(antes, (d) => String(d.getHours()));
  const lista = pontos.map(({ chave: h, valor }) => ({ id: h, rotulo: h.padStart(2, "0"), nome: `das ${h}h às ${(Number(h) + 1) % 24}h`, quem: `O horário das ${h}h`, valor, antes: ant.get(h) || 0 }));
  while (lista.length && !lista.at(-1).valor && !lista.at(-1).antes) lista.pop();
  return lista;
}

/** Até sete dias: cada dia contra o da semana anterior (em 7 dias, sexta com sexta). */
function porDia(pontos, antes, inicioDeAntes) {
  const ant = somarPor(antes, chaveDia);
  const justo = pontos.length === DIAS_DO_BLOCO; // com outra quantidade, o dia da semana não é o mesmo nos dois períodos
  return pontos.map((p, i) => {
    const dia = SEMANA[new Date(`${p.chave}T12:00:00`).getDay()];
    return { id: p.chave, rotulo: dia.slice(0, 3), rotuloLongo: dia, nome: `${dia.toLowerCase()}, ${p.rotulo}`, quem: justo ? `${dia} foi o dia` : null, valor: p.valor, antes: inicioDeAntes ? ant.get(chaveDia(somarDias(inicioDeAntes, i))) || 0 : 0 };
  });
}

/**
 * Mais de sete dias: em semanas, de trás para a frente. Dia a dia compararia sábado com quinta; em sete dias, cada bloco tem
 * todos os dias da semana. O que sobra no começo vira um bloco menor, que não entra nas frases.
 */
function porSemana(dias) {
  const blocos = [];
  for (let fim = dias.length; fim > 0; fim -= DIAS_DO_BLOCO) blocos.unshift(dias.slice(Math.max(0, fim - DIAS_DO_BLOCO), fim));
  return blocos.map((b) => {
    const [de, ate] = [b[0], b.at(-1)].map((d) => `${d.id.slice(8)}/${d.id.slice(5, 7)}`);
    return { id: b[0].id, rotulo: de, nome: de === ate ? `em ${de}` : `de ${de} a ${ate}`, quem: b.length === DIAS_DO_BLOCO ? `A semana de ${de}` : null, valor: somaDe(b, "valor"), antes: somaDe(b, "antes") };
  });
}

/**
 * As barras da tela. O valor de antes sai dos mesmos pedidos da comparação (cortados na hora de agora), para as barras
 * somarem exatamente os dois totais. Acima de 62 dias vai por mês, sem barra de antes.
 */
function evolucao({ orders, periodo, ini, fim, agora, antes, janelaAnterior }) {
  const { granularidade, pontos } = serieTemporal({ orders, periodo, ini, fim, agora });
  if (granularidade === "mes") return { compara: false, pontos: pontos.map((p) => ({ id: p.chave, rotulo: p.rotulo, nome: p.rotulo, valor: p.valor })) };
  const pagosAntes = antes?.pagos || [];
  if (granularidade === "hora") return { compara: !!antes, pontos: porHora(pontos, pagosAntes) };
  const dias = porDia(pontos, pagosAntes, janelaAnterior?.[0]);
  return { compara: !!antes, pontos: dias.length > DIAS_DO_BLOCO ? porSemana(dias) : dias };
}

/** De onde veio a diferença: o que é de quantidade de pedidos e o que é do valor de cada um. As duas partes somam a diferença. */
function causas(atual, antes) {
  if (!atual.qtdPagos || !antes?.qtdPagos) return null;
  const pedidos = atual.qtdPagos - antes.qtdPagos;
  const valor = atual.ticket - antes.ticket;
  return { pedidos, porPedidos: pedidos * antes.ticket, valor, porValor: atual.qtdPagos * valor };
}

const valeCitar = (x) => x && Math.abs(x.diferenca) >= 0.01;

/** O que a comparação diz, em frases: primeiro o que melhorou, depois o que pede atenção. */
function frases({ evolucao: e, canais, produtos, cancelados }) {
  const lista = [];
  const comparaveis = e.compara ? e.pontos.filter((p) => p.quem).map((p) => ({ ...p, diferenca: p.valor - p.antes })).sort((a, b) => b.diferenca - a.diferenca) : [];
  const [melhor, pior] = comparaveis.length > 1 ? [comparaveis[0], comparaveis.at(-1)] : [];
  const foi = (p, verbo) => `${p.quem}${p.quem.endsWith("dia") ? "" : ` foi ${p.quem.startsWith("A ") ? "a" : "o"}`} que mais ${verbo}`;
  const passou = (x) => `Passou de ${reais(x.anterior)} para ${reais(x.atual)}`;

  if (valeCitar(melhor) && melhor.diferenca > 0) lista.push({ bom: true, texto: foi(melhor, "cresceu"), detalhe: `${reais(melhor.diferenca)} a mais que antes` });
  const [canal, canalPior] = [canais[0], canais.at(-1)];
  if (valeCitar(canal) && canal.diferenca > 0) lista.push({ bom: true, texto: `${canal.rotulo} vendeu mais`, detalhe: passou(canal) });
  const [agora, antes] = cancelados;
  if (agora !== antes) lista.push({ bom: agora < antes, texto: agora < antes ? "Menos cancelamentos" : "Mais cancelamentos", detalhe: `Antes ${inteiro(antes)}, agora ${inteiro(agora)}`, ...(agora > antes && { acao: "Ver pedidos", destinos: ["relatorios:cupom"] }) });
  const queda = produtos.quedas[0];
  if (valeCitar(queda)) lista.push({ texto: `${queda.rotulo} vendeu menos`, detalhe: `${reais(-queda.diferenca)} a menos no período`, acao: "Ver produtos", destinos: ["products"] });
  if (valeCitar(canalPior) && canalPior.diferenca < 0) lista.push({ texto: `${canalPior.rotulo} vendeu menos`, detalhe: passou(canalPior), acao: "Ver canais", destinos: ["relatorios:canais"] });
  if (valeCitar(pior) && pior.diferenca < 0) lista.push({ texto: foi(pior, "caiu"), detalhe: `${reais(-pior.diferenca)} a menos que antes`, acao: "Ver vendas", destinos: ["relatorios:vendas"] });
  return [...lista.filter((f) => f.bom), ...lista.filter((f) => !f.bom)].slice(0, FRASES_A_VISTA);
}

/** Na ordem do dia, e não do maior para o menor; turno sem venda nos dois períodos sai. */
function turnosComparados(agora, antes, turnos) {
  const [a, b] = [porTurno(agora, turnos), porTurno(antes, turnos)];
  return (a.length >= b.length ? a : b)
    .map((t, i) => ({ rotulo: t.rotulo, ...comparar(a[i]?.valor || 0, b[i]?.valor || 0) }))
    .filter((l) => l.atual || l.anterior);
}

/**
 * @param lancamentos do financeiro; null = ainda não chegaram ou não carregaram ("Sobrou" fica "—")
 * @param comFinanceiro loja sem o módulo não vê "Sobrou"
 */
export function montarAnalise({ orders = [], products = [], periodo, ini, fim, turnos, lancamentos = null, comFinanceiro = true, agora = new Date() }) {
  const janela = intervaloPeriodo(periodo, ini, fim, agora);
  const base = baseDeComparacao({ orders, periodo, ini, fim, agora });
  const pedidos = periodo === "tudo" ? orders : pedidosNoIntervalo(orders, janela);
  const atual = resumoVendas(pedidos, products);
  const antes = base.pedidos.length ? resumoVendas(base.pedidos, products) : null;
  const par = (f) => [f(atual), antes ? f(antes) : null];
  const grupos = (de) => compararGrupos(de(atual.pagos), de(antes?.pagos || []));

  const valorDosProdutos = (pagos) => rankingProdutos(pagos, products).map((p) => ({ rotulo: p.nome, valor: p.valor }));
  const canais = grupos(porCanal);
  const produtos = antes ? altasEQuedas(grupos(valorDosProdutos)) : { altas: [], quedas: [] };
  const evo = evolucao({ orders, periodo, ini, fim, agora, antes, janelaAnterior: base.janela });
  const cortado = !!base.janela && (base.janela[1].getHours() < 23 || base.janela[1].getMinutes() < 59);
  // A mesma conta do "Sobrou" do Dashboard, para as duas telas darem o mesmo número.
  const sobrou = lancamentos
    ? [resultadoDoPeriodo(atual, lancamentos, janelaDoPeriodo({ periodo, ini, fim, orders, agora })).resultado, antes ? resultadoAnterior(antes, lancamentos, base.janela).resultado : null]
    : [null, null];
  const maiores = (lista) => lista.filter((l) => l.atual || l.anterior).sort((a, b) => b.atual - a.atual || b.anterior - a.anterior);

  return {
    vendas: par((r) => r.faturamento),
    datas: { agora: periodo === "tudo" ? "todo o histórico" : textoDoIntervalo(janela), antes: base.janela ? `${textoDoIntervalo(base.janela)}${cortado ? " até esta hora" : ""}` : "" },
    semBase: antes ? "" : base.semHistorico ? "Ainda não há histórico completo para comparar." : !base.janela ? "Escolha um período com data inicial para comparar." : "Não há vendas no período anterior para comparar.",
    causas: causas(atual, antes),
    evolucao: { ...evo, pontos: evo.pontos.some((p) => p.valor || p.antes) ? evo.pontos : [] },
    indicadores: [
      { rotulo: "Pedidos pagos", par: par((r) => r.qtdPagos), texto: inteiro },
      { rotulo: "Valor por pedido", par: par((r) => r.ticket), texto: reais },
      { rotulo: "Itens por pedido", par: par((r) => umaCasa(r.itensPorPedido)), texto: quantidade },
      { rotulo: "Itens vendidos", par: par((r) => r.itens), texto: quantidade },
      { rotulo: "Clientes identificados", par: [clientesNoPeriodo(pedidos), antes ? clientesNoPeriodo(base.pedidos) : null], texto: inteiro },
      { rotulo: "Pedidos cancelados", par: par((r) => r.cancelados.qtd), texto: inteiro, menosEhBom: true },
      ...(comFinanceiro ? [{ rotulo: "Sobrou (estimado)", par: sobrou, texto: reais }] : []),
    ],
    frases: antes ? frases({ evolucao: evo, canais, produtos, cancelados: [atual.cancelados.qtd, antes.cancelados.qtd] }) : [],
    produtos,
    grupos: [
      { id: "canais", titulo: "Por onde você vendeu", itens: maiores(canais) },
      { id: "turnos", titulo: "Turnos do dia", itens: turnosComparados(atual.pagos, antes?.pagos || [], turnos) },
      { id: "formas", titulo: "Formas de pagamento", itens: maiores(grupos(porFormaPagamento)).slice(0, FORMAS_A_VISTA) },
    ],
  };
}

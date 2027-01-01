// O recorte da loja que todas as telas de Resultados usam: período escolhido, período anterior e séries. Funções puras.
import { chaveDia, ehCancelado, ehPago, intervaloPeriodo, pedidosNoIntervalo, resumoVendas, totalPedido } from "../../../lib/relatorios/analiseVendas.js";
import { textoDoIntervalo } from "../../../lib/relatorios/comparativoVendas.js";
import { TURNOS_PADRAO } from "../../../lib/turnosDoDia.js";
import { baseDeComparacao, janelaDoPeriodo } from "../dashboard/dadosDoDashboard.js";

export const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const MAXIMO_DE_DIAS = 62;
const ordemDaHora = (h) => (h + 18) % 24; // o dia de trabalho começa às 6h
const dd = (chave) => `${chave.slice(8)}/${chave.slice(5, 7)}`;
const diaDepois = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const chaveMes = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

export function montarBase({ orders = [], products = [], pesquisas = [], pdvs = [], turnos = TURNOS_PADRAO, periodo = "30", ini = "", fim = "", agora = new Date() }) {
  const anterior = baseDeComparacao({ orders, periodo, ini, fim, agora });
  const pedidos = pedidosNoIntervalo(orders, intervaloPeriodo(periodo, ini, fim, agora));
  const janela = janelaDoPeriodo({ periodo, ini, fim, orders, agora });
  const resumo = resumoVendas(pedidos, products);
  const resumoAntes = anterior.pedidos.length ? resumoVendas(anterior.pedidos, products) : null;
  // Em "Tudo" entra toda pesquisa, mesmo a respondida antes do primeiro pedido da lista.
  const noIntervalo = ([a, b]) => pesquisas.filter((q) => { const d = new Date(q.criadoEmISO); return d >= a && d <= b; });
  const datasDeAntes = anterior.janela ? textoDoIntervalo(anterior.janela) : "";
  return {
    orders, products, pdvs, turnos, periodo, ini, fim, agora, janela,
    pedidos, pagos: resumo.pagos, cancelados: pedidos.filter(ehCancelado), resumo,
    pedidosAntes: anterior.pedidos, pagosAntes: resumoAntes?.pagos || [], resumoAntes,
    pesquisas: periodo === "tudo" ? pesquisas : noIntervalo(janela), pesquisasAntes: anterior.janela ? noIntervalo(anterior.janela) : [],
    datas: textoDoIntervalo(janela), datasDeAntes,
    semBase: anterior.semHistorico ? "Ainda sem histórico para comparar" : "Sem período anterior para comparar",
  };
}

/** [agora, antes] do mesmo número; sem período anterior, antes = null. */
export const parDe = (b, f) => [f(b.resumo), b.resumoAntes ? f(b.resumoAntes) : null];

function agrupar(itens, chaveDe, resumir) {
  const mapa = new Map();
  itens.forEach((x) => { const k = chaveDe(x.quando); if (!mapa.has(k)) mapa.set(k, []); mapa.get(k).push(x.valor); });
  return (k) => (mapa.has(k) ? resumir(mapa.get(k)) : 0);
}
export const somar = (l) => l.reduce((s, v) => s + v, 0);
export const mediaDe = (l) => (l.length ? somar(l) / l.length : null);

/** Por hora do dia, da primeira à última com movimento. `itens`: [{ quando: Date, valor }]. */
export function porHora(itens, resumir = somar) {
  if (!itens.length) return [];
  const de = agrupar(itens, (d) => d.getHours(), resumir);
  const posicoes = itens.map((x) => ordemDaHora(x.quando.getHours()));
  const [a, z] = [Math.min(...posicoes), Math.max(...posicoes)];
  return Array.from({ length: z - a + 1 }, (_, i) => (a + i + 6) % 24).map((h) => ({ id: String(h), hora: h, rotulo: `${h}h`, nome: `das ${h}h às ${(h + 1) % 24}h`, valor: de(h) }));
}

/** Meses seguidos, do primeiro ao último, sem buraco. */
function porMes(itens, [inicio, fim], resumir) {
  const de = agrupar(itens, chaveMes, resumir);
  const pontos = [];
  for (let d = new Date(inicio.getFullYear(), inicio.getMonth(), 1); d <= fim; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
    const nome = `${MESES[d.getMonth()]}/${String(d.getFullYear()).slice(2)}`;
    pontos.push({ id: chaveMes(d), rotulo: MESES[d.getMonth()], nome, valor: de(chaveMes(d)) });
  }
  return pontos;
}

/** O período inteiro: um dia vai por hora, até 62 dias vai por dia e, acima disso, por mês. */
export function noPeriodo(b, itens, resumir = somar) {
  if (!itens.length) return { melhor: "Maior", pontos: [] };
  const [a, z] = b.janela;
  const n = Math.round((new Date(z).setHours(0, 0, 0, 0) - new Date(a).setHours(0, 0, 0, 0)) / 864e5) + 1;
  if (n <= 1) return { melhor: "Maior horário", pontos: porHora(itens, resumir) };
  if (n > MAXIMO_DE_DIAS) return { melhor: "Maior mês", pontos: porMes(itens, b.janela, resumir) };
  const de = agrupar(itens, chaveDia, resumir);
  return {
    melhor: "Maior dia",
    pontos: Array.from({ length: n }, (_, i) => { const d = diaDepois(a, i); const k = chaveDia(d); return { id: k, rotulo: dd(k), nome: `${SEMANA[d.getDay()]} ${dd(k)}`, valor: de(k) }; }),
  };
}

/** Os últimos 12 meses, desde o primeiro com movimento. Loja com menos de dois meses vê o período escolhido. */
export function dozeMeses(b, itens, resumir = somar, melhor = "Maior mês") {
  const limite = new Date(b.agora.getFullYear(), b.agora.getMonth() - 11, 1);
  const recentes = itens.filter((x) => x.quando >= limite && x.quando <= b.agora);
  const primeiro = recentes.reduce((m, x) => (x.quando < m ? x.quando : m), b.agora);
  const pontos = recentes.length ? porMes(recentes, [primeiro, b.agora], resumir) : [];
  return pontos.length > 1 ? { melhor, pontos } : null;
}

/** As linhas do fechamento: dia a dia até 7 dias, semanas até 62 dias e, depois, meses. */
export function blocosDoFechamento(b) {
  const [a, z] = b.janela;
  const n = Math.round((new Date(z).setHours(0, 0, 0, 0) - new Date(a).setHours(0, 0, 0, 0)) / 864e5) + 1;
  const passo = n <= 7 ? 1 : 7;
  const doFim = (d) => { const x = new Date(d); x.setHours(23, 59, 59, 999); return x; };
  if (n > MAXIMO_DE_DIAS) {
    return { nome: "mês", unidade: ["mês", "meses"], blocos: porMes([], b.janela, somar).map((m) => { const [ano, mes] = m.id.split("-").map(Number); return { rotulo: m.nome, janela: [new Date(ano, mes - 1, 1), doFim(new Date(ano, mes, 0))] }; }) };
  }
  const blocos = [];
  for (let i = 0; i < n; i += passo) {
    const [x, y] = [diaDepois(a, i), diaDepois(a, Math.min(i + passo, n) - 1)];
    const [kx, ky] = [chaveDia(x), chaveDia(y)];
    blocos.push({ rotulo: kx === ky ? `${dd(kx)}, ${SEMANA[x.getDay()]}` : `${dd(kx)} a ${dd(ky)}`, janela: [new Date(`${kx}T00:00:00`), doFim(y)] });
  }
  return { nome: passo === 1 ? "dia" : "semana", unidade: passo === 1 ? ["dia", "dias"] : ["semana", "semanas"], blocos };
}

const comData = (lista) => lista.filter((o) => o.createdAtISO);
/** Cada pedido pago com o valor que interessa à tela. */
export const pontosDosPedidos = (pagos, valorDoPedido = totalPedido) => comData(pagos).map((o) => ({ quando: new Date(o.createdAtISO), valor: valorDoPedido(o) }));
export const pagosDoHistorico = (b) => comData(b.orders.filter(ehPago));
export { dd };

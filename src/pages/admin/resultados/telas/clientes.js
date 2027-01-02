// Clientes: quem compra, quanto gasta e quem parou de comprar. Só entra pedido pago, com nome ou telefone.
import { analisarClientes } from "../../../../app/relatorios/analiseClientes.js";
import { chaveDoCliente } from "../../../../lib/chaveDoCliente.js";
import { ehPago, totalPedido } from "../../../../lib/relatorios/analiseVendas.js";
import { inteiro, pct, reais } from "../../../../components/painel/valores.js";
import { dozeMeses, noPeriodo, pagosDoHistorico } from "../base.js";
import { plural } from "../../../../components/painel/formatos.js";

const DIAS_SEM_COMPRAR = 30;
const SITUACOES = { novo: "Novo", recorrente: "Frequente", recuperado: "Voltou", ativo: "Uma compra", risco: "Esfriando", inativo: "Sumiu", semDados: "Sem data" };
const CLASSES = { vip: "VIP", ouro: "Ouro", prata: "Prata", bronze: "Bronze" };
const distintos = (chaves) => new Set(chaves).size;
const identificados = (pagos) => pagos.filter(chaveDoCliente);
const data = (d) => (d ? d.toLocaleDateString("pt-BR") : "");
export const haQuantosDias = (n) => (n == null ? "—" : n === 0 ? "hoje" : n === 1 ? "ontem" : `há ${inteiro(n)} dias`);

/** Chaves de quem já comprou e está há mais de 30 dias sem voltar, olhando o histórico inteiro. */
export function clientesSumidos(b) {
  const ultima = new Map();
  b.orders.forEach((o) => {
    const k = ehPago(o) && o.createdAtISO ? chaveDoCliente(o) : null;
    if (k && (!ultima.has(k) || o.createdAtISO > ultima.get(k))) ultima.set(k, o.createdAtISO);
  });
  return [...ultima].filter(([, iso]) => (b.agora - new Date(iso)) / 864e5 > DIAS_SEM_COMPRAR).map(([k]) => k);
}

/** Quem comprou no período e, no fim, quem sumiu antes dele. */
function todos(b) {
  const pagos = pagosDoHistorico(b);
  const comum = { orders: pagos, products: b.products, periodo: b.periodo, ini: b.ini, fim: b.fim, agora: b.agora.getTime() };
  const analise = analisarClientes({ ...comum, filtrados: b.pagos });
  const presentes = new Set(analise.ranking.map((c) => c.chave));
  const fora = new Set(clientesSumidos(b).filter((k) => !presentes.has(k)));
  const sumidos = fora.size ? analisarClientes({ ...comum, filtrados: pagos.filter((o) => fora.has(chaveDoCliente(o))) }).ranking.map((c) => ({ ...c, status: "inativo", pedidosPeriodo: 0, faturamentoPeriodo: 0, ticketPeriodo: 0 })) : [];
  const linhas = [...analise.ranking, ...sumidos].map((c) => ({ ...c, id: c.chave, situacao: c.diasSemComprar > DIAS_SEM_COMPRAR ? "Sumiu" : SITUACOES[c.status] || SITUACOES.semDados }));
  return { analise, linhas: linhas.sort((x, y) => y.faturamentoPeriodo - x.faturamentoPeriodo || y.faturamentoTotal - x.faturamentoTotal) };
}

export function montarClientes(b) {
  const { analise, linhas } = todos(b);
  const compraram = linhas.filter((c) => c.pedidosPeriodo > 0);
  const [agora, antes] = [identificados(b.pagos), b.resumoAntes ? identificados(b.pagosAntes) : null];
  const gasto = (pagos) => (pagos?.length ? pagos.reduce((s, o) => s + totalPedido(o), 0) / distintos(pagos.map(chaveDoCliente)) : null);
  const novos = compraram.filter((c) => c.status === "novo").length;
  const voltaram = compraram.filter((c) => c.totalPedidosVida > 1).length;
  const sumidos = linhas.filter((c) => c.situacao === "Sumiu").length;
  const umaVez = compraram.filter((c) => c.totalPedidosVida === 1).length;
  const semNome = b.pagos.length - agora.length;
  const quantasVezes = [["1 vez", 1, 1], ["2 vezes", 2, 2], ["3 a 5 vezes", 3, 5], ["6 ou mais", 6, Infinity]].map(([nome, de, ate]) => ({ nome, valor: compraram.filter((c) => c.pedidosPeriodo >= de && c.pedidosPeriodo <= ate).length }));

  const avisos = [];
  if (novos) avisos.push({ bom: true, texto: plural(novos, ["cliente novo", "clientes novos"]), detalhe: "Primeira compra neste período", abrir: { aba: "clientes", filtro: { situacao: "Novo" } } });
  if (analise.concentracaoTopo && compraram.length >= 10) avisos.push({ bom: true, texto: `${plural(analise.concentracaoTopo.clientes, ["cliente faz", "clientes fazem"])} ${pct(analise.concentracaoTopo.participacao)} das vendas`, detalhe: "São os que mais compram: cuide bem deles" });
  if (sumidos) avisos.push({ texto: plural(sumidos, ["cliente sumiu", "clientes sumiram"]), detalhe: "Chame com uma oferta no WhatsApp", abrir: { aba: "clientes", filtro: { situacao: "Sumiu" } } });
  if (umaVez) avisos.push({ texto: `${plural(umaVez, ["comprou", "compraram"])} uma vez só`, detalhe: "Ofereça algo para a segunda compra" });
  if (semNome && avisos.length < 4) avisos.push({ texto: `${plural(semNome, ["pedido", "pedidos"])} sem cliente`, detalhe: "Peça o nome ou o telefone no fechamento" });

  const pontos = (pagos) => identificados(pagos).map((o) => ({ quando: new Date(o.createdAtISO), valor: chaveDoCliente(o) }));
  return {
    titulo: "Clientes", analise,
    topo: { rotulo: "Clientes que compraram", par: [distintos(agora.map(chaveDoCliente)), antes ? distintos(antes.map(chaveDoCliente)) : null], texto: inteiro },
    numeros: [
      { rotulo: "Clientes novos", valor: inteiro(novos), detalhe: "primeira compra" },
      { rotulo: "Já tinham comprado", valor: compraram.length ? pct((voltaram / compraram.length) * 100) : "—", detalhe: plural(voltaram, ["cliente", "clientes"]) },
      { rotulo: "Gasto por cliente", par: [gasto(agora), gasto(antes)] },
      { rotulo: "Pararam de comprar", valor: inteiro(sumidos), detalhe: "há mais de 30 dias", ruim: sumidos > 0 },
    ],
    grafico: { titulo: "Clientes que compraram", texto: (v) => plural(v, ["cliente", "clientes"]), ...(dozeMeses(b, pontos(pagosDoHistorico(b)), distintos) || noPeriodo(b, pontos(b.pagos.filter((o) => o.createdAtISO)), distintos)), vazio: "Nenhum pedido com nome ou telefone." },
    avisos,
    quadros: [
      { titulo: "Quantas vezes compraram", texto: inteiro, itens: compraram.length ? quantasVezes : [] },
      { titulo: "Quem mais gastou", itens: compraram.filter((c) => c.faturamentoPeriodo > 0).slice(0, 5).map((c) => ({ nome: c.cliente, valor: c.faturamentoPeriodo })) },
    ],
    tabela: {
      titulo: "Todos os clientes", unidade: ["cliente", "clientes"], busca: "Nome, telefone ou pedido", linhas, abre: "cliente",
      combina: (c, busca) => { const d = busca.replace(/\D/g, ""); return d.length >= 3 && (String(c.telefone || "").replace(/\D/g, "").includes(d) || (analise.pedidosPorCliente[c.chave] || []).some((o) => String(o.numero ?? "") === d)); },
      colunas: [
        { id: "cliente", titulo: "Cliente" }, { id: "situacao", titulo: "Situação", filtro: true, todos: "todas", ruim: (c) => c.situacao === "Sumiu" }, { id: "pedidosPeriodo", titulo: "Compras", tipo: "inteiro" },
        { id: "faturamentoPeriodo", titulo: "Gastou", tipo: "reais", forte: true }, { id: "faturamentoTotal", titulo: "Desde o começo", tipo: "reais" }, { id: "ultima", titulo: "Última compra", de: (c) => haQuantosDias(c.diasSemComprar), ordem: (c) => c.diasSemComprar },
        { id: "telefone", titulo: "Telefone", soExcel: true }, { id: "ticketMedioVida", titulo: "Valor por compra", tipo: "reais", soExcel: true }, { id: "totalPedidosVida", titulo: "Compras desde o começo", tipo: "inteiro", soExcel: true },
        { id: "primeiraCompra", titulo: "Primeira compra", de: (c) => data(c.primeira), soExcel: true }, { id: "dataDaUltima", titulo: "Data da última", de: (c) => data(c.ultima), soExcel: true }, { id: "classe", titulo: "Classe", de: (c) => CLASSES[c.classificacao], soExcel: true },
        { id: "produtoFavorito", titulo: "Mais pede", soExcel: true }, { id: "canalPredominante", titulo: "Canal", soExcel: true }, { id: "formaPagamentoFavorita", titulo: "Pagamento", soExcel: true },
      ],
      noCelular: (c) => ({ detalhe: `${c.situacao}, última compra ${haQuantosDias(c.diasSemComprar)}`, ruim: c.situacao === "Sumiu" }),
    },
  };
}

export function detalheDoCliente(c, orders) {
  const contagem = {};
  orders.filter((o) => ehPago(o) && chaveDoCliente(o) === c.chave).forEach((o) => o.items.forEach((it) => { contagem[it.name] = (contagem[it.name] || 0) + it.quantity; }));
  const mais = Object.entries(contagem).sort((x, y) => y[1] - x[1]).slice(0, 3);
  return {
    titulo: c.cliente, apoio: `${c.situacao}, última compra ${haQuantosDias(c.diasSemComprar)}`,
    partes: [
      { nome: "No período", itens: [["Compras", inteiro(c.pedidosPeriodo)], ["Gastou", reais(c.faturamentoPeriodo)]] },
      { nome: "Desde o começo", itens: [["Compras", inteiro(c.totalPedidosVida)], ["Gastou", reais(c.faturamentoTotal)], ["Por compra", reais(c.ticketMedioVida)]] },
      ...(mais.length ? [{ nome: "O que mais pede", itens: mais.map(([nome, n]) => [nome, `${inteiro(n)} ${n === 1 ? "vez" : "vezes"}`]) }] : []),
    ],
  };
}

// Pedidos e cupons: cada venda do período, com itens, tempos e cupom.
import { pedidoCombinaBuscaCompleta } from "../../../../lib/buscaPedido.js";
import { chaveDoCliente } from "../../../../lib/chaveDoCliente.js";
import { comandaVisivel, numeroPedidoDigitos, rotuloMesa } from "../../../../lib/numeroPedido.js";
import { ajustePedido, canalDoPedido, distribuicaoPorValor, ehCancelado, ehPago, entregaPedido, porFormaPagamento, subtotalPedido, taxaPedido, totalPedido } from "../../../../lib/relatorios/analiseVendas.js";
import { mapaDeCustos, margemDoCupom, tempoAteACozinha, tempoDaVenda, tempoDeFechamento, tempoDePreparo } from "../../../../app/relatorios/cupomAnalise.js";
import { inteiro, pct, quantidade, reais } from "../../../../components/painel/valores.js";
import { parDe, porHora, somar } from "../base.js";
import { plural } from "../../../../components/painel/formatos.js";

const FAIXAS = [{ rotulo: "Até R$ 30", ate: 30 }, { rotulo: "R$ 30 a R$ 50", ate: 50 }, { rotulo: "R$ 50 a R$ 80", ate: 80 }, { rotulo: "R$ 80 a R$ 120", ate: 120 }, { rotulo: "Mais de R$ 120", ate: Infinity }];
const SEM_NOME_DEMAIS = 30; // %

export const quandoCurto = (iso) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).replace(", ", " às ") : "—");
export const situacaoDoPedido = (o) => (ehCancelado(o) ? "Cancelado" : ehPago(o) ? "Pago" : "Em aberto");
/** Só o que foi tirado do preço; acréscimo não compensa desconto de outro pedido. */
const ajusteSemEntrega = (o) => Math.round((ajustePedido(o) - entregaPedido(o)) * 100) / 100;
const descontos = (pagos) => somar(pagos.map((o) => Math.max(0, -ajusteSemEntrega(o))));

/** As duas horas seguidas com mais pedidos. */
function pico(pontos, total) {
  if (pontos.length < 4) return null;
  const pares = pontos.slice(1).map((p, i) => ({ de: pontos[i].hora, ate: (p.hora + 1) % 24, n: pontos[i].valor + p.valor }));
  const maior = pares.reduce((m, p) => (p.n > m.n ? p : m));
  return { ...maior, parte: (maior.n / total) * 100 };
}

function avisos(b, pontos) {
  const lista = [];
  const p = b.pagos.length >= 10 ? pico(pontos, b.pagos.length) : null;
  if (p) lista.push({ bom: true, texto: `Das ${p.de}h às ${p.ate}h saem ${pct(p.parte)} dos pedidos`, detalhe: "Deixe a equipe completa nesse horário" });
  const [agora, antes] = [descontos(b.pagos), descontos(b.pagosAntes)];
  if (b.resumoAntes && Math.abs(agora - antes) >= 0.01) lista.push({ bom: agora < antes, texto: agora < antes ? "Você deu menos desconto" : "Você deu mais desconto", detalhe: `${reais(Math.abs(agora - antes))} de diferença` });
  const { qtd, valor } = b.resumo.cancelados;
  if (qtd) lista.push({ texto: plural(qtd, ["pedido cancelado", "pedidos cancelados"]), detalhe: `${reais(valor)} que não entraram`, abrir: { aba: "cupom", filtro: { situacao: "Cancelado" } } });
  const semNome = b.pagos.filter((o) => !chaveDoCliente(o)).length;
  if (b.pagos.length && (semNome / b.pagos.length) * 100 >= SEM_NOME_DEMAIS) lista.push({ texto: `${pct((semNome / b.pagos.length) * 100)} dos pedidos sem cliente`, detalhe: "Peça o nome ou o telefone no fechamento" });
  return lista;
}

export function montarPedidos(b) {
  const pontos = porHora(b.pagos.filter((o) => o.createdAtISO).map((o) => ({ quando: new Date(o.createdAtISO), valor: 1 })));
  const maior = b.pagos.reduce((m, o) => (!m || totalPedido(o) > totalPedido(m) ? o : m), null);
  const custos = mapaDeCustos(b.products);
  const { qtd, valor } = b.resumo.cancelados;
  return {
    titulo: "Pedidos e cupons",
    topo: { rotulo: "Pedidos pagos", par: parDe(b, (r) => r.qtdPagos), texto: inteiro },
    numeros: [
      { rotulo: "Valor por pedido", par: parDe(b, (r) => r.ticket) },
      { rotulo: "Maior venda", valor: maior ? reais(totalPedido(maior)) : "—", detalhe: maior ? quandoCurto(maior.createdAtISO) : "" },
      { rotulo: "Descontos", par: [descontos(b.pagos), b.resumoAntes ? descontos(b.pagosAntes) : null], menosEhBom: true },
      { rotulo: "Cancelados", valor: inteiro(qtd), detalhe: reais(valor), ruim: qtd > 0 },
    ],
    grafico: { titulo: "Pedidos por horário", melhor: "Horário mais cheio", pontos, texto: (v) => plural(v, ["pedido", "pedidos"]) },
    avisos: avisos(b, pontos),
    quadros: [
      { titulo: "Valor dos pedidos", texto: inteiro, itens: b.pagos.length ? distribuicaoPorValor(b.pagos.map(totalPedido), FAIXAS).map((f) => ({ nome: f.rotulo, valor: f.qtd })) : [] },
      { titulo: "Formas de pagamento", itens: porFormaPagamento(b.pagos).slice(0, 5).map((f) => ({ nome: f.rotulo, valor: f.valor })) },
    ],
    tabela: {
      aba: "Pedidos", titulo: "Todos os pedidos", unidade: ["pedido", "pedidos"], busca: "Pedido, cliente, mesa ou produto", abre: "pedido",
      linhas: [...b.pedidos].sort((x, y) => String(y.createdAtISO || "").localeCompare(String(x.createdAtISO || ""))), combina: pedidoCombinaBuscaCompleta,
      colunas: [
        { id: "numero", titulo: "Pedido", de: (o) => numeroPedidoDigitos(o) || String(o.id) }, { id: "quando", titulo: "Quando", de: (o) => quandoCurto(o.createdAtISO), ordem: (o) => o.createdAtISO || null },
        { id: "cliente", titulo: "Cliente", de: (o) => o.customer || "Sem nome" }, { id: "onde", titulo: "Onde", de: (o) => rotuloMesa(o.table) || "Balcão" },
        { id: "forma", titulo: "Pagamento", de: (o) => (ehPago(o) ? o.pagamentoForma || "Não informado" : ""), filtro: true }, { id: "situacao", titulo: "Situação", de: situacaoDoPedido, filtro: true, todos: "todas", ruim: ehCancelado },
        { id: "total", titulo: "Valor", tipo: "reais", de: totalPedido, forte: true },
        { id: "canal", titulo: "Canal", de: canalDoPedido, soExcel: true }, { id: "comanda", titulo: "Comanda", de: (o) => comandaVisivel(o.command), soExcel: true }, { id: "telefone", titulo: "Telefone", de: (o) => o.clienteTelefone, soExcel: true },
        { id: "itens", titulo: "Itens", de: (o) => (o.items || []).map((it) => `${quantidade(it.quantity)} ${it.name}`).join(", "), soExcel: true },
        { id: "produtos", titulo: "Produtos", tipo: "reais", de: subtotalPedido, soExcel: true }, { id: "taxa", titulo: "Taxa de serviço", tipo: "reais", de: taxaPedido, soExcel: true }, { id: "entrega", titulo: "Entrega", tipo: "reais", de: entregaPedido, soExcel: true },
        { id: "ajuste", titulo: "Desconto ou acréscimo", tipo: "reais", de: ajusteSemEntrega, soExcel: true }, { id: "lucro", titulo: "Lucro estimado", tipo: "reais", de: (o) => margemDoCupom(o, custos), soExcel: true },
        { id: "cozinha", titulo: "Até a cozinha", tipo: "minutos", de: tempoAteACozinha, soExcel: true }, { id: "preparo", titulo: "Preparo", tipo: "minutos", de: tempoDePreparo, soExcel: true }, { id: "tempo", titulo: "Até o pagamento", tipo: "minutos", de: (o) => (ehPago(o) ? tempoDaVenda(o) : null), soExcel: true },
        { id: "motivo", titulo: "Motivo do cancelamento", de: (o) => (ehCancelado(o) ? o.cancelReason || "Não informado" : ""), soExcel: true },
      ],
      noCelular: (o) => ({ nome: `Pedido ${numeroPedidoDigitos(o) || o.id}`, detalhe: [situacaoDoPedido(o) !== "Pago" && situacaoDoPedido(o), rotuloMesa(o.table) || "Balcão", quandoCurto(o.createdAtISO)].filter(Boolean).join(", "), ruim: ehCancelado(o) }),
    },
  };
}

/** O que o painel ao lado mostra de um pedido. */
export function detalheDoPedido(o) {
  const ajuste = ajusteSemEntrega(o);
  const tempos = [["Até a cozinha", tempoAteACozinha(o)], ["Preparo", tempoDePreparo(o)], ["Do pronto ao pagamento", ehPago(o) ? tempoDeFechamento(o) : null]].filter(([, v]) => v != null);
  return {
    titulo: `Pedido ${numeroPedidoDigitos(o) || o.id}`, apoio: `${rotuloMesa(o.table) || "Balcão"}, ${quandoCurto(o.createdAtISO)}`,
    partes: [
      { nome: "Itens", itens: (o.items || []).map((it) => [`${quantidade(it.quantity)} ${it.name}`, reais(Math.round(it.price * it.quantity * 100) / 100)]) },
      { nome: "Valores", itens: [
        ["Produtos", reais(subtotalPedido(o))], ...(taxaPedido(o) > 0 ? [["Taxa de serviço", reais(taxaPedido(o))]] : []), ...(entregaPedido(o) > 0 ? [["Taxa de entrega", reais(entregaPedido(o))]] : []),
        ...(ajuste ? [[ajuste < 0 ? "Desconto" : "Acréscimo", reais(Math.abs(ajuste))]] : []), ["Total", reais(totalPedido(o))],
        ehCancelado(o) ? ["Cancelado", o.cancelReason || "Motivo não informado"] : ["Pagamento", ehPago(o) ? o.pagamentoForma || "Não informado" : "Em aberto"],
      ] },
      ...(tempos.length ? [{ nome: "Tempos", itens: tempos, minutos: true }] : []),
    ],
  };
}

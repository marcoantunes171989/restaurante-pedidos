// WhatsApp › Clientes: o que o WhatsApp vendeu, a situação dos contatos e quem chamar. Funções puras.
import { ETAPAS, ETAPA_POR_ID, ORIGENS, classificarTodos, contatosDaLoja, ehCliente, haQuanto, nomeDoContato, paraAbordar, telefoneWhats } from "../../../lib/crmWhatsapp";
import { CANAIS, canalDoPedido } from "../../../lib/relatorios/analiseVendas.js";
import { formatarNumeroWhats } from "../../../lib/whatsappAutomatico";
import { inteiro, reais } from "../dashboard/formatos.js";
import { dozeMeses, montarBase, noPeriodo, pagosDoHistorico, parDe, pontosDosPedidos } from "../resultados/base.js";
import { plural } from "../resultados/formatos.js";

export const nomeDoCliente = (c) => nomeDoContato(c) || formatarNumeroWhats(telefoneWhats(c.telefone));
export const situacaoDe = (c) => ETAPA_POR_ID[c.etapa]?.rotulo || "";
const origemDe = (c) => ORIGENS.find((o) => o.id === c.origem_aquisicao)?.rotulo || "Não informado";

/** Os contatos da loja já classificados, com quem precisa de mensagem primeiro. `numero`: o da própria loja fica de fora. */
export function prepararContatos(brutos, numero = "", agora = new Date()) {
  const proprio = String(numero || "").replace(/\D/g, "").replace(/^55/, "");
  return classificarTodos(contatosDaLoja(brutos).filter((c) => !proprio || c.telefone !== proprio), agora)
    .map((c) => ({ ...c, id: c.telefone, abordar: paraAbordar(c, agora) }))
    .sort((a, b) => (a.abordar?.prioridade ?? 9) - (b.abordar?.prioridade ?? 9) || String(b.ultima_msg_em || "").localeCompare(String(a.ultima_msg_em || "")));
}

/** O período da tela, só com os pedidos feitos pelo WhatsApp. */
export const baseDoWhatsapp = ({ orders, ...periodo }) => montarBase({ ...periodo, orders: orders.filter((o) => canalDoPedido(o) === CANAIS[3]) });

const contar = (contatos, nomes, de) => nomes.map((nome) => ({ nome, valor: contatos.filter((c) => de(c) === nome).length })).filter((x) => x.valor).sort((a, b) => b.valor - a.valor);

export function montarClientes(b, contatos) {
  const dentro = ([a, z]) => contatos.filter((c) => { const d = c.contato_desde && new Date(c.contato_desde); return d && d >= a && d <= z; }).length;
  const chamar = contatos.filter((c) => c.abordar);
  const compraram = contatos.filter((c) => Number(c.pedidos_qtd) > 0).length;
  const na = (id) => contatos.filter((c) => c.etapa === id).length;
  const vencidos = chamar.filter((c) => c.abordar.prioridade === 0);
  const filtrar = (coluna, valor) => ({ filtro: { [coluna]: valor } });

  const avisos = [];
  if (vencidos.length) avisos.push({ texto: `${plural(vencidos.length, ["retorno combinado", "retornos combinados"])} para hoje`, detalhe: "A data de chamar de novo chegou", abrir: filtrar("chamar", vencidos[0].abordar.motivo) });
  if (contatos.length) avisos.push({ bom: compraram * 2 >= contatos.length, texto: `${inteiro(compraram)} de ${plural(contatos.length, ["contato já comprou", "contatos já compraram"])}`, detalhe: "Em qualquer canal da loja" });
  if (na("inativo")) avisos.push({ texto: `${plural(na("inativo"), ["cliente parou", "clientes pararam"])} de comprar`, detalhe: "Mais de 30 dias sem pedir", abrir: filtrar("situacao", ETAPA_POR_ID.inativo.rotulo) });
  if (na("interessado")) avisos.push({ texto: `${plural(na("interessado"), ["interessado não pediu", "interessados não pediram"])}`, detalhe: "Abriram o cardápio ou responderam", abrir: filtrar("situacao", ETAPA_POR_ID.interessado.rotulo) });
  if (na("vip")) avisos.push({ bom: true, texto: `${plural(na("vip"), ["melhor cliente", "melhores clientes"])}`, detalhe: "Compram muito ou gastam mais", abrir: filtrar("situacao", ETAPA_POR_ID.vip.rotulo) });

  return {
    topo: { rotulo: "Vendas pelo WhatsApp", par: parDe(b, (r) => r.faturamento) },
    numeros: [
      { rotulo: "Pedidos", par: parDe(b, (r) => r.pagos.length), texto: inteiro, emValor: true },
      { rotulo: "Valor por pedido", par: parDe(b, (r) => r.ticket) },
      { rotulo: "Contatos novos", valor: inteiro(dentro(b.janela)), detalhe: "no período" },
      { rotulo: "Para chamar", valor: inteiro(chamar.length), detalhe: chamar.length ? "pararam ou não pediram" : "ninguém agora", ruim: chamar.length > 0 },
    ],
    grafico: { titulo: "Vendas pelo WhatsApp", ...(dozeMeses(b, pontosDosPedidos(pagosDoHistorico(b))) || noPeriodo(b, pontosDosPedidos(b.pagos))), vazio: "Nenhum pedido pelo WhatsApp no período." },
    avisos,
    quadros: [
      { titulo: "Situação dos contatos", texto: inteiro, itens: contar(contatos, ETAPAS.map((e) => e.rotulo), situacaoDe), vazio: "Nenhum contato ainda." },
      { titulo: "Como chegaram", texto: inteiro, itens: contar(contatos, [...ORIGENS.map((o) => o.rotulo), "Não informado"], origemDe), vazio: "Nenhum contato ainda." },
    ],
    tabela: {
      titulo: "Todos os contatos", unidade: ["contato", "contatos"], busca: "Nome, telefone ou etiqueta", abre: "contato", semPeriodo: true, linhas: contatos,
      combina: (c, busca) => { const d = busca.replace(/\D/g, ""); return d.length >= 3 && c.telefone.includes(d.replace(/^55(?=\d{10,11}$)/, "")); },
      colunas: [
        { id: "cliente", titulo: "Cliente", de: nomeDoCliente }, { id: "situacao", titulo: "Situação", de: situacaoDe, filtro: true, todos: "todas" },
        { id: "origem", titulo: "Como chegou", de: origemDe, filtro: true }, { id: "compras", titulo: "Compras", tipo: "inteiro", de: (c) => Number(c.pedidos_qtd) || 0 },
        { id: "gastou", titulo: "Gastou", tipo: "reais", de: (c) => Number(c.pedidos_total) || 0, forte: true },
        { id: "conversa", titulo: "Última conversa", de: (c) => haQuanto(c.ultima_msg_em, b.agora), ordem: (c) => c.ultima_msg_em || null },
        { id: "chamar", titulo: "Para chamar", de: (c) => c.abordar?.motivo || "", filtro: true, soExcel: true },
        { id: "telefone", titulo: "Telefone", de: (c) => formatarNumeroWhats(telefoneWhats(c.telefone)), soExcel: true }, { id: "etiquetas", titulo: "Etiquetas", de: (c) => (c.tags || []).join(", "), soExcel: true },
        { id: "compra", titulo: "Última compra", de: (c) => haQuanto(c.ultimo_pedido_em, b.agora), soExcel: true },
      ],
      noCelular: (c) => ({ detalhe: [situacaoDe(c), c.ultima_msg_em && `conversa ${haQuanto(c.ultima_msg_em, b.agora)}`].filter(Boolean).join(", "), valor: ehCliente(c.etapa) ? reais(Number(c.pedidos_total) || 0) : " " }),
    },
  };
}

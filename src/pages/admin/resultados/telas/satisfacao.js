// Pesquisa de satisfação: notas, comentários e o que pede retorno.
import { PERGUNTAS_DA_PESQUISA, mediaNotasValidas, mediasPorPergunta, resumoDoNps, rotuloDoCanal, telefoneMascarado, temasMaisFrequentes } from "../../../../app/relatorios/satisfacaoAnalise.js";
import { pedidoCombinaBuscaCompleta } from "../../../../lib/buscaPedido.js";
import { rotulosDasEtiquetas } from "../../../../lib/etiquetasAvaliacao";
import { inteiro, pct } from "../../../../components/painel/valores.js";
import { dozeMeses, mediaDe, noPeriodo } from "../base.js";
import { nota, plural } from "../../../../components/painel/formatos.js";
import { quandoCurto } from "./pedidos.js";

const NOTA_BOA = 4;
const comMedia = (lista) => lista.map((q) => ({ ...q, media: mediaNotasValidas(q.notas) }));
const avaliacao = (q) => (q.media == null ? "Sem nota" : Math.round(q.media) >= NOTA_BOA ? "Satisfeito" : "Insatisfeito");
const umaCasa = (v) => (v == null ? null : Math.round(v * 10) / 10);

/** `enviadasSemResposta`: datas das pesquisas do WhatsApp que ninguém respondeu. */
export function montarSatisfacao(b, todas = b.pesquisas, enviadasSemResposta = []) {
  const fora = todas.length - b.pesquisas.length;
  const semResposta = enviadasSemResposta.filter((d) => b.periodo === "tudo" || (d >= b.janela[0] && d <= b.janela[1])).length;
  const [lista, antes] = [comMedia(b.pesquisas), comMedia(b.pesquisasAntes)];
  const comNota = lista.filter((q) => q.media != null); // quem só comentou aparece na lista e fica fora das médias
  const media = (l) => umaCasa(mediaDe(l.map((q) => q.media).filter((v) => v != null)));
  const pedidos = new Map(b.orders.map((o) => [o.id, o]));
  const boas = comNota.filter((q) => avaliacao(q) === "Satisfeito").length;
  const baixas = comNota.length - boas;
  const comentaram = lista.filter((q) => (q.comentario || "").trim());
  const perguntas = mediasPorPergunta(lista).filter((m) => m.n > 0).sort((x, y) => y.media - x.media);
  const { nps, promotores, detratores } = resumoDoNps(lista);
  const reclamam = temasMaisFrequentes(comentaram.filter((q) => avaliacao(q) === "Insatisfeito")).top;

  const avisos = [];
  if (perguntas.length > 1) avisos.push({ bom: true, texto: `${perguntas[0].label} é o ponto forte`, detalhe: `Nota ${nota(perguntas[0].media)}` });
  if (nps != null) avisos.push({ bom: nps >= 50, texto: `${plural(promotores, ["cliente recomenda", "clientes recomendam"])} a loja`, detalhe: `${detratores ? plural(detratores, ["não recomenda", "não recomendam"]) : "Ninguém deixou de recomendar"}. NPS ${nps}` });
  if (baixas) avisos.push({ texto: `${plural(baixas, ["cliente insatisfeito", "clientes insatisfeitos"])}`, detalhe: reclamam ? `Falam mais de ${reclamam.tema.toLowerCase()}` : "Responda antes que não voltem", abrir: { aba: "satisfacao", filtro: { avaliacao: "Insatisfeito" } } });
  if (perguntas.length > 1) avisos.push({ texto: `${perguntas.at(-1).label} tem a menor nota`, detalhe: `Nota ${nota(perguntas.at(-1).media)}`, ...(perguntas.at(-1).key === "tempo" && { abrir: { aba: "permanencia" } }) });

  const respostas = (l) => l.filter((q) => q.criadoEmISO).map((q) => ({ quando: new Date(q.criadoEmISO), valor: 1 }));
  return {
    titulo: "Pesquisa de satisfação",
    topo: { rotulo: "Nota média, de 1 a 5", par: [media(lista), media(antes)], texto: nota, emValor: true },
    numeros: [
      { rotulo: "Respostas", par: [lista.length, antes.length || null], texto: inteiro, emValor: true },
      { rotulo: "Nota 4 ou 5", valor: comNota.length ? pct((boas / comNota.length) * 100) : "—", detalhe: plural(boas, ["cliente", "clientes"]) },
      { rotulo: "Nota 3 ou menos", valor: inteiro(baixas), detalhe: baixas ? "pedem retorno" : "nenhuma", ruim: baixas > 0 },
      { rotulo: "Com comentário", valor: inteiro(comentaram.length), detalhe: lista.length ? `${pct((comentaram.length / lista.length) * 100)} das respostas` : "" },
    ],
    grafico: { titulo: "Respostas", texto: (v) => plural(v, ["resposta", "respostas"]), ...(dozeMeses(b, respostas(todas)) || noPeriodo(b, respostas(lista))), vazio: "Nenhuma pesquisa respondida." },
    avisos,
    quadros: [
      { titulo: "Nota de cada pergunta", texto: nota, itens: perguntas.slice(0, 8).map((m) => ({ nome: m.label, valor: m.media })), vazio: "Nenhuma pesquisa respondida no período." },
      { titulo: "Notas recebidas", texto: inteiro, itens: comNota.length ? [5, 4, 3, 2, 1].map((n) => ({ nome: `Nota ${n}`, valor: comNota.filter((q) => Math.round(q.media) === n).length })) : [], vazio: "Nenhuma pesquisa respondida no período." },
    ],
    tabela: {
      titulo: "O que disseram",
      aviso: [fora > 0 && `${plural(fora, ["outra está", "outras estão"])} fora do período escolhido`, semResposta > 0 && `${plural(semResposta, ["enviada no WhatsApp não foi respondida", "enviadas no WhatsApp não foram respondidas"])}`].filter(Boolean).join(". "), unidade: ["resposta", "respostas"], busca: "Comentário, telefone ou pedido", abre: "resposta", podeAbrir: (q) => pedidos.has(q.pedidoId),
      linhas: lista.map((q, i) => ({ ...q, id: q.id ?? i, pedido: pedidos.get(q.pedidoId) })).sort((x, y) => String(y.criadoEmISO || "").localeCompare(String(x.criadoEmISO || ""))),
      combina: (q, busca) => (q.pedido ? pedidoCombinaBuscaCompleta(q.pedido, busca) : false) || (busca.replace(/\D/g, "").length >= 4 && String(q.clienteTelefone || "").replace(/\D/g, "").includes(busca.replace(/\D/g, ""))),
      colunas: [
        { id: "comentario", titulo: "Comentário", de: (q) => (q.comentario || "").trim() || "Sem comentário", largo: true }, { id: "media", titulo: "Nota", tipo: "nota", forte: true },
        { id: "avaliacao", titulo: "Avaliação", de: avaliacao, filtro: true, todos: "todas", ruim: (q) => avaliacao(q) === "Insatisfeito" },
        { id: "onde", titulo: "Onde", de: (q) => rotuloDoCanal(q.origem), filtro: true }, { id: "quando", titulo: "Quando", de: (q) => quandoCurto(q.criadoEmISO), ordem: (q) => q.criadoEmISO || null },
        { id: "gostou", titulo: "Mais gostou", de: (q) => rotulosDasEtiquetas(q.etiquetas).join(", "), soExcel: true }, { id: "contato", titulo: "Telefone", de: (q) => (q.clienteTelefone ? telefoneMascarado(q.clienteTelefone) : ""), soExcel: true },
        ...PERGUNTAS_DA_PESQUISA.map((p) => ({ id: p.key, titulo: p.label, tipo: "nota", de: (q) => q.notas?.[p.key] || null, soExcel: true })),
      ],
      noCelular: (q) => ({ detalhe: `${rotuloDoCanal(q.origem)}, ${quandoCurto(q.criadoEmISO)}`, valor: q.media == null ? "Sem nota" : `Nota ${nota(q.media)}`, ruim: avaliacao(q) === "Insatisfeito" }),
    },
  };
}

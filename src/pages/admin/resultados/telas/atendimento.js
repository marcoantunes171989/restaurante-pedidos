// Tempo de atendimento: da abertura da conta até o pagamento.
import { atendimentosDoPeriodo, giroDasMesas } from "../../../../app/relatorios/permanenciaAnalise.js";
import { mediaDoTempo, tempoAteACozinha, tempoDeFechamento, tempoDePreparo } from "../../../../app/relatorios/cupomAnalise.js";
import { comandaVisivel, rotuloMesa } from "../../../../lib/numeroPedido.js";
import { pedidoCombinaBuscaCompleta } from "../../../../lib/buscaPedido.js";
import { chaveDia } from "../../../../lib/relatorios/analiseVendas.js";
import { duracao, inteiro } from "../../../../components/painel/valores.js";
import { mediaDe, porHora } from "../base.js";
import { plural } from "../../../../components/painel/formatos.js";
import { quandoCurto } from "./pedidos.js";

const DEMOROU = 120; // minutos
const FAIXAS = [["Até 30 min", 30], ["31 a 60 min", 60], ["61 a 90 min", 90], ["91 a 120 min", DEMOROU], ["Mais de 2 horas", Infinity]];
const emMinutos = (v) => (v == null ? null : Math.round(v));
const situacao = (c) => (c.minutos > DEMOROU ? "Demorou" : "Normal");

function avisos(b, lista, medias, pontos) {
  const saida = [];
  const mudou = ([agora, antes], melhorou, piorou, detalhe) => {
    if (!agora || !antes || Math.abs(Math.round(agora) - Math.round(antes)) < 1) return;
    saida.push({ bom: agora < antes, texto: agora < antes ? melhorou : piorou, detalhe: `${detalhe}: de ${duracao(antes)} para ${duracao(agora)}` });
  };
  mudou(medias.total, "Atendimento mais rápido", "Atendimento mais demorado", "Tempo médio");
  mudou(medias.preparo, "Cozinha mais rápida", "Cozinha mais lenta", "Preparo");
  const giro = giroDasMesas(lista).giroMedio;
  if (giro) saida.push({ bom: true, texto: `Cada mesa atendeu ${giro.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} vezes`, detalhe: "Nas mesas usadas no período" });
  const outroDia = lista.filter((c) => chaveDia(c.inicio) !== chaveDia(c.fim)).length;
  if (outroDia) saida.push({ texto: `${plural(outroDia, ["conta paga", "contas pagas"])} em outro dia`, detalhe: "Ficaram abertas e aumentam a média" });
  if (pontos.length > 2) { const pior = pontos.reduce((m, p) => (p.valor > m.valor ? p : m)); saida.push({ texto: `Quem chega das ${pior.hora}h às ${(pior.hora + 1) % 24}h demora mais`, detalhe: `${duracao(pior.valor)} em média` }); }
  return [...saida.filter((x) => x.bom), ...saida.filter((x) => !x.bom)];
}

export function montarAtendimento(b) {
  const { lista } = atendimentosDoPeriodo(b.pagos);
  const antes = b.resumoAntes ? atendimentosDoPeriodo(b.pagosAntes).lista : [];
  const dosPedidos = (tempo) => [mediaDoTempo(b.pagos, tempo) || null, mediaDoTempo(b.pagosAntes, tempo) || null].map(emMinutos);
  const medias = { total: [mediaDe(lista.map((c) => c.minutos)), mediaDe(antes.map((c) => c.minutos))].map(emMinutos), cozinha: dosPedidos(tempoAteACozinha), preparo: dosPedidos(tempoDePreparo), fechamento: dosPedidos(tempoDeFechamento) };
  const demoraram = lista.filter((c) => situacao(c) === "Demorou").length;
  const pontos = porHora(lista.map((c) => ({ quando: new Date(c.inicio), valor: c.minutos })), mediaDe);
  const numero = (rotulo, par) => ({ rotulo, par, texto: duracao, menosEhBom: true, vazio: "Sem horário gravado", emValor: true });
  const etapas = [["Até a cozinha", medias.cozinha[0]], ["Preparo", medias.preparo[0]], ["Do pronto ao pagamento", medias.fechamento[0]]];
  return {
    titulo: "Tempo de atendimento",
    topo: { rotulo: "Tempo médio, até o pagamento", par: medias.total, texto: duracao, menosEhBom: true, emValor: true },
    numeros: [numero("Até a cozinha", medias.cozinha), numero("Preparo", medias.preparo), numero("Do pronto ao pagamento", medias.fechamento), { rotulo: "Demoraram", valor: inteiro(demoraram), detalhe: "mais de 2 horas", ruim: demoraram > 0 }],
    grafico: { titulo: "Tempo médio por horário de chegada", melhor: "Mais demorado", pontos, texto: duracao },
    avisos: avisos(b, lista, medias, pontos),
    quadros: [
      { titulo: "Onde o tempo vai", texto: duracao, itens: etapas.filter(([, v]) => v != null).map(([nome, valor]) => ({ nome, valor })), vazio: "Os horários da cozinha não foram gravados." },
      { titulo: "Quanto tempo ficam", texto: inteiro, itens: lista.length ? FAIXAS.map(([nome, ate], i) => ({ nome, valor: lista.filter((c) => c.minutos <= ate && c.minutos > (FAIXAS[i - 1]?.[1] ?? -1)).length })) : [] },
    ],
    tabela: {
      titulo: "Cada atendimento", unidade: ["atendimento", "atendimentos"], busca: "Mesa, comanda ou cliente", abre: "atendimento",
      linhas: lista.map((c) => ({ ...c, id: `${c.comanda}-${c.inicio}` })).sort((x, y) => y.minutos - x.minutos), combina: (c, busca) => c.pedidos.some((o) => pedidoCombinaBuscaCompleta(o, busca)),
      colunas: [
        { id: "mesa", titulo: "Mesa", de: (c) => rotuloMesa(c.mesa) || "Balcão" }, { id: "inicio", titulo: "Aberta", de: (c) => quandoCurto(c.inicio), ordem: (c) => c.inicio }, { id: "fim", titulo: "Paga", de: (c) => quandoCurto(c.fim), ordem: (c) => c.fim },
        { id: "canal", titulo: "Canal", filtro: true }, { id: "minutos", titulo: "Tempo total", tipo: "minutos", forte: true }, { id: "situacao", titulo: "Situação", de: situacao, filtro: true, todos: "todas", ruim: (c) => situacao(c) === "Demorou" }, { id: "valor", titulo: "Valor", tipo: "reais" },
        { id: "comanda", titulo: "Comanda", de: (c) => comandaVisivel(c.comanda), soExcel: true }, { id: "itens", titulo: "Itens", tipo: "quantidade", soExcel: true }, { id: "tempoAtePagamento", titulo: "Do pronto ao pagamento", tipo: "minutos", soExcel: true }, { id: "formaPagamento", titulo: "Pagamento", soExcel: true },
      ],
      noCelular: (c) => ({ detalhe: `${situacao(c)}, ${quandoCurto(c.inicio)}`, ruim: situacao(c) === "Demorou" }),
    },
  };
}

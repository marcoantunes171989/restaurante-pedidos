// WhatsApp › Desempenho: rapidez, robô e equipe, motivos e a lista de conversas do período. Funções puras.
import { MOTIVOS, MOTIVO_POR_ID, enriquecer, formatarDuracao, mediana, resumoPassivo } from "../../../lib/crmPassivo";
import { alertaIa, formatarPct } from "../../../lib/iaIndicadores";
import { inteiro, pct } from "../../../components/painel/valores.js";
import { noPeriodo, porHora } from "../resultados/base.js";
import { plural } from "../../../components/painel/formatos.js";
import { diaEHora, nomeDe } from "./conversas.js";

const SEM_MOTIVO = "Não marcado";
const motivoDe = (c) => MOTIVO_POR_ID[c.motivo]?.rotulo || SEM_MOTIVO;
const quemDe = (c) => c.responsavel_nome || (c.m.humanoNaConversa ? "Equipe" : c.m.robo ? "Robô" : "Ninguém");
const maiuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);

/** Na meta, passou, ainda esperando ou ficou sem resposta. Quem espera além da meta também passou. */
export function metaDe(c, meta) {
  if (c.m.primeira != null) return c.m.primeira <= meta ? "Na meta" : "Passou";
  if (c.m.esperando) return c.m.espera > meta ? "Passou" : "Esperando";
  return "Sem resposta";
}

export function prepararConversas(brutas, { numero = "", horario = null, agora = new Date() } = {}) {
  const proprio = String(numero || "").replace(/\D/g, "");
  return enriquecer((brutas || []).filter((c) => !proprio || String(c.telefone || "").replace(/\D/g, "") !== proprio), agora, horario).map((c) => ({ ...c, id: c.conversa_id }));
}

/** `b`: { janela, agora }. `antes`: as conversas do período anterior (null = sem comparação). `ia`: resumoIa. `limitada`: o período passou do que o banco lê de uma vez. */
export function montarDesempenho(b, linhas, antes, { meta = 10, ia = null, limitada = false } = {}) {
  const [r, rAntes] = [resumoPassivo(linhas, { slaMin: meta }), antes?.length ? resumoPassivo(antes, { slaMin: meta }) : null];
  const par = (f) => [f(r), rAntes ? f(rAntes) : null];
  const passaram = linhas.filter((c) => metaDe(c, meta) === "Passou").length;
  const entradas = linhas.filter((c) => c.primeira_entrada_em).map((c) => ({ quando: new Date(c.primeira_entrada_em), valor: 1 }));
  const horas = porHora(entradas);
  const pico = horas.reduce((m, p) => (p.valor > (m?.valor || 0) ? p : m), null);
  const quem = new Map();
  linhas.forEach((c) => {
    const q = quem.get(quemDe(c)) || { valor: 0, tempos: [] };
    const tempo = c.m.humanoNaConversa ? c.m.humana : c.m.primeira;
    q.valor += 1;
    if (tempo != null) q.tempos.push(tempo);
    quem.set(quemDe(c), q);
  });
  const conversas = ["conversa", "conversas"];

  const avisos = [];
  if (passaram) avisos.push({ texto: `${plural(passaram, ["conversa passou", "conversas passaram"])} da meta`, detalhe: `Mais de ${meta} min para responder`, abrir: { filtro: { meta: "Passou" } } });
  if (pico && linhas.length >= 5) avisos.push({ texto: `${pico.hora}h é o horário mais cheio`, detalhe: `${plural(pico.valor, conversas)} no período` });
  if (ia?.comIa) avisos.push(alertaIa(ia) ? { texto: "Revise a IA", detalhe: alertaIa(ia) } : { bom: true, texto: `IA resolveu ${formatarPct(ia.taxaIaSozinha)} sem a equipe`, detalhe: ia.pedidos ? `E fechou ${plural(ia.pedidos, ["pedido", "pedidos"])}` : `${inteiro(ia.iaSozinha)} de ${plural(ia.comIa, conversas)}` });
  if (r.foraHorario) avisos.push({ texto: `${plural(r.foraHorario, ["conversa chegou", "conversas chegaram"])} com a loja fechada`, detalhe: "Receberam o aviso de horário", abrir: { filtro: { horario: "Loja fechada" } } });
  if (r.semMotivo && r.semMotivo < r.total) avisos.push({ texto: `${plural(r.semMotivo, conversas)} sem motivo`, detalhe: "Marque na conversa para saber o que mais procuram", abrir: { filtro: { motivo: SEM_MOTIVO } } });
  if (r.total && !passaram) avisos.unshift({ bom: true, texto: "Todas dentro da meta", detalhe: `Resposta em até ${meta} min` });

  return {
    topo: { rotulo: "Tempo até a primeira resposta", par: par((x) => x.medianaPrimeiraResposta), texto: formatarDuracao, menosEhBom: true, emValor: true },
    numeros: [
      { rotulo: "Conversas", par: par((x) => x.total), texto: inteiro, emValor: true },
      { rotulo: "Dentro da meta", valor: r.dentroDoSla == null ? "—" : pct(r.dentroDoSla * 100), detalhe: `meta de ${meta} min` },
      { rotulo: "Robô resolveu", valor: inteiro(r.roboResolveu), detalhe: r.total ? `${pct(r.roboPct * 100)} das conversas` : "" },
      { rotulo: "Passaram da meta", valor: inteiro(passaram), detalhe: passaram ? `mais de ${meta} min` : "nenhuma", ruim: passaram > 0 },
    ],
    grafico: { titulo: "Conversas por hora", texto: (v) => plural(v, conversas), melhor: "Horário mais cheio", pontos: horas.length > 1 ? horas : noPeriodo(b, entradas).pontos, vazio: "Nenhuma conversa no período." },
    avisos,
    quadros: [
      { titulo: "Motivos", texto: inteiro, itens: [...MOTIVOS.map((m) => ({ nome: m.rotulo, valor: r.porMotivo[m.id] })), { nome: SEM_MOTIVO, valor: r.semMotivo }].filter((x) => x.valor).sort((x, y) => y.valor - x.valor), vazio: "Nenhuma conversa no período." },
      { titulo: "Quem atendeu", texto: inteiro, itens: [...quem].map(([nome, q]) => ({ nome, valor: q.valor, nota: q.tempos.length ? `responde em ${formatarDuracao(mediana(q.tempos))}` : "" })).sort((x, y) => y.valor - x.valor).slice(0, 8), vazio: "Nenhuma conversa no período." },
    ],
    tabela: {
      titulo: "Todas as conversas", unidade: conversas, busca: "Nome ou telefone", abre: "conversa", linhas, aviso: limitada ? "Só as mais recentes: são lidos até 92 dias e 2.000 conversas por vez" : "",
      combina: (c, busca) => { const d = busca.replace(/\D/g, ""); return d.length >= 3 && String(c.telefone || "").includes(d); },
      colunas: [
        { id: "cliente", titulo: "Cliente", de: nomeDe }, { id: "quando", titulo: "Quando", de: (c) => (c.primeira_entrada_em ? maiuscula(diaEHora(c.primeira_entrada_em, b.agora).replace(/^em /, "").replace(" às ", ", ")) : ""), ordem: (c) => c.primeira_entrada_em || null },
        { id: "motivo", titulo: "Motivo", de: motivoDe, filtro: true }, { id: "quem", titulo: "Quem atendeu", de: quemDe, filtro: true },
        { id: "resposta", titulo: "Resposta", tipo: "minutos", de: (c) => c.m.primeira, forte: true }, { id: "meta", titulo: "Meta", de: (c) => metaDe(c, meta), filtro: true, todos: "todas", ruim: (c) => metaDe(c, meta) === "Passou" },
        { id: "equipe", titulo: "Resposta da equipe", tipo: "minutos", de: (c) => c.m.humana, soExcel: true }, { id: "telefone", titulo: "Telefone", de: (c) => c.telefone, soExcel: true },
        { id: "horario", titulo: "Chegou com", de: (c) => (c.m.foraHorario ? "Loja fechada" : "Loja aberta"), filtro: true, soExcel: true },
      ],
      noCelular: (c) => ({ detalhe: [motivoDe(c) === SEM_MOTIVO ? "" : motivoDe(c), c.primeira_entrada_em && diaEHora(c.primeira_entrada_em, b.agora)].filter(Boolean).join(", "), valor: c.m.primeira == null ? metaDe(c, meta) : formatarDuracao(c.m.primeira), ruim: metaDe(c, meta) === "Passou" }),
    },
  };
}

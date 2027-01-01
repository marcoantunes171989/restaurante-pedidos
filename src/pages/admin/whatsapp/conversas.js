// Regras de leitura das conversas do WhatsApp na tela de Atendimento. Funções puras.
import { esperaEmMinutos, foraDaMeta } from "../../../lib/alertaEspera";
import { formatarDuracao } from "../../../lib/crmPassivo";
import { somaDosItens } from "../../../lib/valorDoItem.js";
import { atendenteAssumiu, formatarNumeroWhats } from "../../../lib/whatsappAutomatico";

export const nomeDe = (c) => c?.nome_preferido || c?.nome || formatarNumeroWhats(c?.telefone) || "Cliente";
export const iniciais = (c) => nomeDe(c).replace(/[^A-Za-zÀ-ÿ0-9 ]/g, "").split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase() || "?";
export const totalDoPedido = (p) => somaDosItens(p?.items || p?.itens);
export const concluida = (c) => c?.status_atendimento === "resolvida";

export const hora = (iso) => (iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "");
const ontemDe = (agora) => { const d = new Date(agora); d.setDate(d.getDate() - 1); return d; };
const mesmoDia = (a, b) => a.toDateString() === b.toDateString();
/** Hoje mostra a hora; ontem, "Ontem"; antes, a data. `porExtenso` é o separador de dias da conversa. */
export function quando(iso, agora = new Date(), porExtenso = false) {
  if (!iso) return "";
  const d = new Date(iso);
  if (mesmoDia(d, agora)) return porExtenso ? "Hoje" : hora(iso);
  if (mesmoDia(d, ontemDe(agora))) return "Ontem";
  return porExtenso ? d.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" }) : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}
/** "hoje às 19:02", "ontem às 08:10", "em 12/12 às 20:31". */
export function diaEHora(iso, agora = new Date()) {
  const dia = quando(iso, agora, true);
  return `${dia === "Hoje" || dia === "Ontem" ? dia.toLowerCase() : `em ${new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}`} às ${hora(iso)}`;
}

/** Situação do link do cardápio enviado na conversa (migration 249). */
export function situacaoDoCardapio(c, agora = new Date()) {
  const [enviado, aberto] = [c?.link_enviado_em, c?.link_aberto_em];
  if (aberto && (!enviado || new Date(aberto) >= new Date(enviado))) return `Abriu o cardápio ${diaEHora(aberto, agora)}`;
  if (enviado) return `Recebeu o cardápio ${diaEHora(enviado, agora)} e ainda não abriu`;
  return "Ainda não recebeu o cardápio";
}

/** A linha de baixo de cada conversa. `tom`: "passou" da meta, "espera" resposta ou neutro. */
export function situacaoDaConversa(c, metaMin, agora = new Date(), eu = "") {
  if (concluida(c)) return { texto: "Concluída" };
  const espera = esperaEmMinutos(c, agora);
  if (espera != null) return { texto: espera < 1 ? "Chegou agora" : `Espera há ${formatarDuracao(espera)}`, tom: foraDaMeta(c, metaMin, agora) ? "passou" : "espera" };
  if (!atendenteAssumiu(c, agora)) return { texto: "Com o robô" };
  return { texto: !c.responsavel_nome ? "Com a equipe" : c.responsavel_nome === eu ? "Com você" : `Com ${c.responsavel_nome}` };
}

export const FILTROS = [
  ["todas", "Mostrar: todas", () => true],
  ["esperando", "Esperando resposta", (c, agora) => esperaEmMinutos(c, agora) != null],
  ["passaram", "Passaram da meta", (c, agora, meta) => foraDaMeta(c, meta, agora)],
  ["equipe", "Precisam da equipe", (c) => !!c.precisa_equipe && !concluida(c)],
  ["naoLidas", "Não lidas", (c) => c.nao_lidas > 0],
  ["atendente", "Com a equipe", (c, agora) => atendenteAssumiu(c, agora) && !concluida(c)],
  ["concluidas", "Concluídas", concluida],
];

export function procurar(conversas, busca) {
  const q = busca.trim().toLowerCase();
  const dig = q.replace(/\D/g, "");
  return q ? conversas.filter((c) => nomeDe(c).toLowerCase().includes(q) || (dig && String(c.telefone || "").includes(dig))) : conversas;
}

/** Conversas com movimento hoje e pedidos de hoje feitos pelo WhatsApp (migrations 247/248), sem os cancelados. */
export function movimentoDeHoje(conversas, pedidos, agora = new Date()) {
  const hoje = (iso) => !!iso && mesmoDia(new Date(iso), agora);
  const doZap = pedidos.filter((p) => p?.origem === "whatsapp" && hoje(p.createdAtISO) && !["cancelled", "cancelado"].includes(p.status));
  return { conversas: conversas.filter((c) => hoje(c.ultima_msg_em)).length, pedidos: doZap.length, valor: doZap.reduce((s, p) => s + totalDoPedido(p), 0) };
}

/** As mensagens com um separador a cada dia novo. */
export function comDias(mensagens, agora = new Date()) {
  let ultimo = "";
  return mensagens.flatMap((m) => {
    const dia = m.criado_em ? new Date(m.criado_em).toDateString() : "";
    if (!dia || dia === ultimo) return [m];
    ultimo = dia;
    return [{ id: `dia-${dia}`, dia: quando(m.criado_em, agora, true) }, m];
  });
}

/** Os nomes de quem pode cuidar de uma conversa. */
export const nomesDaEquipe = (usuarios) => [...new Set((usuarios || []).filter((u) => u.active !== false).map((u) => String(u.name || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));

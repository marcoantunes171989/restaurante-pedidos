// Regras de leitura das conversas do WhatsApp na tela de Atendimento. Funções puras.
import { esperaEmMinutos, foraDaMeta } from "../../../lib/alertaEspera";
import { formatarDuracao } from "../../../lib/crmPassivo";
import { numeroPedidoDigitos } from "../../../lib/numeroPedido";
import { somaDosItens } from "../../../lib/valorDoItem.js";
import { atendenteAssumiu, formatarNumeroWhats, pedidosDaConversa } from "../../../lib/whatsappAutomatico";

export const nomeDe = (c) => c?.nome_preferido || c?.nome || formatarNumeroWhats(c?.telefone) || "Cliente";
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

const ENCERRADO = ["delivered", "entregue", "cancelled", "cancelado"];
export const pedidoEncerrado = (p) => ENCERRADO.includes(p?.status);
// [nome, etapa de 1 a 4]
const ETAPAS = {
  received: ["Recebido", 1], pendente: ["Recebido", 1], preparing: ["Em preparo", 2], preparando: ["Em preparo", 2], ready: ["Pronto", 3], finalizado: ["Pronto", 3],
  saiu_entrega: ["Saiu para entrega", 3], delivered: ["Entregue", 4], entregue: ["Entregue", 4], cancelled: ["Cancelado", 0], cancelado: ["Cancelado", 0],
};
export const etapaDoPedido = (p) => ETAPAS[p?.status] || [p?.status || "", 0];

/** O pedido em andamento de cada conversa, pelo telefone: Map(id da conversa → pedido). Só os das últimas 24 horas. */
export function pedidosEmAndamento(conversas, pedidos, agora = new Date()) {
  const porFim = new Map();
  for (const p of pedidos) {
    if (pedidoEncerrado(p) || !p.createdAtISO || agora - new Date(p.createdAtISO) > 864e5) continue;
    const dig = String(p.clienteTelefone || p.cliente_telefone || "").replace(/\D/g, "");
    if (dig.length < 10) continue;
    const jaTem = porFim.get(dig.slice(-8));
    if (!jaTem || p.createdAtISO > jaTem.createdAtISO) porFim.set(dig.slice(-8), p);
  }
  const achar = (c) => { const p = porFim.get(String(c.telefone || "").slice(-8)); return p && pedidosDaConversa(c, [p]).length ? p : null; };
  return new Map(conversas.map((c) => [c.id, achar(c)]).filter(([, p]) => p));
}

const deHoje = (c, agora) => !!c.ultima_msg_em && mesmoDia(new Date(c.ultima_msg_em), agora);
/** Alguém da loja precisa agir: o cliente espera resposta ou o robô pediu ajuda. */
export const precisaDeVoce = (c, agora) => !concluida(c) && (esperaEmMinutos(c, agora) != null || !!c.precisa_equipe);

/** Os números do topo, que também filtram a lista: [id, passa(conversa, agora, pedido)]. */
export const FAIXAS = {
  todas: () => true,
  voce: (c, agora) => precisaDeVoce(c, agora),
  robo: (c, agora) => deHoje(c, agora) && !concluida(c) && !precisaDeVoce(c, agora) && !atendenteAssumiu(c, agora),
  pedidos: (c, agora, pedido) => !!pedido,
};

/** A lista em grupos: quem precisa da loja (a maior espera primeiro), o que anda hoje, o que terminou hoje e os outros dias. */
export function agrupar(conversas, emAndamento, agora = new Date()) {
  const grupos = [["Precisa de você", []], ["Em andamento", []], ["Concluídas hoje", []], ["Outros dias", []]];
  for (const c of conversas) {
    const qual = precisaDeVoce(c, agora) ? 0 : concluida(c) ? (deHoje(c, agora) ? 2 : 3) : deHoje(c, agora) || emAndamento.has(c.id) ? 1 : 3;
    grupos[qual][1].push(c);
  }
  grupos[0][1].sort((a, b) => (esperaEmMinutos(b, agora) || 0) - (esperaEmMinutos(a, agora) || 0));
  return grupos.filter(([, l]) => l.length);
}

/** O canto da linha: quanto o cliente espera ou quando foi a última mensagem. `tom`: "passou" da meta ou "espera". */
export function tempoDaConversa(c, metaMin, agora = new Date()) {
  const espera = precisaDeVoce(c, agora) ? esperaEmMinutos(c, agora) : null;
  if (espera == null) return { texto: quando(c.ultima_msg_em, agora) };
  return { texto: espera < 1 ? "chegou agora" : `espera há ${formatarDuracao(espera)}`, tom: foraDaMeta(c, metaMin, agora) ? "passou" : "espera" };
}

/** Quem cuida, só quando há alguém: o robô é o normal e não precisa se repetir em toda linha. */
export function quemCuida(c, agora = new Date(), eu = "") {
  if (concluida(c)) return "";
  if (c.responsavel_nome) return c.responsavel_nome === eu ? "Com você" : `Com ${c.responsavel_nome}`;
  return atendenteAssumiu(c, agora) ? "Com a equipe" : "";
}

/** A linha de apoio: por que precisa de você, o pedido e quem cuida. */
export function apoioDaConversa(c, pedido, agora = new Date(), eu = "") {
  const motivo = c.precisa_equipe && !concluida(c) ? c.precisa_equipe_motivo || "Precisa da equipe" : "";
  return [motivo, pedido && `Pedido ${numeroPedidoDigitos(pedido)}, ${etapaDoPedido(pedido)[0].toLowerCase()}`, quemCuida(c, agora, eu)].filter(Boolean).join(". ");
}

const primeiroNome = (c) => { const n = String(c?.nome_preferido || c?.nome || "").trim().split(/\s+/)[0] || ""; return /^\p{L}{2,}$/u.test(n) ? n : ""; };
const SOBRE_O_PEDIDO = {
  1: (n) => `o pedido ${n} já chegou para a gente e vai entrar em preparo. Aviso você a cada passo.`,
  2: (n) => `o pedido ${n} está em preparo. Aviso você assim que ficar pronto.`,
  3: (n, p) => (p.status === "saiu_entrega" ? `o pedido ${n} já saiu para entrega.` : `o pedido ${n} está pronto.`),
};
/** Um começo de resposta para quem espera. Texto pronto, sem IA e sem custo; só sai se a pessoa usar e enviar. */
export function respostaSugerida(c, pedido, agora = new Date()) {
  if (!c || !precisaDeVoce(c, agora)) return "";
  const nome = primeiroNome(c);
  const oi = nome ? `Oi, ${nome}!` : "Oi!";
  if (c.motivo === "reclamacao" || /nota [12]\b/i.test(c.precisa_equipe_motivo || "")) return `${oi} Sinto muito pelo que aconteceu. Me conte o que houve, que eu resolvo com você agora.`;
  const sobre = pedido && SOBRE_O_PEDIDO[etapaDoPedido(pedido)[1]];
  if (sobre) { const t = sobre(numeroPedidoDigitos(pedido), pedido); return `${oi} ${t[0].toUpperCase()}${t.slice(1)}`; }
  return c.precisa_equipe ? `${oi} Aqui é da equipe da loja. Como posso ajudar?` : "";
}

/** O que o cliente mais pede, pelos pedidos pagos: "X-Bacon e Batata grande". */
export function costumaPedir(pagos) {
  const soma = new Map();
  pagos.forEach((p) => (p.items || p.itens || []).forEach((i) => { const n = i.name || i.nome; if (n) soma.set(n, (soma.get(n) || 0) + (Number(i.quantity ?? i.qtd) || 1)); }));
  return [...soma].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([n]) => n).join(" e ");
}

/** Por nome, telefone ou número do pedido em andamento. */
export function procurar(conversas, busca, emAndamento = new Map()) {
  const q = busca.trim().toLowerCase();
  const dig = q.replace(/\D/g, "");
  return q ? conversas.filter((c) => nomeDe(c).toLowerCase().includes(q) || (dig && (String(c.telefone || "").includes(dig) || numeroPedidoDigitos(emAndamento.get(c.id)) === dig))) : conversas;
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

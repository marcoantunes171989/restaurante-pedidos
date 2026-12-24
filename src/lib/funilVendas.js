// Funil de vendas simplificado: colunas, 1ª mensagem e leitura da lista. Sem rede e sem banco.
import { nomeAmigavel, variantesTelefone } from "../../supabase/functions/whatsapp-evolution/agenteVendas.js";

export const COLUNAS = [
  { id: "para_contatar", titulo: "Para contatar", dica: "Toque para enviar a mensagem", quem: "voce", estados: ["para_contatar", "a_contatar"] },
  { id: "contatado", titulo: "Contato enviado", dica: "Aguardando resposta", quem: "voce", estados: ["contatado"] },
  { id: "apresentado", titulo: "Cliente respondeu", dica: "Conversa iniciada", quem: "robo", estados: ["apresentado", "parado"] },
  { id: "horario", titulo: "Interessado", dica: "Perguntas e horário", quem: "robo", estados: ["nome", "cidade", "segmento", "mesas", "canais", "sistema", "horario"] },
  { id: "agendado", titulo: "Apresentação marcada", dica: "Com data e hora", quem: "robo", estados: ["agendado"] },
  { id: "humano", titulo: "Precisa de você", dica: "O robô não responde", quem: "voce", estados: ["humano"] },
  { id: "proposta", titulo: "Proposta", dica: "Depois da apresentação", quem: "voce", estados: ["realizado", "proposta"] },
];
/** Colunas para onde dá para mover à mão ("agendado" depende da agenda). */
export const DESTINOS = COLUNAS.filter((c) => c.id !== "agendado");
export const colunaDoEstado = (estado) => COLUNAS.find((c) => c.estados.includes(estado))?.id || null;

export const SEGMENTOS = ["Pizzaria", "Lanchonete", "Hamburgueria", "Restaurante", "Marmitaria", "Bar", "Cafeteria", "Sorveteria ou açaí"];

const sem = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** DDD + número, sem 55; "" se não parecer telefone. */
export function limparTelefone(valor) {
  let d = String(valor || "").replace(/\D/g, "");
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) d = d.slice(2);
  return d.length === 10 || d.length === 11 ? d : "";
}
/** Fixo tem 8 dígitos depois do DDD: pode não ter WhatsApp. */
export const ehFixo = (tel) => limparTelefone(tel).length === 10;
export const formatarTelefone = (tel) => {
  const t = limparTelefone(tel);
  return t ? `(${t.slice(0, 2)}) ${t.slice(2, -4)}-${t.slice(-4)}` : String(tel || "");
};

const GANCHOS = [
  [/pizz/, "No Pedido Prime, um atendente com IA tira dúvidas do cardápio e anota o pedido pelo WhatsApp da pizzaria."],
  [/hamburg|burg|lanch|pastel/, "O Pedido Prime junta delivery, balcão, mesas e caixa em um só sistema, com atendente de IA no WhatsApp."],
  [/marmit|restaurante|self/, "O Pedido Prime recebe os pedidos do WhatsApp e das mesas e manda tudo direto para a cozinha."],
  [/\bbar\b|chope|espet/, "O Pedido Prime controla mesas e comandas, e o cliente pode pedir pelo QR Code sem chamar o garçom."],
  [/caf|padar|sorvet|acai/, "O Pedido Prime organiza balcão, mesas e encomendas pelo WhatsApp em um só sistema."],
];
const GANCHO_GERAL = "O Pedido Prime junta pedidos do WhatsApp, mesas, cozinha, caixa e nota fiscal em um só sistema.";

/** 1ª mensagem, para a pessoa revisar e enviar. `destaque`: um fato do negócio ("vocês têm mais de 45 sabores"). */
export function primeiraMensagem({ nome, estabelecimento, cidade, segmento, destaque }) {
  const oi = nome ? `Olá, ${String(nome).trim()}!` : `Olá, pessoal da ${nomeAmigavel(estabelecimento)}!`;
  const local = sem(cidade).trim() === "guararapes" ? "aqui de Guararapes" : "de Guararapes";
  const fato = String(destaque || "").trim().replace(/[.!]+$/, "").replace(/^vi que\s+/i, "");
  const gancho = GANCHOS.find(([re]) => re.test(sem(`${segmento || ""} ${estabelecimento || ""}`)))?.[1] || GANCHO_GERAL;
  return [
    `${oi} Sou o Marco Antônio, consultor de automação comercial ${local}.`,
    fato ? `Vi que ${fato}.` : "",
    gancho,
    "Posso te mostrar em uma apresentação online? Se não tiver interesse, é só avisar que não escrevo mais.",
  ].filter(Boolean).join(" ");
}

export const linkWhatsApp = (telefone, texto) => `https://wa.me/55${limparTelefone(telefone)}?text=${encodeURIComponent(texto || "")}`;

const CABECALHO = { estabelecimento: /estabelec|empresa|^nome$|loja/, telefone: /telefone|whats|celular|fone/, cidade: /cidade|munic/, segmento: /segment|tipo/, destaque: /destaque|observ|fato/ };
const ORDEM = ["estabelecimento", "telefone", "cidade", "segmento", "destaque"];

/**
 * Lista colada ou CSV, uma linha por cliente, separada por ";" ou tabulação:
 * estabelecimento; telefone; cidade; segmento; destaque. A 1ª linha pode ser o cabeçalho.
 */
export function lerLista(texto) {
  const linhas = String(texto || "").replace(/^\uFEFF/, "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
    .map((l) => l.split(/;|\t/).map((c) => c.trim().replace(/^"(.*)"$/, "$1")));
  if (!linhas.length) return { itens: [], erros: [] };
  let posicoes = Object.fromEntries(ORDEM.map((c, i) => [c, i]));
  const topo = linhas[0].map(sem);
  if (topo.some((c) => CABECALHO.telefone.test(c)) && !linhas[0].some((c) => limparTelefone(c))) {
    posicoes = Object.fromEntries(ORDEM.map((c) => [c, topo.findIndex((t) => CABECALHO[c].test(t))]));
    linhas.shift();
  }
  const itens = []; const erros = []; const vistos = new Set();
  for (const l of linhas) {
    const item = Object.fromEntries(ORDEM.map((c) => [c, l[posicoes[c]] || ""]));
    item.telefone = limparTelefone(item.telefone);
    if (!item.estabelecimento || !item.telefone) { erros.push(`${l.join("; ")}: falta o nome ou o telefone com DDD`); continue; }
    if (vistos.has(item.telefone)) { erros.push(`${item.estabelecimento}: telefone repetido na lista`); continue; }
    vistos.add(item.telefone);
    itens.push(item);
  }
  return { itens, erros };
}

// ── Conversas do funil: a mesma regra do servidor (donoDaConversa em agente.js) ──
const variantes = (tel) => { const t = limparTelefone(tel); return t ? variantesTelefone(t) : []; };
const ehDoLead = (lead, c) => Boolean((lead.perfil?.jid && c.jid === lead.perfil.jid)
  || variantes(lead.telefone).includes(limparTelefone(c.telefone)));
export const emDemonstracao = (lead, agora = new Date()) => Boolean(lead.perfil?.demo_ate && new Date(lead.perfil.demo_ate) > agora);
export const foiIniciado = (lead) => !["para_contatar", "a_contatar", "encerrado"].includes(lead.estado);

/** Conversa do cliente: primeiro pelo endereço guardado; sem ele, pelo telefone (a mais recente). */
export function conversaDoCliente(lead, conversas) {
  const pelaChave = lead.perfil?.jid && conversas.find((c) => c.jid === lead.perfil.jid);
  return pelaChave || conversas.filter((c) => ehDoLead(lead, c)).sort((a, b) => String(b.ultima_msg_em).localeCompare(String(a.ultima_msg_em)))[0] || null;
}
/** Conversas que saem do Atendimento: quem já foi iniciado no funil, menos quem está em demonstração. */
export function idsDoFunil(leads, conversas, agora = new Date()) {
  const ativos = leads.filter((l) => foiIniciado(l) && !emDemonstracao(l, agora));
  return new Set(conversas.filter((c) => ativos.some((l) => ehDoLead(l, c))).map((c) => c.id));
}

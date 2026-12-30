// CRM do WhatsApp — classificação de contatos e funil de novos clientes.
// Funções puras (sem rede): recebem as linhas de app_crm_whatsapp_contatos
// (migration 310) e devolvem etapa, funil, fila de abordagem e textos sugeridos.
// A mensagem NUNCA sai sozinha: a equipe revisa e envia contato a contato.

export const DIA_MS = 86400000;

export const ETAPAS = [
  { id: "novo", rotulo: "Novo contato", grupo: "lead", cor: "bg-[rgba(1,46,70,0.08)] text-[#012E46]", dica: "Chamou no WhatsApp e ainda não pediu." },
  { id: "interessado", rotulo: "Interessado", grupo: "lead", cor: "bg-[rgba(243,133,37,0.15)] text-[#8A4A10]", dica: "Abriu o cardápio ou está conversando, mas não pediu." },
  { id: "frio", rotulo: "Esfriou", grupo: "lead", cor: "bg-[rgba(59,91,122,0.12)] text-[#3B5B7A]", dica: "Lead sem interação há 15 dias ou mais." },
  { id: "primeira_compra", rotulo: "Primeira compra", grupo: "cliente", cor: "bg-[rgba(94,140,49,0.15)] text-[#3F6420]", dica: "Fez 1 pedido: hora de fidelizar." },
  { id: "recorrente", rotulo: "Recorrente", grupo: "cliente", cor: "bg-[rgba(94,140,49,0.15)] text-[#3F6420]", dica: "Pediu 2 vezes ou mais." },
  { id: "vip", rotulo: "VIP", grupo: "cliente", cor: "bg-[rgba(122,59,105,0.14)] text-[#7A3B69]", dica: "Muitos pedidos ou alto valor acumulado." },
  { id: "inativo", rotulo: "Inativo", grupo: "cliente", cor: "bg-[rgba(200,30,74,0.1)] text-[#C81E4A]", dica: "Já comprou, mas sumiu." },
  { id: "perdido", rotulo: "Perdido", grupo: "perdido", cor: "bg-[rgba(1,46,70,0.06)] text-[var(--pp-text-muted)]", dica: "Marcado pela equipe: não vai comprar." },
];
export const ETAPA_POR_ID = Object.fromEntries(ETAPAS.map((e) => [e.id, e]));

/**
 * Contatos do CRM da loja. Quem está só no Funil de vendas do Pedido Prime (funil "captacao") fica de fora;
 * quem também compra na loja aparece como cliente dela, sem a etapa do funil.
 */
export const contatosDaLoja = (contatos) => (Array.isArray(contatos) ? contatos : [])
  .filter((c) => c.funil !== "captacao" || Number(c.pedidos_qtd) > 0)
  .map((c) => (c.funil === "captacao" ? { ...c, funil: "loja", etapa_manual: null } : c));

export const ORIGENS = [
  { id: "instagram", rotulo: "Instagram" }, { id: "indicacao", rotulo: "Indicação" }, { id: "cardapio", rotulo: "Cardápio digital" },
  { id: "google", rotulo: "Google" }, { id: "balcao", rotulo: "Balcão" }, { id: "evento", rotulo: "Evento" }, { id: "outro", rotulo: "Outro" },
];
export const TAGS_SUGERIDAS = ["Empresa", "Indicação", "Aniversariante", "Reclamou", "Elogiou", "Delivery", "Retirada"];

export const REGRAS_PADRAO = {
  inativoDias: 30,      // cliente sem pedido há tantos dias
  frioDias: 15,         // lead sem interação há tantos dias
  vipPedidos: 5,        // ou
  vipValor: 500,        // total acumulado (R$)
  intervaloAbordagemDias: 3, // não sugerir quem a loja já procurou há pouco
};

const ms = (iso) => (iso ? new Date(iso).getTime() : 0);

/** DDD + número, sem 55 (mesma chave da migration 310). */
export function chaveTelefone(valor) {
  const d = String(valor ?? "").replace(/\D/g, "");
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) return d.slice(2);
  return d.length === 10 || d.length === 11 ? d : null;
}
export const telefoneWhats = (chave) => `55${chave}`;

export function nomeDoContato(c) {
  return c?.nome_preferido || c?.nome_pedido || c?.nome || "";
}
export function primeiroNome(c) {
  const n = nomeDoContato(c).trim().split(/\s+/)[0] || "";
  return n.charAt(0).toUpperCase() + n.slice(1).toLowerCase();
}

/**
 * Etapa AUTOMÁTICA (pelo que o contato fez). `etapa_manual` da equipe vence.
 * Retorna { etapa, auto, motivo }.
 */
export function classificarContato(c, agora = new Date(), regras = REGRAS_PADRAO) {
  const r = { ...REGRAS_PADRAO, ...regras };
  const t = agora.getTime();
  const qtd = Number(c?.pedidos_qtd) || 0;
  const total = Number(c?.pedidos_total) || 0;
  const diasUltimoPedido = c?.ultimo_pedido_em ? Math.floor((t - ms(c.ultimo_pedido_em)) / DIA_MS) : null;
  const ultimaInteracao = Math.max(ms(c?.ultima_msg_em), ms(c?.link_aberto_em), ms(c?.contato_desde));
  const diasSemInteracao = ultimaInteracao ? Math.floor((t - ultimaInteracao) / DIA_MS) : null;

  let auto;
  if (qtd > 0) {
    if (diasUltimoPedido !== null && diasUltimoPedido >= r.inativoDias) auto = { etapa: "inativo", motivo: `Último pedido há ${diasUltimoPedido} dias.` };
    else if (qtd >= r.vipPedidos || total >= r.vipValor) auto = { etapa: "vip", motivo: `${qtd} pedidos · R$ ${total.toFixed(2).replace(".", ",")} acumulados.` };
    else if (qtd >= 2) auto = { etapa: "recorrente", motivo: `${qtd} pedidos.` };
    else auto = { etapa: "primeira_compra", motivo: "Fez o primeiro pedido." };
  } else if (diasSemInteracao !== null && diasSemInteracao >= r.frioDias) {
    auto = { etapa: "frio", motivo: `Sem interação há ${diasSemInteracao} dias.` };
  } else if (c?.link_aberto_em && (!c.link_enviado_em || ms(c.link_aberto_em) >= ms(c.link_enviado_em))) {
    auto = { etapa: "interessado", motivo: "Abriu o cardápio e não finalizou pedido." };
  } else if (c?.ultima_direcao === "entrada" && c?.ultima_msg_em && c?.link_enviado_em) {
    auto = { etapa: "interessado", motivo: "Respondeu depois de receber o link." };
  } else {
    auto = { etapa: "novo", motivo: c?.link_enviado_em ? "Recebeu o link e ainda não abriu." : "Ainda não recebeu o link do cardápio." };
  }

  if (c?.etapa_manual && ETAPA_POR_ID[c.etapa_manual]) {
    return { etapa: c.etapa_manual, auto: false, motivo: `Definida pela equipe (automático: ${ETAPA_POR_ID[auto.etapa].rotulo}).` };
  }
  return { ...auto, auto: true };
}

export const ehLead = (etapa) => ETAPA_POR_ID[etapa]?.grupo === "lead";
export const ehCliente = (etapa) => ETAPA_POR_ID[etapa]?.grupo === "cliente";

/** Enriquece cada linha com a etapa e dados derivados. */
export function classificarTodos(contatos, agora = new Date(), regras) {
  return (Array.isArray(contatos) ? contatos : []).map((c) => {
    const k = classificarContato(c, agora, regras);
    return { ...c, etapa: k.etapa, etapaAuto: k.auto, etapaMotivo: k.motivo };
  });
}

/**
 * "Para abordar": quem a equipe deveria procurar agora.
 *  • próximo contato agendado que já venceu; ou
 *  • lead interessado/frio, ou cliente inativo/primeira compra parada;
 *  sempre sem "não contatar", sem perdido e sem contato da loja nos últimos dias.
 */
export function paraAbordar(c, agora = new Date(), regras = REGRAS_PADRAO) {
  const r = { ...REGRAS_PADRAO, ...regras };
  if (c.nao_contatar || c.etapa === "perdido") return null;
  const t = agora.getTime();
  if (c.proximo_contato_em && ms(c.proximo_contato_em) <= t) return { motivo: "Retorno agendado venceu.", prioridade: 0 };
  const procuradoHa = c.ultima_direcao === "saida" && c.ultima_msg_em ? (t - ms(c.ultima_msg_em)) / DIA_MS : Infinity;
  if (procuradoHa < r.intervaloAbordagemDias) return null;
  if (c.proximo_contato_em) return null; // já tem retorno marcado no futuro
  if (c.etapa === "interessado") return { motivo: "Viu o cardápio e não pediu.", prioridade: 1 };
  if (c.etapa === "primeira_compra" && c.ultimo_pedido_em && (t - ms(c.ultimo_pedido_em)) / DIA_MS >= 7) return { motivo: "Comprou uma vez: convide para voltar.", prioridade: 2 };
  if (c.etapa === "inativo") return { motivo: "Cliente sumiu: reative.", prioridade: 3 };
  if (c.etapa === "frio") return { motivo: "Lead esfriou: última tentativa.", prioridade: 4 };
  return null;
}

export function filaAbordagem(contatos, agora = new Date(), regras) {
  return contatos
    .map((c) => ({ c, a: paraAbordar(c, agora, regras) }))
    .filter((x) => x.a)
    .sort((x, y) => x.a.prioridade - y.a.prioridade || (Number(y.c.pedidos_total) || 0) - (Number(x.c.pedidos_total) || 0))
    .map((x) => ({ ...x.c, abordar: x.a }));
}

/** Números do topo do CRM e contagem por etapa. */
export function resumoFunil(contatos) {
  const porEtapa = Object.fromEntries(ETAPAS.map((e) => [e.id, 0]));
  const receita = Object.fromEntries(ETAPAS.map((e) => [e.id, 0]));
  for (const c of contatos) {
    if (porEtapa[c.etapa] === undefined) continue;
    porEtapa[c.etapa] += 1;
    receita[c.etapa] += Number(c.pedidos_total) || 0;
  }
  const leads = ETAPAS.filter((e) => e.grupo === "lead").reduce((s, e) => s + porEtapa[e.id], 0);
  const clientes = ETAPAS.filter((e) => e.grupo === "cliente").reduce((s, e) => s + porEtapa[e.id], 0);
  // Conversão: de quem já falou com a loja (lead + cliente), quantos compraram.
  const base = leads + clientes + porEtapa.perdido;
  return { porEtapa, receita, leads, clientes, total: contatos.length, conversao: base ? clientes / base : 0 };
}

export function filtrarContatos(contatos, { etapa = "todas", busca = "", tag = "", soAbordar = false, origem = "", funil = "" } = {}) {
  const q = busca.trim().toLowerCase();
  const dig = q.replace(/\D/g, "");
  return contatos.filter((c) => {
    if (funil && (c.funil || "loja") !== funil) return false;
    if (soAbordar && !c.abordar) return false;
    if (etapa !== "todas" && c.etapa !== etapa) return false;
    if (tag && !(c.tags || []).some((t) => t.toLowerCase() === tag.toLowerCase())) return false;
    if (origem && c.origem_aquisicao !== origem) return false;
    if (!q) return true;
    return nomeDoContato(c).toLowerCase().includes(q) || (dig && String(c.telefone || "").includes(dig))
      || (c.tags || []).some((t) => t.toLowerCase().includes(q));
  });
}

/** Texto inicial sugerido por etapa — a equipe revisa antes de enviar. */
export function mensagemSugerida(c, { loja = "nossa loja", link = "" } = {}) {
  const nome = primeiroNome(c);
  const oi = nome ? `Oi, ${nome}!` : "Oi!";
  const cardapio = link ? `\n\nÉ só pedir por aqui: ${link}` : "";
  switch (c.etapa) {
    case "interessado":
      return `${oi} Aqui é da ${loja}. Vi que você deu uma olhada no nosso cardápio. Posso te ajudar a escolher ou tirar alguma dúvida?${cardapio}`;
    case "primeira_compra":
      return `${oi} Aqui é da ${loja}. Como foi o seu pedido? Se gostou, da próxima vez é só chamar por aqui que a gente agiliza.${cardapio}`;
    case "inativo":
      return `${oi} Aqui é da ${loja}. Faz um tempinho que você não pede e sentimos sua falta! Quer ver o que tem de novo hoje?${cardapio}`;
    case "frio":
      return `${oi} Aqui é da ${loja}. Passando para saber se ainda posso te ajudar com algum pedido. Qualquer coisa é só falar!${cardapio}`;
    case "vip":
      return `${oi} Aqui é da ${loja}. Você é um dos nossos melhores clientes e queremos agradecer! Se precisar de algo, é só chamar.${cardapio}`;
    case "recorrente":
      return `${oi} Aqui é da ${loja}. Quer repetir o seu pedido de sempre hoje?${cardapio}`;
    default:
      return `${oi} Aqui é da ${loja}. Como posso te ajudar?${cardapio}`;
  }
}

/** Dias desde uma data → texto curto. */
export function haQuanto(iso, agora = new Date()) {
  if (!iso) return "";
  const d = Math.floor((agora.getTime() - ms(iso)) / DIA_MS);
  if (d <= 0) return "hoje";
  if (d === 1) return "ontem";
  if (d < 30) return `há ${d} dias`;
  const m = Math.floor(d / 30);
  return m === 1 ? "há 1 mês" : `há ${m} meses`;
}

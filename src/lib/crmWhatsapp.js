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
  { id: "apresentacao", rotulo: "Apresentação", grupo: "captacao", cor: "bg-[rgba(1,46,70,0.08)] text-[#012E46]", dica: "Recebeu a apresentação do Pedido Prime e ainda não respondeu." },
  { id: "aguardando_retorno", rotulo: "Aguardando retorno", grupo: "captacao", cor: "bg-[rgba(59,91,122,0.12)] text-[#3B5B7A]", dica: "Sem resposta há 1 dia ou pediu para falar depois." },
  { id: "sem_interesse", rotulo: "Sem interesse", grupo: "captacao", cor: "bg-[rgba(200,30,74,0.1)] text-[#C81E4A]", dica: "Recusou ou pediu para parar: não contatar mais." },
  { id: "perdido", rotulo: "Perdido", grupo: "perdido", cor: "bg-[rgba(1,46,70,0.06)] text-[var(--pp-text-muted)]", dica: "Marcado pela equipe: não vai comprar." },
];
// Dois funis na mesma tela: clientes da loja e captação (divulgação do Pedido Prime).
export const FUNIS = [
  { id: "loja", rotulo: "Clientes da loja", etapas: ["novo", "interessado", "frio", "primeira_compra", "recorrente", "vip", "inativo", "perdido"] },
  { id: "captacao", rotulo: "Captação Pedido Prime", etapas: ["apresentacao", "interessado", "aguardando_retorno", "sem_interesse"] },
];
export const etapasDoFunil = (funil) => (FUNIS.find((f) => f.id === funil) || FUNIS[0]).etapas.map((id) => ETAPA_POR_ID[id]);
export const ETAPA_POR_ID = Object.fromEntries(ETAPAS.map((e) => [e.id, e]));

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
  if (c?.funil === "captacao") return classificarCaptacao(c, t, r);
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

// Funil de captação: a etapa vem do servidor (apresentação → resposta). Só "aguardando retorno"
// também é automática: apresentação sem resposta há 1 dia ou mais.
function classificarCaptacao(c, t, r) {
  const e = c.etapa_manual && ETAPA_POR_ID[c.etapa_manual]?.grupo === "captacao" ? c.etapa_manual : c.etapa_manual === "interessado" ? "interessado" : "apresentacao";
  if (c.nao_contatar || e === "sem_interesse") return { etapa: "sem_interesse", auto: false, motivo: "Recusou ou pediu para não receber mais mensagens." };
  if (e === "apresentacao") {
    const desde = c.apresentado_em ? Math.floor((t - ms(c.apresentado_em)) / DIA_MS) : 0;
    if (c.ultima_direcao !== "entrada" && desde >= (r.retornoCaptacaoDias ?? 1)) return { etapa: "aguardando_retorno", auto: true, motivo: `Apresentação enviada há ${desde} dia(s) e sem resposta.` };
    return { etapa: "apresentacao", auto: true, motivo: "Apresentação enviada: aguardando a primeira resposta." };
  }
  const motivos = { interessado: "Respondeu com interesse: combine a demonstração.", aguardando_retorno: "Pediu para falar depois ou sumiu." };
  return { etapa: e, auto: true, motivo: motivos[e] || "" };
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
  if (c.nao_contatar || c.etapa === "perdido" || c.etapa === "sem_interesse") return null;
  const t = agora.getTime();
  if (c.proximo_contato_em && ms(c.proximo_contato_em) <= t) return { motivo: "Retorno agendado venceu.", prioridade: 0 };
  const procuradoHa = c.ultima_direcao === "saida" && c.ultima_msg_em ? (t - ms(c.ultima_msg_em)) / DIA_MS : Infinity;
  if (procuradoHa < r.intervaloAbordagemDias) return null;
  if (c.proximo_contato_em) return null; // já tem retorno marcado no futuro
  if (c.funil === "captacao") {
    if (c.etapa === "interessado") return { motivo: "Interessado no Pedido Prime: combine a demonstração.", prioridade: 0 };
    if (c.etapa === "aguardando_retorno") return { motivo: "Sem resposta: faça uma nova tentativa.", prioridade: 2 };
    return null;
  }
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
  if (c.funil === "captacao") {
    const pp = "*Pedido Prime*";
    if (c.etapa === "interessado") return `${oi} Aqui é do ${pp}. Vi que você tem interesse — vamos marcar uma demonstração rápida? Qual o melhor dia e horário para você?`;
    if (c.etapa === "aguardando_retorno") return `${oi} Aqui é do ${pp}. Passando só para saber se ainda faz sentido conhecer o sistema. Se preferir, volto a falar em outro dia — é só me dizer.`;
    return `${oi} Aqui é do ${pp}. Posso te mostrar como funciona em poucos minutos?`;
  }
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

/** Números do funil de captação (só contatos do funil "captacao"). */
export function resumoCaptacao(contatos) {
  const c = contatos.filter((x) => x.funil === "captacao");
  const n = (id) => c.filter((x) => x.etapa === id).length;
  const total = c.length;
  const respondeu = c.filter((x) => x.etapa === "interessado" || x.etapa === "sem_interesse" || (x.etapa === "aguardando_retorno" && x.etapaAuto === false)).length;
  return {
    total, apresentacao: n("apresentacao"), aguardando: n("aguardando_retorno"), interessado: n("interessado"), semInteresse: n("sem_interesse"),
    taxaResposta: total ? respondeu / total : 0, taxaInteresse: total ? n("interessado") / total : 0,
  };
}

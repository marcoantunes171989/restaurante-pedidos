// Funil de vendas simplificado: colunas, 1ª mensagem e leitura da lista. Sem rede e sem banco.
import { nomeAmigavel, variantesTelefone } from "../../supabase/functions/whatsapp-evolution/agenteVendas.js";
import { estaNaLoja } from "../../supabase/functions/whatsapp-evolution/assunto.js";
import { mensagemDoSite } from "../../supabase/functions/whatsapp-evolution/linkVendas.js";
import { encerradoPorSilencio, situacaoRetorno, textoRetorno, RETORNO_MANUAL } from "../../supabase/functions/whatsapp-evolution/retornoFunil.js";

export const COLUNAS = [
  { id: "para_contatar", titulo: "Novos contatos", dica: "Envie a primeira mensagem", quem: "voce", estados: ["para_contatar", "a_contatar"] },
  { id: "contatado", titulo: "Aguardando resposta", dica: "Mensagem enviada", quem: "robo", estados: ["contatado"] },
  { id: "apresentado", titulo: "Em conversa", dica: "O robô está conversando", quem: "robo", estados: ["apresentado", "parado"] },
  { id: "horario", titulo: "Interessados", dica: "Perguntas e horário", quem: "robo", estados: ["nome", "cidade", "segmento", "mesas", "canais", "sistema", "horario"] },
  { id: "agendado", titulo: "Apresentação marcada", dica: "O robô envia o lembrete", quem: "robo", estados: ["agendado"] },
  { id: "humano", titulo: "Sua vez", dica: "Assuma a conversa", quem: "voce", estados: ["humano"] },
  { id: "proposta", titulo: "Em negociação", dica: "Proposta e fechamento", quem: "voce", estados: ["realizado", "proposta"] },
  { id: "convertido", titulo: "Venda fechada", dica: "Virou cliente", quem: "ganho", estados: ["convertido"] },
  { id: "encerrado", titulo: "Sem interesse", dica: "Recusou ou não respondeu", quem: "fim", estados: ["encerrado"] },
];
/** Colunas para onde dá para mover à mão ("agendado" depende da agenda). */
export const DESTINOS = COLUNAS.filter((c) => c.id !== "agendado");
export const MOTIVOS_PERDA = ["Preço", "Já usa outro sistema", "Fechou com outro", "Não é o momento", "Só queria informação", "Não respondeu", "Sem interesse"];
/** Escolher este motivo também bloqueia o número: ninguém mais escreve para ele. */
export const MOTIVO_BLOQUEIO = "Pediu para não receber contato";
/** Apresentação ainda aberta deste cliente: { ...agendamento, passou } ou null. */
export function apresentacaoAberta(lead, agenda, agora = new Date()) {
  const a = (agenda || []).find((x) => x.lead_id === lead.id && ["marcado", "confirmado"].includes(x.status));
  return a ? { ...a, passou: new Date(a.inicio) <= agora } : null;
}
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

export const formatarCnpj = (c) => String(c || "").replace(/^(.{2})(.{3})(.{3})(.{4})(.{2})$/, "$1.$2.$3/$4-$5");

// 1ª mensagem, curta: cada cliente recebe uma combinação própria (abertura + pergunta do segmento + quem é e convite + saída).
// {aqui} vira "aí na Pizzaria X" quando a abertura usa o nome da pessoa.
const PERGUNTAS_SEGMENTO = [
  [/pizz/, ["Sexta e sábado à noite, como vocês dão conta de tanto pedido no WhatsApp {aqui}?", "Os pedidos de pizza {aqui} chegam mais pelo WhatsApp, pelo telefone ou no balcão?", "Quando a noite aperta {aqui}, quem fica respondendo o WhatsApp?"]],
  [/hamburg|burg|lanch|pastel/, ["Na hora do movimento {aqui}, quem responde o WhatsApp enquanto a chapa está cheia?", "Os pedidos do balcão, das mesas e do WhatsApp {aqui} caem todos no mesmo lugar?", "Como vocês organizam os pedidos {aqui} quando a casa enche?"]],
  [/marmit|restaurante|self/, ["Na hora do almoço {aqui}, como vocês dão conta das mesas e do WhatsApp ao mesmo tempo?", "Como o pedido da mesa chega na cozinha {aqui}: no papel, no grito ou por sistema?", "Como vocês fecham o caixa {aqui} no fim do dia: caderno, planilha ou sistema?"]],
  [/\bbar\b|chope|espet|boteco/, ["Com a casa cheia {aqui}, como vocês controlam as mesas e as comandas?", "Na hora de fechar a conta {aqui}, dá para dividir rapidinho ou vira confusão?", "Hoje as comandas {aqui} são no papel ou já usam algum sistema?"]],
  [/caf|padar|sorvet|acai|confeit/, ["Nos dias corridos {aqui}, como vocês organizam o balcão e o WhatsApp?", "As encomendas {aqui} ficam anotadas no caderno, no WhatsApp ou em algum sistema?", "Como vocês controlam pedidos e estoque {aqui} hoje?"]],
];
const PERGUNTAS_GERAIS = ["Vocês controlam pedidos, mesas e caixa {aqui} em um sistema só?", "Quem responde o WhatsApp {aqui} quando o movimento aperta?", "O que mais dá trabalho no dia a dia {aqui}: os pedidos, o caixa ou o estoque?"];
const SOBRE = [
  "Sou o Marco Antônio, do Pedido Prime: WhatsApp com IA, mesas e caixa em um só sistema. Quer ver funcionando?",
  "Sou o Marco Antônio, do Pedido Prime: a IA atende no WhatsApp e o pedido já vai para a cozinha. Quer ver?",
  "Aqui é o Marco Antônio, do Pedido Prime, sistema para WhatsApp, mesas e caixa. Topa conhecer?",
];
// Avisar aqui quem responde deixa o robô seguir a conversa sem precisar se apresentar depois.
export const avisaAssistente = (texto) => /assistente virtual/i.test(texto || "");
const SAIDAS = [
  "Meu assistente virtual responde por aqui. Sem interesse? Me avisa e não escrevo mais.",
  "Meu assistente virtual te responde. Se não quiser, é só avisar que não escrevo mais.",
  "Quem responde é meu assistente virtual. Sem interesse? Avisa que não escrevo mais.",
];
// Modelos longos, usados até 24/12/2026: o cartão que ainda guarda um deles recebe o texto curto.
const SOBRE_ANTIGOS = [
  "Sou o Marco Antônio, do Pedido Prime. É um sistema que junta WhatsApp com atendente de IA, delivery, balcão, mesas, cozinha, caixa e nota fiscal no mesmo lugar.",
  "Aqui é o Marco Antônio, do Pedido Prime. Nosso sistema atende no WhatsApp com IA, anota o pedido, manda para a cozinha e já registra no caixa.",
  "Meu nome é Marco Antônio e trabalho com o Pedido Prime, um sistema completo para quem vende comida: pedidos, mesas, cozinha, estoque, caixa e nota fiscal, com IA respondendo no WhatsApp.",
];
const CONVITES_ANTIGOS = ["Posso te mostrar funcionando, online e sem compromisso?", "Quer ver funcionando em uma apresentação online?", "Topa conhecer em uma apresentação online?"];
const MASCULINO = /^(bar|restaurante|cafe|boteco|bistro|emporio|espetinho|espeto|acougue|quiosque|trailer|disk|rei|recanto|rancho|buteco|cantinho|ponto|mercado|self)\b/;
const FEMININO = /^(pizzaria|lanchonete|hamburgueria|marmitaria|padaria|cafeteria|sorveteria|churrascaria|cantina|pastelaria|choperia|espetaria|casa|adega|doceria|confeitaria|esfiharia|esfiha|acaiteria|petiscaria|panificadora|rotisseria|temakeria|cozinha)\b/;
const artigo = (nome) => (MASCULINO.test(sem(nome)) ? "o" : FEMININO.test(sem(nome)) ? "a" : "");
const semente = (s) => [...String(s || "")].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

/** 1ª mensagem, para a pessoa revisar e enviar. `destaque`: um fato do negócio. `versao`: pede outro texto para o mesmo cliente. */
export function primeiraMensagem({ nome, estabelecimento, segmento, telefone, destaque }, versao = 0) {
  const casa = nomeAmigavel(estabelecimento);
  const pessoa = String(nome || "").trim().split(/\s+/)[0];
  const n = semente(`${limparTelefone(telefone)}${casa}`);
  const um = (lista, passo) => lista[(Math.floor(n / passo) + versao) % lista.length];
  const art = artigo(casa);
  const aqui = pessoa && casa ? (art ? `aí n${art} ${casa}` : "aí") : "aí";
  const oi = pessoa ? `Oi, ${pessoa}, tudo bem?` : casa ? `Oi, ${art ? `pessoal d${art}` : "equipe"} ${casa}, tudo bem?` : "Oi, pessoal, tudo bem?";
  const fato = String(destaque || "").trim().replace(/[.!]+$/, "").replace(/^vi que\s+/i, "");
  const perguntas = PERGUNTAS_SEGMENTO.find(([re]) => re.test(sem(`${segmento || ""} ${estabelecimento || ""}`)))?.[1] || PERGUNTAS_GERAIS;
  return [
    `${oi}${n % 2 ? " 😊" : ""}`,
    `${fato ? `Vi que ${fato}. ` : ""}${um(perguntas, 1).replace("{aqui}", aqui)}`,
    um(SOBRE, 3),
    um(SAIDAS, 9),
  ].join("\n\n");
}
/** Texto guardado no cartão, a não ser que seja o modelo automático antigo. */
export const mensagemPronta = (lead) => {
  if (!lead.mensagem_inicial && lead.origem === "site") return mensagemDoSite(lead);
  const guardada = lead.mensagem_inicial;
  // Modelos automáticos antigos são refeitos; texto escrito à mão fica como está.
  const antiga = /consultor de automação comercial (aqui )?de Guararapes/.test(guardada || "")
    || (SOBRE_ANTIGOS.some((t) => guardada?.includes(t)) && (!avisaAssistente(guardada) || CONVITES_ANTIGOS.some((t) => guardada.includes(t))));
  return guardada && !antiga ? guardada : primeiraMensagem({ ...lead, destaque: lead.perfil?.destaque });
};
const ROTULOS_DADOS = [["cargo", "Cargo"], ["decisor", "Quem decide"], ["pedidos_dia", "Pedidos por dia"], ["funcionarios", "Equipe"], ["dificuldade", "Dificuldade"], ["horario_funcionamento", "Funcionamento"], ["nota_fiscal", "Nota fiscal"], ["equipamentos", "Equipamentos"], ["prazo", "Quando quer resolver"], ["observacoes", "Observações"]];
export const FORMAS_DE_AUTORIZAR = ["Ligação", "Visita", "Indicação aceita pela pessoa", "A pessoa pediu contato"];
/** Autorizou e está esperando o envio automático. */
export const naFila = (lead) => Boolean(lead.estado === "para_contatar" && lead.consentimento_em && lead.proxima_acao_em);
const diaMes = (d) => d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });
/** Linha do cartão sobre o retorno, ou "" (não está na sequência, ou o retorno está desligado). */
export function rotuloRetorno(lead, ativo) {
  const s = ativo && situacaoRetorno(lead);
  if (!s) return "";
  if (!s.automatico) return s.quando ? `Lembrar você em ${diaMes(s.quando)}` : `Encerra em ${diaMes(s.fim)}`;
  return s.quando ? `Retorno ${s.feitos + 1} de ${s.total} em ${diaMes(s.quando)}` : `Encerra em ${diaMes(s.fim)}`;
}
/** Texto pronto para quem não autorizou: sai só no clique. "" se não for a hora. */
export const retornoPronto = (lead) => (lead.estado === "contatado" && lead.motivo_equipe === RETORNO_MANUAL ? textoRetorno(lead, 0) : "");
/** O que o robô já descobriu, para mostrar na conversa: [rótulo, valor]. */
export function dadosColhidos(lead) {
  const p = lead.perfil || {};
  const simNao = (v) => (v === true ? "Sim" : v === false ? "Não" : null);
  return [["Contato", lead.nome], ["Veio por", p.canal], ["Mesas", lead.mesas ?? p.mesas_texto], ["Pedidos por link", lead.canais], ["Delivery", simNao(p.delivery)], ["iFood", simNao(p.ifood)], ["Usa hoje", lead.sistema_atual],
    ...ROTULOS_DADOS.map(([k, r]) => [r, p[k]])].filter(([, v]) => v != null && v !== "");
}

/** No celular abre direto o aplicativo: em tela instalada, o link wa.me pode parar em uma página em branco. */
export const linkAplicativo = (telefone, texto) => `whatsapp://send?phone=55${limparTelefone(telefone)}&text=${encodeURIComponent(texto || "")}`;
export const linkWhatsApp = (telefone, texto) => `https://wa.me/55${limparTelefone(telefone)}?text=${encodeURIComponent(texto || "")}`;

const CABECALHO = { estabelecimento: /estabelec|empresa|^nome$|loja/, telefone: /telefone|whats|celular|fone/, cidade: /cidade|munic/, segmento: /segment|tipo/, destaque: /destaque|observ|fato/, nome: /contato|respons|dono/ };
const ORDEM = ["estabelecimento", "telefone", "cidade", "segmento", "destaque", "nome"];

/**
 * Lista colada ou CSV, uma linha por cliente, separada por ";" ou tabulação:
 * estabelecimento; telefone; cidade; segmento; destaque; nome do contato. A 1ª linha pode ser o cabeçalho.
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
export { estaNaLoja };
export const emDemonstracao = (lead, agora = new Date()) => Boolean(lead.perfil?.demo_ate && new Date(lead.perfil.demo_ate) > agora);
export const foiIniciado = (lead) => encerradoPorSilencio(lead) || !["para_contatar", "a_contatar", "encerrado"].includes(lead.estado);

/** Conversa do cliente: primeiro pelo endereço guardado; sem ele, pelo telefone (a mais recente). */
export function conversaDoCliente(lead, conversas) {
  const pelaChave = lead.perfil?.jid && conversas.find((c) => c.jid === lead.perfil.jid);
  return pelaChave || conversas.filter((c) => ehDoLead(lead, c)).sort((a, b) => String(b.ultima_msg_em).localeCompare(String(a.ultima_msg_em)))[0] || null;
}
/** Conversas que saem do Atendimento: quem já foi iniciado no funil, menos quem está em demonstração ou falando de um pedido. */
export function idsDoFunil(leads, conversas, agora = new Date()) {
  const ativos = leads.filter((l) => foiIniciado(l) && !emDemonstracao(l, agora) && !estaNaLoja(l, agora));
  return new Set(conversas.filter((c) => ativos.some((l) => ehDoLead(l, c))).map((c) => c.id));
}

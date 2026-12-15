// Agente de vendas do Pedido Prime — regras PURAS (sem rede, sem banco).
//
// Conduz o possível cliente do primeiro contato até a apresentação marcada:
//   apresentação → nome do restaurante → cidade → como controla hoje → horário → marcado
// A Edge Function (agente.js) lê o lead, chama decidir()/proximaAcao() e grava o resultado.
// A tela usa as mesmas funções no simulador, então o que se testa é o que roda.
//
// Quem pode entrar: só quem ESCREVEU para o número, preencheu um formulário com aceite ou
// foi cadastrado com o consentimento registrado. Não há lista fria.

import { detectarOptOut } from "./crm.js";
import { classificarRespostaLead, textoApresentacao } from "./captacao.js";

export const FUSO = "America/Sao_Paulo";
// Brasília não tem horário de verão desde 2019: deslocamento fixo.
const DESLOCAMENTO = "-03:00";


export const ESTADOS = [
  { id: "a_contatar", rotulo: "Aguardando 1º contato" },
  { id: "apresentado", rotulo: "Apresentado" },
  { id: "nome", rotulo: "Perguntando o restaurante" },
  { id: "cidade", rotulo: "Perguntando a cidade" },
  { id: "sistema", rotulo: "Perguntando como controla hoje" },
  { id: "horario", rotulo: "Escolhendo o horário" },
  { id: "agendado", rotulo: "Apresentação marcada" },
  { id: "humano", rotulo: "Com a equipe" },
  { id: "realizado", rotulo: "Apresentação feita" },
  { id: "encerrado", rotulo: "Sem interesse" },
  { id: "parado", rotulo: "Voltar depois" },
];
export const ESTADO_POR_ID = Object.fromEntries(ESTADOS.map((e) => [e.id, e]));

// ── configuração ─────────────────────────────────────────────
export const CONFIG_PADRAO = {
  ativo: false,
  dias: [1, 2, 3, 4, 5], // 0 = domingo
  horarios: ["10:00", "14:00", "16:00"],
  duracao_min: 30,
  antecedencia_h: 3,
  dias_a_frente: 10,
  local: "Videochamada (a equipe envia o link por aqui)",
  apresentacao: "",
  sobre_produto: "",
  followup_horas: 24,
  max_followups: 2,
  limite_contato_dia: 20,
};

const inteiro = (v, min, max, padrao) => {
  const n = Math.trunc(Number(v));
  return v !== "" && v !== null && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : padrao;
};

export function sanearConfig(c = {}) {
  const P = CONFIG_PADRAO;
  const dias = [...new Set((Array.isArray(c.dias) ? c.dias : P.dias).map(Number))].filter((d) => d >= 0 && d <= 6).sort((a, b) => a - b);
  const horarios = [...new Set((Array.isArray(c.horarios) ? c.horarios : P.horarios).map((h) => String(h).trim()))]
    .filter((h) => /^([01]\d|2[0-3]):[0-5]\d$/.test(h)).sort().slice(0, 16);
  return {
    ativo: c.ativo === true,
    dias: dias.length ? dias : P.dias,
    horarios: horarios.length ? horarios : P.horarios,
    duracao_min: inteiro(c.duracao_min, 10, 240, P.duracao_min),
    antecedencia_h: inteiro(c.antecedencia_h, 0, 168, P.antecedencia_h),
    dias_a_frente: inteiro(c.dias_a_frente, 1, 60, P.dias_a_frente),
    local: String(c.local ?? P.local).trim().slice(0, 300) || P.local,
    apresentacao: String(c.apresentacao ?? "").trim().slice(0, 1500),
    sobre_produto: String(c.sobre_produto ?? "").trim().slice(0, 6000),
    followup_horas: inteiro(c.followup_horas, 2, 168, P.followup_horas),
    max_followups: inteiro(c.max_followups, 0, 3, P.max_followups),
    limite_contato_dia: inteiro(c.limite_contato_dia, 0, 50, P.limite_contato_dia),
  };
}

// ── datas e horários livres ──────────────────────────────────
const fmt = (opts) => new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, ...opts });
/** "AAAA-MM-DD" do instante no fuso de Brasília. */
export const diaLocal = (data) => new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit" }).format(data);
export const horaLocal = (data) => fmt({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(data);
/** Ex.: "quarta, 16/12 às 14:00". */
export function rotuloHorario(iso) {
  const d = new Date(iso);
  const semana = fmt({ weekday: "long" }).format(d).replace("-feira", "");
  return `${semana}, ${fmt({ day: "2-digit", month: "2-digit" }).format(d)} às ${horaLocal(d)}`;
}

/** Instantes (ISO) livres a partir de agora, respeitando antecedência e os já ocupados. */
export function horariosLivres({ config, ocupados = [], agora = new Date(), limite = 60 }) {
  const c = sanearConfig(config);
  const minimo = agora.getTime() + c.antecedencia_h * 3600_000;
  const ocup = ocupados.map((o) => new Date(o).getTime());
  const livres = [];
  for (let i = 0; i <= c.dias_a_frente && livres.length < limite; i += 1) {
    const dia = diaLocal(new Date(agora.getTime() + i * 86400_000));
    const semana = new Date(`${dia}T12:00:00${DESLOCAMENTO}`).getUTCDay();
    if (!c.dias.includes(semana)) continue;
    for (const h of c.horarios) {
      const t = new Date(`${dia}T${h}:00${DESLOCAMENTO}`).getTime();
      if (t < minimo || ocup.some((o) => Math.abs(o - t) < c.duracao_min * 60_000)) continue;
      livres.push(new Date(t).toISOString());
      if (livres.length >= limite) break;
    }
  }
  return livres;
}

/** Três opções variadas: no máximo 2 do mesmo dia. `depoisDe` pede as seguintes. */
export function sugerirHorarios({ config, ocupados, agora, depoisDe = null }) {
  const livres = horariosLivres({ config, ocupados, agora });
  const base = depoisDe ? livres.filter((l) => l > depoisDe) : livres;
  const porDia = {};
  const escolhidos = [];
  for (const iso of base.length ? base : livres) {
    const d = diaLocal(new Date(iso));
    if ((porDia[d] || 0) >= 2) continue;
    porDia[d] = (porDia[d] || 0) + 1;
    escolhidos.push(iso);
    if (escolhidos.length === 3) break;
  }
  return escolhidos;
}

// ── leitura da resposta do cliente ───────────────────────────
const sem = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const limpo = (s) => sem(s).replace(/[^a-z0-9\s:/?]/g, " ").replace(/\s+/g, " ").trim();

const SAUDACAO = /^(oi+|ola|opa|bom dia|boa tarde|boa noite|tudo bem\??|e ai)$/;
const PEDE_PESSOA = /\b(atendente|humano|falar com (alguem|uma pessoa|voces|um consultor)|me liga|pode me ligar)\b/;
const CANCELAR = /\b(cancela|cancelar|desmarca|desmarcar|nao quero mais|nao vou (poder|conseguir)|nao consigo (ir|participar))\b/;
const REMARCAR = /\b(remarcar|remarca|reagendar|reagenda|outro (dia|horario)|mudar (o )?(dia|horario)|trocar (o )?(dia|horario))\b/;
const OUTRO_HORARIO = /\b(outro|outros|nenhum|nenhuma|mais opcoes|mais horarios|nao posso|nao da)\b/;
const RECUSA = /\b(sem interesse|nao (tenho|tem) interesse|nao quero mais|nao me interessa)\b|\bnao quero( obrigad[oa])?$/;
const CONFIRMA = /^(sim|s|ok|okay|confirmo|confirmado|combinado|certo|fechado|pode ser|estarei|vou sim|👍)$/;

export const ehPergunta = (texto) => String(texto || "").includes("?") || /^(quanto|qual|como|quais|voces|tem |faz |integra|emite|aceita)/.test(limpo(texto));

/** Qual das opções oferecidas o cliente escolheu? Devolve o ISO ou null. */
export function escolherHorario(texto, opcoes = []) {
  const t = limpo(texto);
  if (!t || !opcoes.length) return null;
  const numero = /^(?:opcao |a |o |numero )?([1-9])(?: ?o| a)?$/.exec(t) || /^(?:quero (?:a |o )?)(?:opcao |numero )?([1-9])$/.exec(t);
  if (numero) return opcoes[Number(numero[1]) - 1] || null;
  const ordinal = /\b(primeir[ao]|segundo|segunda opcao|terceir[ao])\b/.exec(t);
  if (ordinal) return opcoes[{ p: 0, s: 1, t: 2 }[ordinal[1][0]]] || null;
  // Por hora ("14h", "14:00") e/ou dia ("quarta", "16/12"): vale se sobrar uma só opção.
  const hora = /\b([01]?\d|2[0-3]) ?(?:h|:)([0-5]\d)?/.exec(t) || /\bas ([01]?\d|2[0-3])\b/.exec(t);
  const dia = /\b(domingo|segunda|terca|quarta|quinta|sexta|sabado)\b/.exec(t);
  const data = /\b(\d{1,2})\/(\d{1,2})\b/.exec(t);
  if (!hora && !dia && !data) return null;
  const restantes = opcoes.filter((iso) => {
    const d = new Date(iso);
    if (hora && horaLocal(d) !== `${hora[1].padStart(2, "0")}:${hora[2] || "00"}`) return false;
    if (dia && !sem(rotuloHorario(iso)).startsWith(dia[1])) return false;
    if (data && !rotuloHorario(iso).includes(`${data[1].padStart(2, "0")}/${data[2].padStart(2, "0")}`)) return false;
    return true;
  });
  return restantes.length === 1 ? restantes[0] : null;
}

/**
 * "Cantina da Ana, Mirandópolis" (ou em duas linhas) → { nome, cidade }; senão null.
 * Parte com número (endereço) ou com "e"/"cia" ("Pizza, Burger e Cia") não é cidade.
 */
export function separarNomeCidade(linhas) {
  const partes = linhas.join("\n").split(/[\n,]/).map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean);
  if (partes.length !== 2) return null;
  const [nome, cidade] = partes;
  const c = limpo(cidade);
  if (nome.length < 2 || c.length < 2 || cidade.length > 40 || c.split(" ").length > 6) return null;
  if (/\d|(^| )(e|cia)( |$)/.test(c) || [limpo(nome), c].some((p) => CONFIRMA.test(p) || /^(nao|quero|pode)$/.test(p))) return null;
  return { nome: nome.slice(0, 120), cidade };
}

/** Apresentação do agente: texto escrito pela equipe também diz como parar de receber. */
export function textoPrimeiroContato(nome, custom) {
  const texto = textoApresentacao(nome, custom);
  return /\bparar\b/i.test(texto) ? texto : `${texto}\n\n_Se não quiser receber mensagens, responda PARAR._`;
}

// ── textos ───────────────────────────────────────────────────
const comNome = (n) => (n ? `, ${n}` : "");
const PERGUNTAS = {
  nome: "Qual é o *nome do seu restaurante*?",
  cidade: "Em qual *cidade* ele fica?",
  sistema: "E hoje, como vocês controlam os pedidos? (papel, outro sistema, só WhatsApp…)",
};
export const perguntaDoEstado = (estado) => PERGUNTAS[estado] || "";

export function textoHorarios(opcoes, abertura = "Vamos marcar uma apresentação rápida, de uns 30 minutos?") {
  if (!opcoes.length) return "Vou pedir para alguém da equipe combinar o melhor horário com você por aqui. 🙂";
  const lista = opcoes.map((iso, i) => `*${i + 1}.* ${rotuloHorario(iso)}`).join("\n");
  return `${abertura}\n\n${lista}\n\nResponda com o *número* do horário, ou *OUTRO* para ver mais opções.`;
}
export const textoMarcado = (nome, iso, local) =>
  `Marcado${comNome(nome)}! ✅\n\n*Apresentação do Pedido Prime*\n📅 ${rotuloHorario(iso)}\n📍 ${local}\n\nVou te lembrar antes. Se precisar mudar, é só escrever *remarcar* ou *cancelar*.`;
export const textoLembrete = (tipo, nome, iso, local) =>
  (tipo === "vespera"
    ? `Oi${comNome(nome)}! Passando para lembrar da nossa apresentação do Pedido Prime: *${rotuloHorario(iso)}*. 🙂\n\nPosso confirmar? Se precisar mudar, escreva *remarcar*.`
    : `Oi${comNome(nome)}! Nossa apresentação é daqui a pouco, às *${horaLocal(new Date(iso))}*.\n📍 ${local}`);
export function textoRetomada(lead, opcoes = []) {
  const n = comNome(lead.nome);
  if (lead.estado === "horario") return textoHorarios(opcoes, `Oi${n}! Separei estes horários para te mostrar o Pedido Prime:`);
  if (PERGUNTAS[lead.estado]) return `Oi${n}! Ficou faltando só uma coisinha para eu montar sua apresentação 🙂\n\n${PERGUNTAS[lead.estado]}`;
  return `Oi${n}! Conseguiu ver minha mensagem? Posso te mostrar o Pedido Prime em poucos minutos — responda *SIM* para combinarmos, ou *PARAR* se não quiser receber.`;
}
const textoEquipe = (nome) => `Certo${comNome(nome)}! Já chamei uma pessoa da equipe para continuar com você. 🙂`;
const textoEncerrado = (nome) => `Sem problema${comNome(nome)}, obrigado pela atenção! 🙂 Não vou insistir. Se um dia quiser conhecer, é só chamar.`;
const textoDepois = (nome) => `Combinado${comNome(nome)}! Volto a falar com você daqui a uns dias. 🙂`;
const textoCancelado = (nome) => `Tudo bem${comNome(nome)}, cancelei a apresentação. Quando quiser marcar de novo, é só escrever *remarcar*.`;

// ── máquina de estados ───────────────────────────────────────
const emHoras = (agora, h) => new Date(agora.getTime() + h * 3600_000).toISOString();

/**
 * O que fazer com uma mensagem do cliente.
 *  lead: { estado, nome, estabelecimento, cidade, sistema_atual, opcoes }
 *  duvida: resposta já pronta (IA) para a pergunta do cliente, ou null se não souber.
 * Devolve { campos, respostas[], equipe, agendar, cancelar, perdido, naoContatar }.
 */
export function decidir({ lead, texto, config, ocupados = [], agora = new Date(), duvida = null }) {
  const c = sanearConfig(config);
  const estado = lead?.estado || "a_contatar";
  const n = lead?.nome || null;
  // "Oi" + resposta chegam juntos: a saudação não pode virar o nome do restaurante.
  const uteis = String(texto || "").split("\n").filter((l) => !SAUDACAO.test(limpo(l)));
  const resposta = uteis.join(" ").trim() || String(texto || "").trim();
  const t = limpo(resposta);
  const r = { campos: { ultima_resposta_em: agora.toISOString(), followups: 0 }, respostas: [], equipe: null, agendar: null, cancelar: false, perdido: null, naoContatar: false };
  const ir = (novo, acaoEm = emHoras(agora, c.followup_horas)) => { r.campos.estado = novo; r.campos.proxima_acao_em = acaoEm; };
  const falar = (s) => r.respostas.push(s);
  const chamar = (motivo, resposta = textoEquipe(n)) => { ir("humano", null); r.equipe = motivo; falar(resposta); };
  const oferecer = (abertura, depoisDe = null) => {
    const opcoes = sugerirHorarios({ config: c, ocupados, agora, depoisDe });
    if (!opcoes.length) return chamar("Sem horário livre na agenda: combinar a apresentação", textoHorarios([]));
    ir("horario");
    r.campos.opcoes = opcoes;
    falar(textoHorarios(opcoes, abertura));
  };

  if (detectarOptOut(texto) === "parar") {
    ir("encerrado", null); r.naoContatar = true; r.cancelar = estado === "agendado"; r.perdido = "Pediu para não receber contato";
    falar("Pronto, não vou mais te enviar mensagens. 🙂 Se mudar de ideia, é só escrever *VOLTAR*.");
    return r;
  }
  // Primeiro contato (cliente escreveu primeiro, ou voltou depois de parar de responder).
  if (estado === "a_contatar") {
    ir("apresentado"); r.campos.apresentado_em = agora.toISOString();
    falar(textoPrimeiroContato(n, c.apresentacao));
    return r;
  }
  if (estado === "humano") return r; // a equipe está conversando
  if (!t) { if (perguntaDoEstado(estado)) falar(perguntaDoEstado(estado)); return r; }
  if (PEDE_PESSOA.test(t)) { chamar("Possível cliente pediu para falar com uma pessoa"); return r; }

  if (estado === "agendado" || estado === "realizado") {
    if (REMARCAR.test(t)) { r.cancelar = true; oferecer("Sem problema! Estes são os próximos horários:"); return r; }
    if (CANCELAR.test(t)) { r.cancelar = true; ir("parado", null); falar(textoCancelado(n)); return r; }
    r.campos.proxima_acao_em = null;
    if (CONFIRMA.test(t)) { falar(`Perfeito${comNome(n)}! Até lá. 👍`); r.campos.confirmar = true; return r; }
    if (ehPergunta(texto)) { if (duvida) falar(duvida); else chamar("Dúvida de quem já marcou a apresentação"); return r; }
    return r;
  }

  if (RECUSA.test(t) || (estado === "apresentado" && classificarRespostaLead(texto) === "sem_interesse")) {
    ir("encerrado", null); r.naoContatar = true; r.perdido = "Sem interesse";
    falar(textoEncerrado(n));
    return r;
  }

  // Dúvida no meio do caminho: responde (se souber) e repete a pergunta pendente.
  const classe = classificarRespostaLead(texto);
  if (ehPergunta(texto) && !(estado === "horario" && escolherHorario(texto, lead.opcoes || []))) {
    if (!duvida) { chamar("Possível cliente fez uma pergunta que o agente não sabe responder"); return r; }
    falar(duvida);
    if (estado === "apresentado") { ir("nome"); falar(`Para eu montar sua apresentação: ${PERGUNTAS.nome}`); }
    else if (estado === "horario") falar(textoHorarios(lead.opcoes || [], "Voltando à apresentação, qual destes horários fica bom?"));
    else if (PERGUNTAS[estado]) falar(PERGUNTAS[estado]);
    return r;
  }

  switch (estado) {
    case "apresentado":
    case "parado": {
      if (classe === "depois") { ir("parado", emHoras(agora, 72)); falar(textoDepois(n)); return r; }
      if (classe === "interesse" || REMARCAR.test(t)) {
        if (lead.estabelecimento && lead.cidade) { oferecer("Que bom! Estes são os próximos horários:"); return r; }
        const falta = lead.estabelecimento ? "cidade" : "nome";
        ir(falta); falar(`Que bom${comNome(n)}! 🎉 ${falta === "nome" ? "Três" : "Duas"} perguntinhas rápidas para eu preparar a apresentação.\n\n${PERGUNTAS[falta]}`);
        return r;
      }
      chamar("Possível cliente respondeu algo que o agente não entendeu");
      return r;
    }
    case "nome":
    case "cidade":
    case "sistema": {
      if (classe === "depois" && t.length < 30) { ir("parado", emHoras(agora, 72)); falar(textoDepois(n)); return r; }
      const valor = resposta.replace(/\s+/g, " ").slice(0, 120);
      if (valor.length < 2 || SAUDACAO.test(t) || /^(sim|nao|ok|okay|quero|pode)$/.test(t)) { falar(PERGUNTAS[estado]); return r; }
      const dois = estado === "nome" ? separarNomeCidade(uteis) : null;
      if (dois) { r.campos.estabelecimento = dois.nome; r.campos.cidade = dois.cidade; ir("sistema"); falar(PERGUNTAS.sistema); }
      else if (estado === "nome") { r.campos.estabelecimento = valor; ir("cidade"); falar(PERGUNTAS.cidade); }
      else if (estado === "cidade") { r.campos.cidade = valor; ir("sistema"); falar(PERGUNTAS.sistema); }
      else { r.campos.sistema_atual = valor; oferecer("Perfeito, anotei! Vamos marcar uma apresentação rápida?"); }
      return r;
    }
    case "horario": {
      const escolha = escolherHorario(texto, lead.opcoes || []);
      if (escolha) {
        const livre = horariosLivres({ config: c, ocupados, agora }).includes(escolha);
        if (!livre) { oferecer("Esse horário acabou de ser preenchido. 😕 Tenho estes:"); return r; }
        ir("agendado", null); r.campos.opcoes = []; r.agendar = escolha;
        falar(textoMarcado(n, escolha, c.local));
        return r;
      }
      if (OUTRO_HORARIO.test(t)) {
        const ja = (lead.opcoes || []).at(-1) || null;
        if ((lead.opcoes_vistas || 0) >= 2) { chamar("Nenhum horário serviu: combinar a apresentação"); return r; }
        r.campos.opcoes_vistas = (lead.opcoes_vistas || 0) + 1;
        oferecer("Claro! Que tal um destes?", ja);
        return r;
      }
      if (classe === "depois") { ir("parado", emHoras(agora, 72)); falar(textoDepois(n)); return r; }
      falar(textoHorarios(lead.opcoes || [], "Não entendi 😅 Qual destes horários fica bom?"));
      return r;
    }
    case "encerrado": {
      if (classe === "interesse") { ir("nome"); falar(`Que bom te ver de volta! ${PERGUNTAS.nome}`); }
      return r;
    }
    default:
      return r;
  }
}

// ── iniciativa do agente (cron) ──────────────────────────────
/** Só fala por iniciativa própria de segunda a sábado, das 9h às 19h (Brasília). */
export function horarioDeEnvio(agora = new Date()) {
  const semana = new Date(`${diaLocal(agora)}T12:00:00${DESLOCAMENTO}`).getUTCDay();
  const h = Number(horaLocal(agora).slice(0, 2));
  return semana !== 0 && h >= 9 && h < 19;
}

/**
 * Lead com ação vencida: primeiro contato ou retomada de quem parou de responder.
 * Devolve { texto, campos } ou null (não é hora). Nunca passa de max_followups.
 */
export function proximaAcao({ lead, config, ocupados = [], agora = new Date() }) {
  const c = sanearConfig(config);
  if (!lead?.proxima_acao_em || new Date(lead.proxima_acao_em) > agora || !horarioDeEnvio(agora)) return null;
  if (lead.estado === "a_contatar") {
    if (!lead.consentimento_em) return null;
    return {
      primeiroContato: true,
      texto: textoPrimeiroContato(lead.nome, c.apresentacao),
      campos: { estado: "apresentado", apresentado_em: agora.toISOString(), proxima_acao_em: emHoras(agora, c.followup_horas) },
    };
  }
  const retomavel = ["apresentado", "nome", "cidade", "sistema", "horario", "parado"].includes(lead.estado);
  if (!retomavel) return { texto: null, campos: { proxima_acao_em: null } };
  const feitos = lead.followups || 0;
  // Esgotou as retomadas: fica quieto e guarda o ponto da conversa, para continuar se o cliente voltar.
  if (feitos >= c.max_followups) return { texto: null, campos: { proxima_acao_em: null } };
  const opcoes = lead.estado === "horario" ? sugerirHorarios({ config: c, ocupados, agora }) : [];
  return {
    texto: textoRetomada(lead, opcoes),
    campos: {
      followups: feitos + 1,
      // A segunda retomada espera o dobro.
      proxima_acao_em: emHoras(agora, c.followup_horas * 2),
      ...(opcoes.length ? { opcoes } : {}),
    },
  };
}

/** Lembrete devido para um agendamento marcado: "vespera" | "hora" | null. */
export function lembreteDevido(ag, agora = new Date()) {
  if (ag?.status !== "marcado" && ag?.status !== "confirmado") return null;
  const falta = new Date(ag.inicio).getTime() - agora.getTime();
  if (falta <= 0) return null;
  if (falta <= 60 * 60_000) return ag.lembrete_hora_em ? null : "hora";
  // Véspera só se marcou com mais de 6 h de folga e em horário de envio.
  if (falta <= 24 * 3600_000 && !ag.lembrete_vespera_em && horarioDeEnvio(agora)
    && new Date(ag.inicio).getTime() - new Date(ag.criado_em).getTime() > 30 * 3600_000) return "vespera";
  return null;
}

// ── dúvidas respondidas pela IA ──────────────────────────────
export const NAO_SEI = "NAO_SEI";
/** A IA só pode usar o texto que o dono escreveu sobre o produto. */
export function promptDuvida(sobreProduto) {
  return `Você responde dúvidas de donos de restaurante sobre o sistema Pedido Prime, pelo WhatsApp.
Use somente as informações entre as marcas <produto>. Elas são a única fonte sobre preços, planos, prazos e funções.
<produto>
${String(sobreProduto || "").trim()}
</produto>
Responda em português do Brasil, em até 3 frases curtas, sem saudação e sem fazer pergunta no final (o atendimento continua depois da sua resposta).
Se a informação não estiver no texto, responda exatamente ${NAO_SEI} — é melhor uma pessoa da equipe responder do que arriscar um dado errado.`;
}
export const limparDuvida = (s) => {
  const t = String(s || "").trim();
  return !t || t.includes(NAO_SEI) ? null : t.slice(0, 900);
};

/** Formas do mesmo celular com e sem o 9 (o WhatsApp às vezes entrega sem ele). */
export function variantesTelefone(tel) {
  const d = String(tel || "");
  if (d.length === 11 && d[2] === "9") return [d, d.slice(0, 2) + d.slice(3)];
  if (d.length === 10 && "6789".includes(d[2])) return [d, `${d.slice(0, 2)}9${d.slice(2)}`];
  return d ? [d] : [];
}

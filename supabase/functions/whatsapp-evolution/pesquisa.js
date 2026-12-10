// Pesquisa de satisfação — regras PURAS (sem rede), usadas pela Edge Function whatsapp-evolution.
// O cliente responde com uma nota de 1 a 5; só vale a mensagem INTEIRA e curta.

export const ATRASOS_MIN = [15, 30, 60, 120];
export const EXPIRA_HORAS = 48;
export const MENSAGEM_PADRAO = "Oi{nome}! Como foi o seu pedido {pedido}? 😊\n\nResponda com uma nota de *1 a 5* (5 = excelente). Sua opinião ajuda a {loja} a melhorar!";

const sem = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const PALAVRAS = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5 };

/**
 * Nota dada pelo cliente (1-5) ou null. Aceita: "5", "nota 4", "4 estrelas", "3/5",
 * "⭐⭐⭐⭐", "cinco". Mensagem longa ou com outro número (ex.: "2 hambúrgueres") não conta.
 */
export function lerNota(texto) {
  const bruto = String(texto ?? "").trim();
  if (!bruto || bruto.length > 30) return null;
  const estrelas = (bruto.match(/⭐|★|🌟/gu) || []).length;
  if (estrelas >= 1 && estrelas <= 5 && bruto.replace(/⭐|★|🌟|\s/gu, "") === "") return estrelas;
  const t = sem(bruto).replace(/[^a-z0-9/\s]/g, " ").replace(/\s+/g, " ").trim();
  const m = t.match(/^(?:nota\s+)?([1-5]|um|uma|dois|duas|tres|quatro|cinco)(?:\s*\/\s*5)?(?:\s+(?:estrelas?|pontos?))?$/);
  if (!m) return null;
  return /^\d$/.test(m[1]) ? Number(m[1]) : PALAVRAS[m[1]];
}

const nomeTrat = (nome) => (nome ? `, ${nome}` : "");

/** Mensagem que pede a nota. Marcadores: {nome} {pedido} {loja}. */
export function textoPesquisa({ nome, pedido, loja, modelo } = {}) {
  const base = String(modelo || "").trim() || MENSAGEM_PADRAO;
  return base
    .replace(/\{nome\}/gi, nomeTrat(nome))
    .replace(/\{pedido\}/gi, pedido || "")
    .replace(/\{loja\}/gi, loja || "loja")
    .replace(/\s+\?/g, "?")
    .slice(0, 1000);
}

export function textoAgradecimento(nota, { nome, link } = {}) {
  if (nota >= 5) {
    const extra = link ? `\n\nSe puder, conta para mais gente como foi: ${link}` : "";
    return `Que bom${nomeTrat(nome)}! 🎉 Ficamos muito felizes com a nota 5. Obrigado pela confiança!${extra}`;
  }
  if (nota === 4) return `Obrigado${nomeTrat(nome)}! 😊 Vamos continuar melhorando para chegar no 5.`;
  return `Obrigado por avisar${nomeTrat(nome)}. 🙏 Sentimos muito que não foi uma boa experiência. O que aconteceu? Pode contar em uma mensagem que a nossa equipe já vai ver.`;
}

export function textoAgradecimentoComentario(nome) {
  return `Recebido${nomeTrat(nome)}, obrigado por contar! 🙏 A equipe vai analisar com carinho.`;
}

/** Nota baixa pede a equipe; muito baixa (1-2) também vira "reclamação" no CRM passivo. */
export function efeitoDaNota(nota) {
  return {
    pedirComentario: nota <= 3,
    chamarEquipe: nota <= 3,
    motivoReclamacao: nota <= 2,
  };
}

/** Pode enviar agora? (telefone válido, não bloqueado no CRM, dentro do horário) */
export function podeEnviarPesquisa({ naoContatar = false, aberto = true } = {}) {
  if (naoContatar) return { enviar: false, acao: "cancelar", motivo: "não contatar" };
  if (!aberto) return { enviar: false, acao: "esperar", motivo: "fora do horário" };
  return { enviar: true };
}

/** Valida o que o painel grava. Retorna { erro } ou { campos } (colunas de tab_whatsapp_config). */
export function validarPesquisa(b = {}) {
  const campos = {};
  if ("ativa" in b) campos.pesquisa_ativa = b.ativa === true;
  if ("atraso_min" in b) {
    const n = Number(b.atraso_min);
    if (!ATRASOS_MIN.includes(n)) return { erro: "Tempo de espera inválido." };
    campos.pesquisa_atraso_min = n;
  }
  if ("mensagem" in b) campos.pesquisa_mensagem = String(b.mensagem ?? "").trim().slice(0, 1000) || null;
  if ("link" in b) {
    const l = String(b.link ?? "").trim();
    if (l && !/^https:\/\/[^\s]+$/i.test(l)) return { erro: "O link de avaliação deve começar com https://." };
    campos.pesquisa_link_avaliacao = l.slice(0, 500) || null;
  }
  if (Object.keys(campos).length === 0) return { erro: "Nada para salvar." };
  return { campos };
}
